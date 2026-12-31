package app.sovereign.fitness

import android.app.KeyguardManager
import android.content.Context

/** The optional app lock's setting. The check itself is Android's own fingerprint, face or PIN screen. */
object AppLock {
    /** Away longer than this and the app locks again. Shorter trips, such as taking a photo, do not. */
    const val GRACE_MS = 30_000L
    private fun prefs(c: Context) = c.getSharedPreferences("lock", Context.MODE_PRIVATE)
    fun on(c: Context) = prefs(c).getBoolean("on", false)
    fun set(c: Context, on: Boolean) { prefs(c).edit().putBoolean("on", on).commit() }
    /** Without a screen lock on the phone there is nothing to check against. */
    fun available(c: Context) = c.getSystemService(KeyguardManager::class.java).isDeviceSecure
}
