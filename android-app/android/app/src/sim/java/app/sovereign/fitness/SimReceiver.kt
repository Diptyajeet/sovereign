package app.sovereign.fitness

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.SystemClock

/** adb shell am broadcast -n app.sovereign.fitness.sim/app.sovereign.fitness.SimReceiver --el counter 1234 */
class SimReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) =
        StepStore.get(context).record(intent.getLongExtra("counter", 0), SystemClock.elapsedRealtime(), System.currentTimeMillis())
}
