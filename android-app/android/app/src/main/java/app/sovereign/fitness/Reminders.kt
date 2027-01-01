package app.sovereign.fitness

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime

/** Reminder notifications. One alarm is set at a time, for the next one. Android may deliver it a little late. */
object Reminders {
    private const val CHANNEL = "reminders"
    const val PLANNED = "planned"
    private val NOTES = mapOf("water" to 10, "meal" to 11, "workout" to 12)

    fun allowed(c: Context): Boolean {
        val n = NotificationManagerCompat.from(c)
        return n.areNotificationsEnabled() && n.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE
    }
    /** Safe to call at any time. Replaces the alarm that was set before. */
    fun schedule(c: Context) {
        val alarms = c.getSystemService(AlarmManager::class.java)
        val at = ReminderPlan.next(StepStore.get(c).reminders, ZonedDateTime.now())?.toInstant()?.toEpochMilli()
        // Alarms do not survive a restart, so the time is also written down.
        prefs(c).edit().apply { if (at == null) remove(PLANNED) else putLong(PLANNED, at) }.apply()
        if (at == null) return alarms.cancel(alarm(c, 0))
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(c, at))
    }
    private fun prefs(c: Context) = c.getSharedPreferences("reminders", Context.MODE_PRIVATE)
    /** After a restart, an update or a clock change (Android often corrects the clock while starting): shows what came due, then sets the next alarm. */
    fun resume(c: Context) { try { prefs(c).getLong(PLANNED, 0).let { if (it > 0) fire(c, it) } } finally { schedule(c) } }
    private fun alarm(c: Context, at: Long) =
        PendingIntent.getBroadcast(c, 1, Intent(c, ReminderReceiver::class.java).putExtra(PLANNED, at), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun fire(c: Context, at: Long) {
        val zone = ZoneId.systemDefault(); val now = ZonedDateTime.now(zone); val store = StepStore.get(c)
        val planned = Instant.ofEpochMilli(at).atZone(zone)
        val today = store.day
        for (kind in ReminderPlan.due(store.reminders, planned, now)) {
            if (kind == "water" && today.waterGoal > 0 && today.water >= today.waterGoal) continue
            if (kind == "workout" && today.trained) continue
            show(c, kind)
        }
    }
    @SuppressLint("MissingPermission") // allowed() has checked it.
    private fun show(c: Context, kind: String) {
        val id = NOTES[kind] ?: return
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.reminders_channel), NotificationManager.IMPORTANCE_DEFAULT))
        if (!allowed(c)) return
        val (title, text) = when (kind) {
            "water" -> R.string.remind_water to R.string.remind_water_more
            "meal" -> R.string.remind_meal to R.string.remind_meal_more
            else -> R.string.remind_workout to R.string.remind_workout_more
        }
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        NotificationManagerCompat.from(c).notify(id, NotificationCompat.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_note).setColor(0xFFC9962B.toInt())
            .setContentTitle(c.getString(title)).setContentText(c.getString(text)).setContentIntent(open).setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER).setTimeoutAfter(3 * 60 * 60_000L).build())
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) { try { Reminders.fire(context, intent.getLongExtra(Reminders.PLANNED, System.currentTimeMillis())) } finally { Reminders.schedule(context) } }
}
