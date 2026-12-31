package app.sovereign.fitness

import java.time.Duration
import java.time.LocalTime
import java.time.ZonedDateTime
import org.json.JSONArray

/** One reminder: what for, at which minute of the day, and on which days, with Sunday as 0. */
data class Reminder(val kind: String, val minute: Int, val days: Set<Int>)

/** Works out when reminders are due. Plain Kotlin with no Android code, so it can be tested directly. */
object ReminderPlan {
    /** A reminder that is this late is dropped, for example when the phone was switched off. */
    val LATEST: Duration = Duration.ofMinutes(60)

    /** The first reminder after [now], or null when there are none. */
    fun next(all: List<Reminder>, now: ZonedDateTime): ZonedDateTime? = all.mapNotNull { r -> (0L..7L).asSequence().mapNotNull { on(r, now.plusDays(it)) }.firstOrNull { it.isAfter(now) } }.minByOrNull { it.toInstant() }

    /** The kinds that came due from [planned] up to [now], each once. */
    fun due(all: List<Reminder>, planned: ZonedDateTime, now: ZonedDateTime): List<String> {
        val from = maxOf(planned.toInstant(), now.minus(LATEST).toInstant())
        return all.filter { r -> listOf(now.minusDays(1), now).any { day -> on(r, day)?.toInstant()?.let { it >= from && it <= now.toInstant() } == true } }.map { it.kind }.distinct()
    }
    private fun on(r: Reminder, day: ZonedDateTime) =
        if (day.dayOfWeek.value % 7 in r.days) day.toLocalDate().atTime(LocalTime.ofSecondOfDay(r.minute * 60L)).atZone(day.zone) else null
}

fun remindersFrom(list: JSONArray): List<Reminder> = (0 until list.length()).mapNotNull { i ->
    val o = list.optJSONObject(i) ?: return@mapNotNull null; val d = o.optJSONArray("days") ?: JSONArray()
    Reminder(o.optString("kind"), o.optInt("minute", -1), (0 until d.length()).map { d.optInt(it, -1) }.filter { it in 0..6 }.toSet()).takeIf { it.minute in 0..1439 }
}
