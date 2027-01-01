package app.sovereign.fitness

import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.graphics.Color
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup.LayoutParams
import android.view.WindowManager
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    @Volatile var ready = false
    private var locked = false
    private var asking: ((Boolean) -> Unit)? = null
    private var leftAt = 0L
    private lateinit var cover: View
    private val stayLocked = object : OnBackPressedCallback(false) { override fun handleOnBackPressed() { moveTaskToBack(true) } }
    private val oldCheck = registerForActivityResult(StartActivityForResult()) { answered(it.resultCode == Activity.RESULT_OK) }

    @SuppressLint("InflateParams")
    override fun onCreate(savedInstanceState: Bundle?) {
        val opened = SystemClock.elapsedRealtime()
        // Hold the splash until the first real screen is drawn, but never for long.
        installSplashScreen().setKeepOnScreenCondition { !ready && !locked && SystemClock.elapsedRealtime() - opened < 8000 }
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(bars, bars)
        registerPlugin(SovereignPlugin::class.java)
        super.onCreate(savedInstanceState)
        cover = layoutInflater.inflate(R.layout.lock, null)
        addContentView(cover, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        cover.findViewById<View>(R.id.unlock).setOnClickListener { unlock() }
        onBackPressedDispatcher.addCallback(this, stayLocked)
        hideFromRecents()
        lock(AppLock.on(this) && AppLock.available(this))
        Steps.start(this)
    }
    override fun onStart() {
        super.onStart()
        if (leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > AppLock.GRACE_MS && asking == null && AppLock.on(this) && AppLock.available(this)) lock(true)
        leftAt = 0
    }
    override fun onResume() { super.onResume(); if (locked && asking == null) unlock() }
    override fun onStop() { leftAt = SystemClock.elapsedRealtime(); super.onStop() }

    /** Covers the app with an opaque screen, and hides what is behind it from screen readers too. */
    private fun lock(on: Boolean) {
        locked = on; stayLocked.isEnabled = on
        cover.visibility = if (on) View.VISIBLE else View.GONE
        bridge.webView.visibility = if (on) View.INVISIBLE else View.VISIBLE
    }
    private fun unlock() {
        // Removing the phone's screen lock needs its PIN, so whoever did that may come in.
        if (!AppLock.available(this)) return lock(false)
        confirm(getString(R.string.lock_open)) { if (it) lock(false) }
    }
    /** With the lock on, the recent-apps view shows an empty card, and screenshots are off. */
    fun hideFromRecents() {
        if (AppLock.on(this)) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    /** Asks for a fingerprint, face or the phone's PIN. */
    fun confirm(title: String, done: (Boolean) -> Unit) {
        if (asking != null || !AppLock.available(this)) return done(false)
        asking = done
        if (Build.VERSION.SDK_INT >= 30) {
            BiometricPrompt.Builder(this).setTitle(title).setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK or Authenticators.DEVICE_CREDENTIAL).build()
                .authenticate(CancellationSignal(), mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = answered(true)
                    override fun onAuthenticationError(code: Int, message: CharSequence?) = answered(false)
                })
        } else {
            @Suppress("DEPRECATION") val screen = getSystemService(KeyguardManager::class.java).createConfirmDeviceCredentialIntent(title, null)
            if (screen == null) answered(false) else oldCheck.launch(screen)
        }
    }
    private fun answered(ok: Boolean) { val done = asking; asking = null; done?.invoke(ok) }
}
