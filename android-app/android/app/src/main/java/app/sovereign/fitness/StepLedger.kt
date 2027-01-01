package app.sovereign.fitness

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.TreeMap

/**
 * Turns the phone's step counter into steps per calendar day.
 *
 * The hardware gives one number: steps since the phone was switched on. It goes back to zero at every
 * restart and knows nothing about dates. This class holds the last number seen and adds only the difference.
 * It has no Android code in it so that restarts and midnight can be tested directly.
 */
class StepLedger(
    val days: TreeMap<String, Int> = TreeMap(),
    var last: Reading? = null,
) {
    /** @param elapsedMs time since the phone was switched on, when the steps were counted. */
    data class Reading(val counter: Long, val elapsedMs: Long, val wallMs: Long, val boot: Int)

    /** Returns true when any day's total changed. */
    fun record(now: Reading, zone: ZoneId): Boolean {
        val before = last
        if (before == null) { last = now; return false } // The first number is only a starting point.

        val steps: Long
        val from: Long
        if (now.boot == before.boot) {
            // Readings can arrive late and out of order. Anything older than the last one is already counted.
            if (now.elapsedMs <= before.elapsedMs) return false
            // A lower number without a restart means the sensor itself restarted from zero.
            steps = if (now.counter >= before.counter) now.counter - before.counter else now.counter
            // Measured on the restart clock, so changing the phone's time does not matter.
            from = now.wallMs - (now.elapsedMs - before.elapsedMs)
        } else {
            val sinceBoot = now.counter
            val sinceLast = now.counter - before.counter
            steps = when {
                possible(sinceBoot, now.elapsedMs) -> sinceBoot
                // Some phones keep their number through a restart. Then only the difference is new.
                sinceLast >= 0 && possible(sinceLast, now.elapsedMs) -> sinceLast
                else -> 0
            }
            from = now.wallMs - now.elapsedMs
        }
        last = now
        if (steps <= 0) return false
        spread(steps, from, now.wallMs, zone)
        while (days.size > KEEP_DAYS) days.pollFirstEntry()
        return true
    }

    /**
     * Takes over daily totals from another counter, which has been in use since `since`. On that first day the higher
     * number is kept, because both may have counted the same walk. Returns true when any day changed.
     */
    fun replace(totals: Map<String, Int>, since: String, before: Int): Boolean {
        var changed = false
        for ((day, n) in totals) {
            if (day < since) continue
            val steps = (if (day == since) maxOf(n, before) else n).coerceIn(0, MAX_PER_DAY.toInt())
            if (steps != (days[day] ?: 0)) { days[day] = steps; changed = true }
        }
        while (days.size > KEEP_DAYS) days.pollFirstEntry()
        return changed
    }

    /** Shares steps between the days they were walked on, in proportion to the time on each side of midnight. */
    private fun spread(steps: Long, from: Long, to: Long, zone: ZoneId) {
        val end = dayOf(to, zone)
        var day = if (from < to) dayOf(from, zone) else end
        if (day.isBefore(end.minusDays(KEEP_DAYS.toLong()))) day = end
        var given = 0L
        while (day.isBefore(end)) {
            val midnight = day.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
            val upTo = Math.round(steps.toDouble() * (midnight - from) / (to - from))
            add(day, upTo - given)
            given = upTo
            day = day.plusDays(1)
        }
        add(end, steps - given)
    }

    private fun add(day: LocalDate, steps: Long) {
        if (steps <= 0) return
        val key = day.toString()
        days[key] = ((days[key] ?: 0) + steps).coerceAtMost(MAX_PER_DAY).toInt()
    }

    private fun possible(steps: Long, overMs: Long) = steps <= overMs / 1000 * 5 + 50

    companion object {
        const val KEEP_DAYS = 400
        const val MAX_PER_DAY = 100_000L
        fun dayOf(ms: Long, zone: ZoneId): LocalDate = Instant.ofEpochMilli(ms).atZone(zone).toLocalDate()
    }
}
