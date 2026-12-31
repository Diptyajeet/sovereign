package app.sovereign.fitness

import android.content.Context
import android.content.SharedPreferences
import android.hardware.SensorEvent
import android.os.SystemClock
import android.provider.Settings
import android.util.Base64
import java.security.GeneralSecurityException
import java.time.ZoneId
import java.util.TreeMap
import java.util.concurrent.CopyOnWriteArraySet
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Everything here is health data, so it is saved encrypted. Only the on/off choice is plain. */
/** What the app last said about its day, for the widget and reminders. */
data class Day(val date: String = "", val water: Int = 0, val waterGoal: Int = 0, val kcal: Int = 0, val kcalGoal: Int = 0, val trained: Boolean = false)

private class Saved(val ledger: StepLedger, var goal: Int, var manual: Int, var manualDate: String, var healthSince: String = "", var healthBefore: Int = 0, var day: Day = Day(), var remindText: String = "", var remindTimes: JSONArray = JSONArray())

/** Keeps the ledger on the phone. The app, the background service and the periodic job all share it. */
class StepStore private constructor(private val context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("steps", Context.MODE_PRIVATE)
    private val vault = Vault("steps", PhoneKey)
    private var opened: Saved? = null
    private val boot = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)
    private val listeners = CopyOnWriteArraySet<() -> Unit>()

    var enabled: Boolean
        get() = prefs.getBoolean("enabled", false)
        set(on) { synchronized(this) { prefs.edit().putBoolean("enabled", on).commit(); open()?.let { it.ledger.last = null; write(it) } } }

    /** Where steps come from: this phone's own counter, or Health Connect. Never both, so no walk is counted twice. */
    val health: Boolean get() = prefs.getBoolean("health", false)
    /** The first day that Health Connect supplies. */
    val healthSince: String get() = synchronized(this) { open()?.healthSince ?: "" }
    fun useHealth(): Boolean = synchronized(this) {
        if (health) return true
        val s = open() ?: return false
        s.healthSince = today(); s.healthBefore = s.ledger.days[today()] ?: 0; s.ledger.last = null
        prefs.edit().putString("sealed", seal(s)).putBoolean("enabled", false).putBoolean("health", true).commit()
    }
    /** The phone's counter carries on from the number on screen. */
    fun leaveHealth() { prefs.edit().putBoolean("health", false).commit() }
    fun recordHealth(totals: Map<String, Int>) = synchronized(this) {
        val s = open() ?: return
        if (health && s.ledger.replace(totals, s.healthSince, s.healthBefore)) write(s)
    }

    /** What the notification shows besides the counted steps. Typed steps only apply to their own day. */
    val goal get() = synchronized(this) { open()?.goal ?: 0 }
    fun setGoal(goal: Int, manual: Int, day: Day) { synchronized(this) { open()?.let { it.goal = goal; it.manual = manual; it.manualDate = day.date; it.day = day; write(it) } } }
    /** Today as the app last saw it. On a new day nothing is logged yet, and the goals carry over. */
    val day: Day get() = synchronized(this) { val d = open()?.day ?: Day(); if (d.date == today()) d else Day(today(), waterGoal = d.waterGoal, kcalGoal = d.kcalGoal) }

    /** The reminder settings as the interface wrote them, and the times that follow from them. */
    val remindText: String get() = synchronized(this) { open()?.remindText ?: "" }
    val reminders: List<Reminder> get() = synchronized(this) { remindersFrom(open()?.remindTimes ?: JSONArray()) }
    fun setReminders(text: String, times: JSONArray): Boolean = synchronized(this) { val s = open() ?: return false; s.remindText = text; s.remindTimes = times; write(s); true }

    fun today(): String = StepLedger.dayOf(System.currentTimeMillis(), ZoneId.systemDefault()).toString()
    fun totalToday(): Int = synchronized(this) {
        val t = today(); val s = open() ?: return 0
        ((s.ledger.days[t] ?: 0) + if (s.manualDate == t) s.manual else 0).coerceAtLeast(0)
    }
    fun days(): Map<String, Int> = synchronized(this) { TreeMap(open()?.ledger?.days ?: emptyMap()) }

    fun record(event: SensorEvent) {
        val now = SystemClock.elapsedRealtime()
        val stamped = event.timestamp / 1_000_000
        // Readings are stamped when the steps were counted, which can be well before they are delivered.
        val at = if (stamped in (now - DAY_MS)..now) stamped else now
        record(event.values[0].toLong(), at, System.currentTimeMillis() - (now - at))
    }

    fun record(counter: Long, elapsedMs: Long, wallMs: Long) {
        val changed = synchronized(this) {
            if (!enabled) return
            // If the Keystore is busy, nothing is lost: the next reading includes these steps.
            val s = open() ?: return; val ledger = s.ledger
            val before = ledger.last
            val changed = ledger.record(StepLedger.Reading(counter, elapsedMs, wallMs, boot), ZoneId.systemDefault())
            if (ledger.last !== before) write(s)
            changed
        }
        if (changed) listeners.forEach { it() }
    }

    fun clear() { synchronized(this) { opened = Saved(StepLedger(), 0, 0, ""); prefs.edit().clear().commit() } }
    fun listen(f: () -> Unit) { listeners += f }
    fun unlisten(f: () -> Unit) { listeners -= f }

    private fun seal(s: Saved): String {
        val o = JSONObject().put("days", JSONObject(s.ledger.days as Map<*, *>)).put("goal", s.goal).put("manual", s.manual).put("manualDate", s.manualDate)
            .put("healthSince", s.healthSince).put("healthBefore", s.healthBefore).put("remindText", s.remindText).put("remindTimes", s.remindTimes)
            .put("day", s.day.run { JSONObject().put("date", date).put("water", water).put("waterGoal", waterGoal).put("kcal", kcal).put("kcalGoal", kcalGoal).put("trained", trained) })
        s.ledger.last?.let { o.put("last", JSONObject().put("counter", it.counter).put("elapsed", it.elapsedMs).put("wall", it.wallMs).put("boot", it.boot)) }
        return Base64.encodeToString(vault.seal(o.toString()), Base64.NO_WRAP)
    }
    private fun write(s: Saved) { try { prefs.edit().putString("sealed", seal(s)).apply() } catch (e: GeneralSecurityException) { } }

    private fun parse(o: JSONObject): Saved {
        val days = TreeMap<String, Int>()
        o.optJSONObject("days")?.let { d -> d.keys().forEach { days[it] = d.getInt(it) } }
        val last = o.optJSONObject("last")?.let { StepLedger.Reading(it.getLong("counter"), it.getLong("elapsed"), it.getLong("wall"), it.getInt("boot")) }
        val day = o.optJSONObject("day")?.run { Day(optString("date"), optInt("water"), optInt("waterGoal"), optInt("kcal"), optInt("kcalGoal"), optBoolean("trained")) } ?: Day()
        return Saved(StepLedger(days, last), o.optInt("goal"), o.optInt("manual"), o.optString("manualDate"), o.optString("healthSince"), o.optInt("healthBefore"), day, o.optString("remindText"), o.optJSONArray("remindTimes") ?: JSONArray())
    }

    /** Null while the Keystore cannot be reached. Then nothing is written either, so the saved count stays safe. */
    private fun open(): Saved? {
        opened?.let { return it }
        return try {
            val saved = prefs.getString("sealed", null)?.let { try { parse(JSONObject(vault.open(Base64.decode(it, Base64.NO_WRAP)))) } catch (e: Unreadable) { null } catch (e: JSONException) { null } catch (e: IllegalArgumentException) { null } }
            (saved ?: plain()).also { if (saved == null || PLAIN.any(prefs::contains)) move(it) }.also { opened = it }
        } catch (e: Exception) { null }
    }
    /** Saves again after the phone's key was replaced. */
    fun reseal() { synchronized(this) { vault.forget(); (opened ?: open())?.let { write(it) } } }

    /** What version 1.0.0 saved, or an empty start. */
    private fun plain(): Saved {
        val s = try { parse(JSONObject(prefs.getString("ledger", null) ?: "{}")) } catch (e: JSONException) { Saved(StepLedger(), 0, 0, "") }
        return s.apply { goal = prefs.getInt("goal", 0); manual = prefs.getInt("manual", 0); manualDate = prefs.getString("manualDate", "")!! }
    }
    /** Removes the plain values only after the encrypted copy is on storage and opens again with a fresh key lookup. */
    private fun move(s: Saved) {
        val text = seal(s)
        if (!prefs.edit().putString("sealed", text).commit()) return
        if (parse(JSONObject(Vault("steps", PhoneKey).open(Base64.decode(prefs.getString("sealed", "")!!, Base64.NO_WRAP)))).ledger.days != s.ledger.days) return
        prefs.edit().apply { PLAIN.forEach(::remove) }.commit()
    }

    companion object {
        private val PLAIN = listOf("ledger", "goal", "manual", "manualDate")
        private const val DAY_MS = 24 * 60 * 60 * 1000L
        @Volatile private var instance: StepStore? = null
        fun get(context: Context) = instance ?: synchronized(this) { instance ?: StepStore(context.applicationContext).also { instance = it } }
    }
}
