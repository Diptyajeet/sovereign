package app.sovereign.fitness

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.StepsRecord
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.runBlocking
import kotlin.concurrent.thread

/**
 * adb shell am broadcast -n app.sovereign.fitness.sim/app.sovereign.fitness.SimReceiver --el counter 1234
 * With --el health 500 it adds a walk of 500 steps to Health Connect instead.
 */
class SimReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val walk = intent.getLongExtra("health", 0)
        if (walk == 0L) return StepStore.get(context).record(intent.getLongExtra("counter", 0), SystemClock.elapsedRealtime(), System.currentTimeMillis())
        val pending = goAsync()
        thread {
            val end = Instant.now().minusSeconds(intent.getLongExtra("ago", 0) * 60); val start = end.minusSeconds(60); val zone = ZoneId.systemDefault().rules.getOffset(end)
            try { runBlocking { HealthConnectClient.getOrCreate(context).insertRecords(listOf(StepsRecord(startTime = start, startZoneOffset = zone, endTime = end, endZoneOffset = zone, count = walk))) }; pending.setResultData("added $walk") }
            catch (e: Exception) { pending.setResultData("failed: $e") } finally { pending.finish() }
        }
    }
}
