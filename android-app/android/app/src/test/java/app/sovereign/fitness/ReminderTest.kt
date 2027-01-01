package app.sovereign.fitness

import java.time.ZoneId
import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReminderTest {
    private val every = (0..6).toSet()
    private fun at(text: String, zone: String = "Asia/Kolkata") = ZonedDateTime.of(java.time.LocalDateTime.parse(text), ZoneId.of(zone))
    // 1 January 2027 is a Friday.
    private val all = listOf(Reminder("water", 9 * 60, every), Reminder("water", 11 * 60, every), Reminder("meal", 13 * 60, every), Reminder("workout", 18 * 60, setOf(0, 1)))

    @Test fun findsTheNextOne() {
        assertEquals(at("2027-01-01T09:00"), ReminderPlan.next(all, at("2027-01-01T08:59")))
        assertEquals(at("2027-01-01T11:00"), ReminderPlan.next(all, at("2027-01-01T09:00")))
        assertEquals(at("2027-01-02T09:00"), ReminderPlan.next(all, at("2027-01-01T20:00")))
        assertNull(ReminderPlan.next(emptyList(), at("2027-01-01T08:00")))
        assertNull(ReminderPlan.next(listOf(Reminder("workout", 600, emptySet())), at("2027-01-01T08:00")))
    }
    @Test fun workoutsKeepToTheirDays() {
        val w = all.filter { it.kind == "workout" }
        assertEquals(at("2027-01-03T18:00"), ReminderPlan.next(w, at("2027-01-01T08:00")))
        assertEquals(at("2027-01-10T18:00"), ReminderPlan.next(w, at("2027-01-04T18:00")))
        assertEquals(listOf<String>(), ReminderPlan.due(w, at("2027-01-01T18:00"), at("2027-01-01T18:01")))
        assertEquals(listOf("workout"), ReminderPlan.due(w, at("2027-01-03T18:00"), at("2027-01-03T18:09")))
    }
    @Test fun lateOnesShowOnceAndOldOnesNever() {
        assertEquals(listOf("water"), ReminderPlan.due(all, at("2027-01-01T09:00"), at("2027-01-01T09:12")))
        assertEquals(listOf("meal"), ReminderPlan.due(all, at("2027-01-01T09:00"), at("2027-01-01T13:30")))
        assertEquals(listOf<String>(), ReminderPlan.due(all, at("2027-01-01T09:00"), at("2027-01-01T16:00")))
        val close = listOf(Reminder("water", 540, every), Reminder("water", 560, every))
        assertEquals(listOf("water"), ReminderPlan.due(close, at("2027-01-01T09:00"), at("2027-01-01T09:30")))
        assertEquals(listOf("water"), ReminderPlan.due(listOf(Reminder("water", 1435, every)), at("2027-01-01T23:55"), at("2027-01-02T00:10")))
    }
    @Test fun nothingIsDueBeforeItsTime() = assertEquals(listOf<String>(), ReminderPlan.due(all, at("2027-01-01T11:00"), at("2027-01-01T10:59")))
    @Test fun clockChangesDoNotStopIt() {
        // 02:30 does not exist in Berlin on 28 March 2027. The reminder comes an hour later instead.
        val r = listOf(Reminder("water", 150, every))
        assertEquals(at("2027-03-28T03:30", "Europe/Berlin").toInstant(), ReminderPlan.next(r, at("2027-03-28T00:30", "Europe/Berlin"))!!.toInstant())
    }
}
