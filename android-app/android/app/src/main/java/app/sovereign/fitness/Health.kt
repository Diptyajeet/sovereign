package app.sovereign.fitness

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period

/** Reads steps from Health Connect. Nothing else is read, and nothing is written to it. */
object Health {
    private val READ = setOf(HealthPermission.getReadPermission(StepsRecord::class))

    fun available(c: Context) = try { HealthConnectClient.getSdkStatus(c) == HealthConnectClient.SDK_AVAILABLE } catch (e: RuntimeException) { false }
    fun askIntent(c: Context) = PermissionController.createRequestPermissionResultContract().createIntent(c, READ)
    suspend fun allowed(c: Context) = available(c) && HealthConnectClient.getOrCreate(c).permissionController.getGrantedPermissions().containsAll(READ)

    /** Steps per day. Health Connect itself removes steps that several apps counted at the same time. */
    suspend fun steps(c: Context, from: LocalDate, to: LocalDate): Map<String, Int> {
        val range = TimeRangeFilter.between(from.atStartOfDay(), LocalDateTime.of(to.plusDays(1), java.time.LocalTime.MIDNIGHT))
        return HealthConnectClient.getOrCreate(c).aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(StepsRecord.COUNT_TOTAL), range, Period.ofDays(1)))
            .associate { it.startTime.toLocalDate().toString() to (it.result[StepsRecord.COUNT_TOTAL] ?: 0L).coerceIn(0, StepLedger.MAX_PER_DAY).toInt() }
    }
}

/** Health Connect opens this to show why Sovereign wants to read steps. */
class HealthReasonActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pad = (24 * resources.displayMetrics.density).toInt()
        setContentView(ScrollView(this).apply { fitsSystemWindows = true; addView(TextView(context).apply { setPadding(pad, pad, pad, pad); textSize = 18f; setText(R.string.health_reason) }) })
    }
}
