package app.sovereign.fitness

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.text.NumberFormat

/** One place to ask about, start and stop step counting. */
object Steps {
    fun sensor(c: Context): Sensor? = manager(c).getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    fun available(c: Context) = sensor(c) != null || c.resources.getBoolean(R.bool.simulated_sensor)
    fun allowed(c: Context) = Build.VERSION.SDK_INT < 29 ||
        ContextCompat.checkSelfPermission(c, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

    /** @param delaySeconds how long the hardware may hold readings before waking us, to save battery. */
    fun listen(c: Context, listener: SensorEventListener, handler: Handler, delaySeconds: Int): Boolean {
        val s = sensor(c) ?: return false
        return manager(c).registerListener(listener, s, SensorManager.SENSOR_DELAY_NORMAL, delaySeconds * 1_000_000, handler)
    }
    fun unlisten(c: Context, listener: SensorEventListener) = manager(c).unregisterListener(listener)

    /** Safe to call at any time. Does nothing unless counting is on and allowed. */
    fun start(c: Context) {
        if (!StepStore.get(c).enabled || !allowed(c) || !available(c)) return
        c.getSystemService(JobScheduler::class.java).let { jobs ->
            if (jobs.getPendingJob(StepJob.ID) == null) {
                jobs.schedule(JobInfo.Builder(StepJob.ID, ComponentName(c, StepJob::class.java)).setPeriodic(15 * 60_000L).setPersisted(true).build())
            }
        }
        // Android may refuse a start from the background. The periodic job still reads the counter then.
        if (!StepService.running) try { ContextCompat.startForegroundService(c, Intent(c, StepService::class.java)) } catch (e: IllegalStateException) { }
    }
    fun stop(c: Context) {
        c.getSystemService(JobScheduler::class.java).cancel(StepJob.ID)
        c.stopService(Intent(c, StepService::class.java))
    }
    private fun manager(c: Context) = c.getSystemService(SensorManager::class.java)
}

/** Keeps the step counter switched on while the app is closed, and shows today's count. */
class StepService : Service(), SensorEventListener {
    private val thread = HandlerThread("steps")
    private lateinit var handler: Handler
    private lateinit var store: StepStore
    private val refresh = Runnable { notifications().notify(NOTE, note()); DayWidget.update(this) }
    private val changed: () -> Unit = { if (!handler.hasCallbacks(refresh)) handler.postDelayed(refresh, 1500) }
    private val clock = object : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) = changed() }

    override fun onCreate() {
        super.onCreate()
        store = StepStore.get(this)
        thread.start(); handler = Handler(thread.looper)
        notifications().createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.steps_channel), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        try {
            ServiceCompat.startForeground(this, NOTE, note(), if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH else 0)
        } catch (e: RuntimeException) { stopSelf(); return } // Permission was taken away in between.
        running = true
        store.listen(changed)
        // Midnight and clock changes: show the new day's count at once.
        ContextCompat.registerReceiver(this, clock, IntentFilter(Intent.ACTION_DATE_CHANGED).apply { addAction(Intent.ACTION_TIME_CHANGED); addAction(Intent.ACTION_TIMEZONE_CHANGED) }, ContextCompat.RECEIVER_NOT_EXPORTED)
        Steps.listen(this, this, handler, 20)
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!running) return START_NOT_STICKY
        if (intent?.action == REFRESH) changed()
        if (!store.enabled || !Steps.allowed(this)) { stopSelf(); return START_NOT_STICKY }
        return START_STICKY
    }
    override fun onDestroy() {
        if (running) { running = false; store.unlisten(changed); unregisterReceiver(clock); Steps.unlisten(this, this) }
        handler.removeCallbacksAndMessages(null); thread.quitSafely()
        super.onDestroy()
    }
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onSensorChanged(event: SensorEvent) = store.record(event)
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun notifications() = getSystemService(NotificationManager::class.java)
    private fun note(): Notification {
        val n = NumberFormat.getIntegerInstance(); val steps = store.totalToday(); val goal = store.goal
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_note).setColor(0xFFC9962B.toInt())
            .setContentTitle(getString(R.string.steps_today, n.format(steps)))
            .setContentText(when { goal == 0 -> null; steps >= goal -> getString(R.string.steps_done); else -> getString(R.string.steps_left, n.format(goal - steps)) })
            .setProgress(goal, steps.coerceAtMost(goal), false)
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).build()
    }
    companion object {
        private const val CHANNEL = "steps"
        private const val NOTE = 1
        const val REFRESH = "refresh"
        @Volatile var running = false
    }
}

/** Reads the counter about every 15 minutes in case the phone has shut the service down. */
class StepJob : JobService(), SensorEventListener {
    private val handler = Handler(Looper.getMainLooper())
    private var params: JobParameters? = null
    private val finish = Runnable { done() }
    override fun onStartJob(p: JobParameters): Boolean {
        if (!StepStore.get(this).enabled || !Steps.allowed(this)) return false
        Steps.start(this)
        if (StepService.running || !Steps.listen(this, this, handler, 0)) return false
        params = p; handler.postDelayed(finish, 8000)
        return true
    }
    override fun onStopJob(p: JobParameters): Boolean { handler.removeCallbacks(finish); Steps.unlisten(this, this); return false }
    override fun onSensorChanged(event: SensorEvent) { StepStore.get(this).record(event); DayWidget.update(this); handler.removeCallbacks(finish); done() }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    private fun done() { Steps.unlisten(this, this); params?.let { jobFinished(it, false) }; params = null }
    companion object { const val ID = 1 }
}

/** Carries on counting and reminding after the phone restarts, the app is updated or the clock is changed. */
class RestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> { Steps.start(context); Reminders.schedule(context) }
            Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> { Reminders.schedule(context); DayWidget.update(context) }
        }
    }
}
