package app.sovereign.fitness

import app.sovereign.fitness.StepLedger.Reading
import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StepLedgerTest {
    private val zone = ZoneId.of("Asia/Kolkata")
    private val min = 60_000L
    private val hour = 60 * min
    private fun at(text: String, z: ZoneId = zone) = LocalDateTime.parse(text).atZone(z).toInstant().toEpochMilli()

    /** A phone switched on at [bootAt]; readings are described by wall time alone. */
    private inner class Phone(var boot: Int, var bootAt: Long, val z: ZoneId = zone) {
        val ledger = StepLedger()
        fun read(counter: Long, time: String) = at(time, z).let { ledger.record(Reading(counter, it - bootAt, it, boot), z) }
        fun day(d: String) = ledger.days[d] ?: 0
        fun restart(time: String) { boot++; bootAt = at(time, z) }
    }
    private fun phone(time: String = "2026-03-10T06:00", z: ZoneId = zone) = Phone(7, at(time, z), z)

    @Test fun firstReadingIsOnlyAStartingPoint() {
        val p = phone()
        assertFalse(p.read(48_000, "2026-03-10T09:00"))
        assertTrue(p.ledger.days.isEmpty())
        p.read(48_120, "2026-03-10T09:05")
        assertEquals(120, p.day("2026-03-10"))
    }

    @Test fun stepsTakenWhileTheAppWasClosedAreAddedOnTheNextReading() {
        val p = phone()
        p.read(100, "2026-03-10T09:00")
        p.read(4_100, "2026-03-10T18:00")
        assertEquals(4_000, p.day("2026-03-10"))
    }

    @Test fun restartKeepsEarlierStepsAndCountsFromZero() {
        val p = phone()
        p.read(1_000, "2026-03-10T09:00"); p.read(6_000, "2026-03-10T12:00")
        p.restart("2026-03-10T12:30")
        p.read(300, "2026-03-10T13:00"); p.read(450, "2026-03-10T13:10")
        assertEquals(5_450, p.day("2026-03-10"))
    }

    @Test fun restartIsNoticedEvenWhenTheNewCountIsAlreadyHigher() {
        val p = phone()
        p.read(10, "2026-03-10T09:00"); p.read(200, "2026-03-10T09:10")
        p.restart("2026-03-10T09:15")
        p.read(5_000, "2026-03-10T11:00")
        assertEquals(190 + 5_000, p.day("2026-03-10"))
    }

    @Test fun severalRestartsInADay() {
        val p = phone()
        p.read(0, "2026-03-10T07:00"); p.read(1_000, "2026-03-10T08:00")
        p.restart("2026-03-10T08:10"); p.read(500, "2026-03-10T09:00")
        p.restart("2026-03-10T09:10"); p.read(0, "2026-03-10T09:11"); p.read(250, "2026-03-10T10:00")
        assertEquals(1_750, p.day("2026-03-10"))
    }

    @Test fun phoneThatKeepsItsNumberThroughARestartIsNotCountedTwice() {
        val p = phone()
        p.read(90_000, "2026-03-10T09:00")
        p.restart("2026-03-10T10:00")
        p.read(90_040, "2026-03-10T10:05")
        assertEquals(40, p.day("2026-03-10"))
    }

    @Test fun liveCountingChangesDayAtMidnight() {
        val p = phone()
        p.read(1_000, "2026-03-10T23:50"); p.read(1_300, "2026-03-10T23:59:59"); p.read(1_310, "2026-03-11T00:00:09"); p.read(1_900, "2026-03-11T00:10")
        assertEquals(300 + 1, p.day("2026-03-10"))
        assertEquals(599, p.day("2026-03-11"))
    }

    @Test fun aGapAcrossMidnightIsSharedByTimeAndLosesNothing() {
        val p = phone()
        p.read(0, "2026-03-10T22:00"); p.read(1_001, "2026-03-11T02:00")
        assertEquals(1_001, p.day("2026-03-10") + p.day("2026-03-11"))
        assertEquals(501, p.day("2026-03-10"))
    }

    @Test fun aGapOfSeveralDaysReachesEveryDay() {
        val p = phone("2026-03-01T00:00")
        p.read(0, "2026-03-10T12:00"); p.read(8_000, "2026-03-12T12:00")
        assertEquals(listOf(2_000, 4_000, 2_000), listOf("2026-03-10", "2026-03-11", "2026-03-12").map(p::day))
    }

    @Test fun restartAfterMidnightPutsNewStepsOnTheNewDay() {
        val p = phone()
        p.read(0, "2026-03-10T20:00"); p.read(3_000, "2026-03-10T22:00")
        p.restart("2026-03-11T07:00"); p.read(400, "2026-03-11T08:00")
        assertEquals(3_000, p.day("2026-03-10")); assertEquals(400, p.day("2026-03-11"))
    }

    @Test fun restartBeforeMidnightSharesStepsSinceSwitchOn() {
        val p = phone()
        p.read(0, "2026-03-10T20:00")
        p.restart("2026-03-10T23:00"); p.read(600, "2026-03-11T01:00")
        assertEquals(300, p.day("2026-03-10")); assertEquals(300, p.day("2026-03-11"))
    }

    @Test fun lateAndRepeatedReadingsAreIgnored() {
        val p = phone()
        p.read(100, "2026-03-10T09:00"); p.read(200, "2026-03-10T09:10")
        assertFalse(p.read(150, "2026-03-10T09:05")); assertFalse(p.read(200, "2026-03-10T09:10"))
        p.read(210, "2026-03-10T09:11")
        assertEquals(110, p.day("2026-03-10"))
    }

    @Test fun sensorResetWithoutARestart() {
        val p = phone()
        p.read(5_000, "2026-03-10T09:00"); p.read(5_100, "2026-03-10T09:10"); p.read(30, "2026-03-10T09:20")
        assertEquals(130, p.day("2026-03-10"))
    }

    @Test fun changingThePhoneClockNeitherAddsNorLosesSteps() {
        val l = StepLedger(); val t = at("2026-03-10T15:00")
        l.record(Reading(100, 9 * hour, t, 1), zone)
        l.record(Reading(400, 9 * hour + 10 * min, t - 3 * 24 * hour, 1), zone)
        assertEquals(300, l.days.values.sum()); assertEquals(300, l.days["2026-03-07"])
    }

    @Test fun shortDayWhenClocksChange() {
        val ny = ZoneId.of("America/New_York"); val p = phone("2026-03-01T00:00", ny) // 8 March 2026 has 23 hours
        p.read(0, "2026-03-08T00:00"); p.read(2_400, "2026-03-09T01:00")
        assertEquals(2_300, p.day("2026-03-08")); assertEquals(100, p.day("2026-03-09"))
    }

    @Test fun oldDaysAreDropped() {
        val p = phone("2024-01-01T00:00"); p.read(0, "2024-01-01T01:00")
        var n = 0L
        generateSequence(java.time.LocalDate.parse("2024-01-01")) { it.plusDays(1) }.take(450).forEach { n += 10; p.read(n, "${it}T12:00") }
        assertEquals(StepLedger.KEEP_DAYS, p.ledger.days.size)
    }

    @Test fun anotherCounterReplacesDaysAndNeverAddsToThem() {
        val p = phone()
        p.read(0, "2026-03-10T09:00"); p.read(500, "2026-03-10T10:00"); p.read(3_500, "2026-03-11T09:00") // the phone counted yesterday and this morning
        val yesterday = p.day("2026-03-10"); val morning = p.day("2026-03-11")
        val today = "2026-03-11"
        assertFalse(p.ledger.replace(mapOf(today to 100), today, morning)); assertEquals(morning, p.day(today)) // the other one saw less of the same day
        assertTrue(p.ledger.replace(mapOf(today to morning + 700), today, morning)); assertEquals(morning + 700, p.day(today))
        assertFalse(p.ledger.replace(mapOf(today to morning + 700), today, morning)) // the same answer again
        assertFalse(p.ledger.replace(mapOf("2026-03-10" to 9), today, morning)); assertEquals(yesterday, p.day("2026-03-10")) // days before the switch stay
        assertTrue(p.ledger.replace(mapOf("2026-03-12" to 4_000), today, morning)); assertTrue(p.ledger.replace(mapOf("2026-03-12" to 3_900), today, morning)) // corrected later
        assertEquals(3_900, p.day("2026-03-12"))
    }

    @Test fun thePhoneCarriesOnFromTheOtherCountersNumber() {
        val p = phone()
        p.ledger.replace(mapOf("2026-03-10" to 5_000), "2026-03-10", 1_000)
        p.ledger.last = null // switching sources forgets the last reading
        p.read(9_000, "2026-03-10T15:00"); p.read(9_200, "2026-03-10T15:10")
        assertEquals(5_200, p.day("2026-03-10"))
    }
}
