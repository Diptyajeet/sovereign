package app.sovereign.fitness

import android.graphics.Color
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    @Volatile var ready = false

    override fun onCreate(savedInstanceState: Bundle?) {
        val opened = SystemClock.elapsedRealtime()
        // Hold the splash until the first real screen is drawn, but never for long.
        installSplashScreen().setKeepOnScreenCondition { !ready && SystemClock.elapsedRealtime() - opened < 8000 }
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(bars, bars)
        registerPlugin(SovereignPlugin::class.java)
        super.onCreate(savedInstanceState)
        Steps.start(this)
    }
}
