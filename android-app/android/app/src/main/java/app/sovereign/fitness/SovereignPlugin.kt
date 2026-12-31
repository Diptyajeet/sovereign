package app.sovereign.fitness

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.AtomicFile
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowManager
import androidx.activity.result.ActivityResult
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDate
import java.util.concurrent.Executors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

@CapacitorPlugin(
    name = "Sovereign",
    permissions = [
        Permission(alias = "activity", strings = [Manifest.permission.ACTIVITY_RECOGNITION]),
        Permission(alias = "notes", strings = [Manifest.permission.POST_NOTIFICATIONS]),
    ],
)
class SovereignPlugin : Plugin(), SensorEventListener {
    private lateinit var store: StepStore
    private lateinit var diary: SealedFile
    private var unreadable = false
    private val network = Executors.newFixedThreadPool(2) // so a slow photo does not hold up sync
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var insets = JSObject()
    private val changed: () -> Unit = { notifyListeners("steps", JSObject()) }

    override fun load() {
        store = StepStore.get(context)
        val before = AtomicFile(File(context.filesDir, "sovereign.json"))
        diary = SealedFile(File(context.filesDir, "sovereign.sealed"), object : PlainFile {
            override fun read() = try { String(before.readFully(), Charsets.UTF_8) } catch (e: FileNotFoundException) { null }
            override fun delete() = before.delete()
        }) { Vault("diary", PhoneKey) }
        val holder = bridge.webView.parent as View
        ViewCompat.setOnApplyWindowInsetsListener(holder) { v, w ->
            val bars = w.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = w.getInsets(WindowInsetsCompat.Type.ime()).bottom
            v.setPadding(0, 0, 0, keyboard)
            val d = v.resources.displayMetrics.density
            insets = JSObject().put("top", bars.top / d).put("right", bars.right / d).put("left", bars.left / d).put("bottom", if (keyboard > 0) 0 else bars.bottom / d)
            notifyListeners("insets", insets)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(holder)
    }

    // ---- Data file, encrypted
    @PluginMethod fun load(call: PluginCall) {
        try { call.resolve(JSObject().put("text", diary.load())); unreadable = false }
        catch (e: Unreadable) { unreadable = true; call.reject("The diary cannot be opened", "damaged", e) }
        catch (e: Exception) { unreadable = true; call.reject("The diary cannot be opened right now", "busy", e) }
    }
    @PluginMethod fun save(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("Nothing to save")
        try {
            // After a failed load, the interface saves only when the person chose to erase or restore.
            if (unreadable) { diary.replace(text); store.reseal(); unreadable = false } else diary.save(text)
            call.resolve()
        } catch (e: Exception) { call.reject("Could not save", e) }
    }
    @PluginMethod fun exportFile(call: PluginCall) {
        val i = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, call.getString("name"))
        try { startActivityForResult(call, i, "exported") } catch (e: android.content.ActivityNotFoundException) { call.reject("This phone has no app for saving files.") }
    }
    @ActivityCallback fun exported(call: PluginCall?, result: ActivityResult) {
        val uri = result.data?.data
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject().put("saved", false))
        try {
            context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(call.getString("text")!!.toByteArray(Charsets.UTF_8)) }
            call.resolve(JSObject().put("saved", true))
        } catch (e: IOException) { call.reject("The backup could not be written there.", e) }
    }

    // ---- Steps
    private fun status(): JSObject {
        val allowed = Steps.allowed(context)
        if (store.enabled && !allowed) { store.enabled = false; Steps.stop(context) }
        val days = JSObject(); store.days().forEach { (d, n) -> days.put(d, n) }
        return JSObject().put("sensor", Steps.available(context)).put("enabled", store.enabled).put("days", days)
            .put("source", if (store.health) "health" else "phone").put("health", Health.available(context))
            .put("permission", if (allowed) "granted" else if (getPermissionState("activity") == PermissionState.DENIED) "blocked" else "ask")
    }
    /** With Health Connect, reads the newest totals first. Without permission it says so and keeps what is known. */
    private suspend fun healthStatus(): JSObject {
        var on = false
        try {
            if (Health.allowed(context)) {
                val today = LocalDate.parse(store.today()); val since = LocalDate.parse(store.healthSince)
                store.recordHealth(Health.steps(context, maxOf(since, today.minusDays(30)), today)); on = true
            }
        } catch (e: CancellationException) { throw e } catch (e: Exception) { return status().put("enabled", true).put("late", true) } // busy; the next try catches up
        return status().put("enabled", on)
    }
    @PluginMethod fun stepStatus(call: PluginCall) { if (store.health) scope.launch { call.resolve(healthStatus()) } else call.resolve(status()) }
    @PluginMethod fun enableHealth(call: PluginCall) {
        if (!Health.available(context)) return call.reject("Health Connect is not available on this phone.")
        scope.launch {
            try { if (Health.allowed(context)) startHealth(call) else startActivityForResult(call, Health.askIntent(context), "healthAnswered") }
            catch (e: CancellationException) { throw e } catch (e: Exception) { call.reject("Health Connect could not be opened.", e) }
        }
    }
    @ActivityCallback fun healthAnswered(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        scope.launch {
            val ok = try { Health.allowed(context) } catch (e: CancellationException) { throw e } catch (e: Exception) { false }
            if (ok) startHealth(call) else call.resolve(if (store.health) healthStatus() else status())
        }
    }
    private suspend fun startHealth(call: PluginCall) {
        watch(false)
        if (!store.useHealth()) return call.reject("Your step history could not be opened just now. Try again.")
        Steps.stop(context); call.resolve(healthStatus())
    }
    @PluginMethod fun enableSteps(call: PluginCall) {
        if (!Steps.available(context)) return call.resolve(status())
        if (!Steps.allowed(context)) return requestPermissionForAlias("activity", call, "activityAnswered")
        askNotes(call)
    }
    @PermissionCallback fun activityAnswered(call: PluginCall) { if (Steps.allowed(context)) askNotes(call) else call.resolve(status()) }
    private fun askNotes(call: PluginCall) {
        // Counting works without this. It only lets Android show the running count.
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notes") != PermissionState.GRANTED && getPermissionState("notes") != PermissionState.DENIED) requestPermissionForAlias("notes", call, "notesAnswered")
        else notesAnswered(call)
    }
    @PermissionCallback fun notesAnswered(call: PluginCall) {
        if (store.health) store.leaveHealth()
        if (!store.enabled) store.enabled = true
        Steps.start(context); watch(true)
        call.resolve(status())
    }
    @PluginMethod fun disableSteps(call: PluginCall) { watch(false); if (store.health) store.leaveHealth(); store.enabled = false; Steps.stop(context); call.resolve(status()) }
    @PluginMethod fun clearSteps(call: PluginCall) { watch(false); store.clear(); Steps.stop(context); Reminders.schedule(context); DayWidget.update(context); call.resolve() }
    @PluginMethod fun setGoal(call: PluginCall) {
        fun n(key: String) = call.getInt(key, 0)!!
        store.setGoal(n("goal"), n("manual"), Day(call.getString("date", "")!!, n("water"), n("waterGoal"), n("kcal"), n("kcalGoal"), call.getBoolean("trained", false)!!))
        DayWidget.update(context)
        if (StepService.running) context.startService(Intent(context, StepService::class.java).setAction(StepService.REFRESH))
        call.resolve()
    }

    // ---- Reminders
    private fun reminders() = JSObject().put("text", store.remindText).put("allowed", Reminders.allowed(context))
    @PluginMethod fun reminders(call: PluginCall) = call.resolve(reminders())
    /** Asks to show notifications when a reminder is on, unless the app is only bringing the times up to date. */
    @PluginMethod fun setReminders(call: PluginCall) {
        val times = call.getArray("times") ?: JSArray()
        if (!store.setReminders(call.getString("text", "")!!, times)) return call.reject("The reminders could not be saved just now. Try again.")
        Reminders.schedule(context)
        val ask = times.length() > 0 && !call.getBoolean("quiet", false)!! && Build.VERSION.SDK_INT >= 33 && getPermissionState("notes").let { it != PermissionState.GRANTED && it != PermissionState.DENIED }
        if (ask) requestPermissionForAlias("notes", call, "remindersAnswered") else call.resolve(reminders())
    }
    @PermissionCallback fun remindersAnswered(call: PluginCall) = call.resolve(reminders())

    /** While the app is on screen, read the counter without the battery-saving delay. */
    private fun watch(on: Boolean) {
        Steps.unlisten(context, this); store.unlisten(changed)
        if (on && store.enabled && Steps.allowed(context)) { store.listen(changed); Steps.listen(context, this, Handler(Looper.getMainLooper()), 0) }
    }
    override fun handleOnResume() { super.handleOnResume(); Steps.start(context); watch(true); notifyListeners("resumed", JSObject()) }
    override fun handleOnPause() { watch(false); super.handleOnPause() }
    override fun handleOnDestroy() { watch(false); scope.cancel(); network.shutdown(); super.handleOnDestroy() }
    override fun onSensorChanged(event: SensorEvent) = store.record(event)
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    // ---- App lock
    private fun lockStatus() = JSObject().put("available", AppLock.available(context)).put("on", AppLock.on(context))
    @PluginMethod fun lockStatus(call: PluginCall) = call.resolve(lockStatus())
    /** Turning it on or off needs the same check as opening the app. */
    @PluginMethod fun setLock(call: PluginCall) {
        val on = call.getBoolean("on", false)!!
        activity.runOnUiThread {
            (activity as MainActivity).confirm(context.getString(if (on) R.string.lock_turn_on else R.string.lock_turn_off)) { ok ->
                if (ok) { AppLock.set(context, on); DayWidget.update(context); (activity as MainActivity).hideFromRecents() }
                call.resolve(lockStatus())
            }
        }
    }

    // ---- Screen
    /** Plain http to a home computer works only in test builds. */
    @PluginMethod fun about(call: PluginCall) = call.resolve(JSObject().put("http", plainHttp()))
    private fun plainHttp() = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
    @PluginMethod fun insets(call: PluginCall) = call.resolve(insets)
    @PluginMethod fun ready(call: PluginCall) { (activity as MainActivity).ready = true; call.resolve() }
    @PluginMethod fun openSettings(call: PluginCall) {
        activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))); call.resolve()
    }
    @PluginMethod fun keepAwake(call: PluginCall) {
        val on = call.getBoolean("on", false)!!; val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        activity.runOnUiThread { if (on) activity.window.addFlags(flag) else activity.window.clearFlags(flag) }
        call.resolve()
    }
    @PluginMethod fun haptic(call: PluginCall) {
        val kind = when (call.getString("kind")) {
            "success" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS
            "strong" -> HapticFeedbackConstants.LONG_PRESS
            else -> HapticFeedbackConstants.KEYBOARD_TAP
        }
        activity.runOnUiThread { bridge.webView.performHapticFeedback(kind) }
        call.resolve()
    }

    // ---- Photo estimates and sync
    /** Camera shots pass through a private folder. Nothing in it is kept. */
    @PluginMethod fun clearPhotos(call: PluginCall) {
        context.getExternalFilesDir(Environment.DIRECTORY_PICTURES)?.listFiles()?.forEach { it.delete() }
        call.resolve()
    }
    @PluginMethod fun request(call: PluginCall) {
        val url = try { URL(call.getString("url")) } catch (e: java.net.MalformedURLException) { return call.reject("That address is not valid.") }
        if (url.protocol != "https" && !(url.protocol == "http" && plainHttp() && call.getBoolean("home", false)!!)) return call.reject("That address is not secure.")
        val body = call.getString("body", "")!!.toByteArray(Charsets.UTF_8); val cookie = call.getString("cookie")
        network.execute {
            var c: HttpURLConnection? = null
            try {
                c = url.openConnection() as HttpURLConnection
                c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 8000; c.readTimeout = call.getInt("wait", 40)!! * 1000; c.instanceFollowRedirects = false
                c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("User-Agent", "Sovereign app (Android)")
                if (!cookie.isNullOrEmpty()) c.setRequestProperty("Cookie", "sovereign_session=$cookie")
                c.setFixedLengthStreamingMode(body.size); c.outputStream.use { it.write(body) }
                val status = c.responseCode
                val text = (if (status >= 400) c.errorStream else c.inputStream)?.use { String(it.readBytes(), Charsets.UTF_8) } ?: ""
                val given = c.headerFields.entries.filter { it.key.equals("Set-Cookie", true) }.flatMap { it.value }.firstNotNullOfOrNull { Regex("^sovereign_session=([a-f0-9]{64})").find(it)?.groupValues?.get(1) }
                call.resolve(JSObject().put("status", status).put("text", text).put("cookie", given))
            } catch (e: IOException) { call.reject("offline", "OFFLINE", e) } finally { c?.disconnect() }
        }
    }
}
