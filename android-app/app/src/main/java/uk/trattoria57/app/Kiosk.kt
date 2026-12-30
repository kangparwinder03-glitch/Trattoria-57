package uk.trattoria57.app

import android.app.Activity
import android.app.ActivityManager
import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/** Only used when a tablet is given the "full lock" from a computer (see README.md). */
class AdminReceiver : DeviceAdminReceiver()

/**
 * Keeps the tablet on the till.
 *  - Normal: the app is the tablet's Home screen (so it opens by itself after a restart, and the Home button
 *    comes back to it) and the screen is pinned. Android itself still lets someone unpin by holding buttons.
 *  - Full lock ("device owner", switched on once from a computer): nobody can leave without the PIN.
 */
object Kiosk {
    private fun prefs(c: Context) = c.getSharedPreferences("t57", Context.MODE_PRIVATE)
    private fun dpm(c: Context) = c.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
    private fun admin(c: Context) = ComponentName(c, AdminReceiver::class.java)

    fun fullLock(c: Context) = dpm(c).isDeviceOwnerApp(c.packageName)
    fun lockOn(c: Context) = hasPin(c) && prefs(c).getBoolean("lock", false)
    fun setLock(c: Context, on: Boolean) { prefs(c).edit().putBoolean("lock", on).apply() }

    fun isHome(c: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 29) return (c.getSystemService(RoleManager::class.java)).isRoleHeld(RoleManager.ROLE_HOME)
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        return c.packageManager.resolveActivity(i, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName == c.packageName
    }

    /** With the full lock: this app is always Home, and there's no swipe screen in front of it after a restart. */
    fun prepare(c: Context) {
        if (!fullLock(c)) return
        try {
            val d = dpm(c); val a = admin(c)
            d.setLockTaskPackages(a, arrayOf(c.packageName))
            val home = IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_HOME); addCategory(Intent.CATEGORY_DEFAULT) }
            d.addPersistentPreferredActivity(a, home, ComponentName(c, MainActivity::class.java))
            d.setKeyguardDisabled(a, true)
        } catch (_: Exception) {}
    }

    @Suppress("DEPRECATION")
    fun removeFullLock(c: Context) {
        if (!fullLock(c)) return
        try {
            val d = dpm(c); val a = admin(c)
            d.clearPackagePersistentPreferredActivities(a, c.packageName)
            d.setKeyguardDisabled(a, false)
            d.clearDeviceOwnerApp(c.packageName)
        } catch (_: Exception) {}
    }

    private fun locked(c: Context) =
        (c.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE

    fun lock(a: Activity) { if (lockOn(a) && !locked(a)) try { a.startLockTask() } catch (_: Exception) {} }
    /** Unlocks, then carries on once Android has really let go (it takes a moment, and blocks other apps until then). */
    fun unlock(a: Activity, then: () -> Unit = {}) {
        if (!locked(a)) { then(); return }
        try { a.stopLockTask() } catch (_: Exception) {}
        val h = Handler(Looper.getMainLooper()); var tries = 0
        h.postDelayed(object : Runnable {
            override fun run() { if (locked(a) && ++tries < 20) h.postDelayed(this, 100) else if (!a.isDestroyed) then() }
        }, 400)
    }

    // ---- the PIN: only a salted hash is kept, on this tablet ----
    fun hasPin(c: Context) = prefs(c).contains("pinHash")

    private fun hash(pin: String, salt: ByteArray): String =
        Base64.encodeToString(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(PBEKeySpec(pin.toCharArray(), salt, 20_000, 256)).encoded, Base64.NO_WRAP)

    fun setPin(c: Context, pin: String) {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        prefs(c).edit().putString("pinSalt", Base64.encodeToString(salt, Base64.NO_WRAP)).putString("pinHash", hash(pin, salt)).apply()
    }

    /** Seconds still to wait after too many wrong PINs. */
    fun waitSecs(c: Context): Long {
        val left = prefs(c).getLong("pinWait", 0) - System.currentTimeMillis()
        return if (left in 1..60_000) left / 1000 + 1 else 0
    }

    fun checkPin(c: Context, pin: String): Boolean {
        val p = prefs(c)
        val ok = hash(pin, Base64.decode(p.getString("pinSalt", "") ?: "", Base64.NO_WRAP)) == p.getString("pinHash", null)
        val bad = if (ok) 0 else p.getInt("pinBad", 0) + 1
        p.edit().putInt("pinBad", if (bad >= 5) 0 else bad).putLong("pinWait", if (bad >= 5) System.currentTimeMillis() + 60_000 else 0).apply()
        return ok
    }
}
