package app.sovereign.fitness

import android.content.Context
import android.content.SharedPreferences
import android.hardware.SensorEvent
import android.os.SystemClock
import android.provider.Settings
import java.time.ZoneId
import java.util.TreeMap
import java.util.concurrent.CopyOnWriteArraySet
import org.json.JSONObject

/** Keeps the ledger on the phone. The app, the background service and the periodic job all share it. */
class StepStore private constructor(private val context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("steps", Context.MODE_PRIVATE)
    private val ledger = readLedger()
    private val boot = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)
    private val listeners = CopyOnWriteArraySet<() -> Unit>()

    var enabled: Boolean
        get() = prefs.getBoolean("enabled", false)
        set(on) { synchronized(this) { ledger.last = null; prefs.edit().putBoolean("enabled", on).commit(); write() } }

    /** What the notification shows besides the counted steps. Typed steps only apply to their own day. */
    val goal get() = prefs.getInt("goal", 0)
    fun setGoal(goal: Int, manual: Int, date: String) = prefs.edit().putInt("goal", goal).putInt("manual", manual).putString("manualDate", date).apply()

    fun today(): String = StepLedger.dayOf(System.currentTimeMillis(), ZoneId.systemDefault()).toString()
    fun totalToday(): Int = synchronized(this) {
        val t = today()
        val typed = if (prefs.getString("manualDate", "") == t) prefs.getInt("manual", 0) else 0
        ((ledger.days[t] ?: 0) + typed).coerceAtLeast(0)
    }
    fun days(): Map<String, Int> = synchronized(this) { TreeMap(ledger.days) }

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
            val before = ledger.last
            val changed = ledger.record(StepLedger.Reading(counter, elapsedMs, wallMs, boot), ZoneId.systemDefault())
            if (ledger.last !== before) write()
            changed
        }
        if (changed) listeners.forEach { it() }
    }

    fun clear() { synchronized(this) { ledger.days.clear(); ledger.last = null; prefs.edit().clear().commit() } }
    fun listen(f: () -> Unit) { listeners += f }
    fun unlisten(f: () -> Unit) { listeners -= f }

    private fun write() {
        val o = JSONObject().put("days", JSONObject(ledger.days as Map<*, *>))
        ledger.last?.let { o.put("last", JSONObject().put("counter", it.counter).put("elapsed", it.elapsedMs).put("wall", it.wallMs).put("boot", it.boot)) }
        prefs.edit().putString("ledger", o.toString()).apply()
    }
    private fun readLedger(): StepLedger = try {
        val o = JSONObject(prefs.getString("ledger", null) ?: "{}")
        val days = TreeMap<String, Int>()
        o.optJSONObject("days")?.let { d -> d.keys().forEach { days[it] = d.getInt(it) } }
        val last = o.optJSONObject("last")?.let { StepLedger.Reading(it.getLong("counter"), it.getLong("elapsed"), it.getLong("wall"), it.getInt("boot")) }
        StepLedger(days, last)
    } catch (e: org.json.JSONException) { StepLedger() }

    companion object {
        private const val DAY_MS = 24 * 60 * 60 * 1000L
        @Volatile private var instance: StepStore? = null
        fun get(context: Context) = instance ?: synchronized(this) { instance ?: StepStore(context.applicationContext).also { instance = it } }
    }
}
