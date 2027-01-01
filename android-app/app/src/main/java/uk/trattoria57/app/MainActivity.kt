package uk.trattoria57.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.KeyguardManager
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.text.InputFilter
import android.text.InputType
import android.util.Base64
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File

/**
 * The Trattoria 57 app: the live website, full screen, with the screen kept awake.
 * Logins, the tablet's station and everything the website saves stay on the tablet
 * (they live in the app's own storage, which survives app updates).
 * Press and hold the top left corner for 5 seconds to open the tablet menu (asks for the lock PIN).
 */
class MainActivity : Activity() {
    companion object {
        const val HOME = "https://kangparwinder03-glitch.github.io/Trattoria-57/"
        private const val HOST = "kangparwinder03-glitch.github.io"
        private const val PATH = "/Trattoria-57"
        private const val PRINTER = "uk.trattoria57.printtest"
        /** The one open till. Becoming the Home screen makes Android start a second copy: the first then closes. */
        private var live: MainActivity? = null
        fun isOpen() = live != null
        private var toldOld = false
        private var crashSet = false
        private const val ASK_NOTIF = 1; private const val ASK_STEP = 2; private const val ASK_FILE = 3
        /** The website saves reports with a download link; a WebView can't save those itself, so hand the file to the app. */
        private const val SAVE_JS = """(function(){if(window.__t57dl)return;window.__t57dl=1;document.addEventListener('click',function(e){
var a=e.target&&e.target.closest?e.target.closest('a[download]'):null;if(!a||String(a.href).indexOf('blob:')!==0)return;e.preventDefault();
var n=a.download;fetch(a.href).then(function(r){return r.blob()}).then(function(b){var f=new FileReader();
f.onload=function(){T57App.saveFile(String(f.result).split(',')[1]||'',n,b.type||'')};f.readAsDataURL(b)})},true)})()"""
    }

    private lateinit var frame: FrameLayout
    private var web: WebView? = null
    private lateinit var offline: TextView
    private val main = Handler(Looper.getMainLooper())
    private var failed = false

    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var dialog: AlertDialog? = null
    private var replaced = false
    private var holding = false
    private val held = Runnable { holding = false; swallow = true; cancelTouch(); askPin("Tablet menu") { menu() } }
    private var swallow = false

    private val retry = Runnable { failed = false; web?.loadUrl(web?.url?.takeIf { isOurs(it) } ?: HOME) }
    private val updateTick = object : Runnable {
        override fun run() { Updater.check(this@MainActivity, false) { say(it) }; main.postDelayed(this, 30 * 60_000L) }
    }

    // ---- frozen page: ask the till to answer every 10 seconds; 4 misses in a row and it's reloaded ----
    private var missed = 0
    private val heartbeat = object : Runnable {
        override fun run() {
            main.postDelayed(this, 10_000)
            val w = web ?: return
            // A question box (like "Guest name") rightly pauses the page, and so does another app on top: don't count those.
            if (!hasWindowFocus()) { missed = 0; return }
            if (missed >= 4) { missed = 0; unfreeze(w); return }
            missed++
            w.evaluateJavascript("1") { if (web === w) missed = 0 }
        }
    }

    private fun unfreeze(w: WebView) {
        say("The till stopped responding, so it's being reloaded")
        // stopping the page's engine lands in onRenderProcessGone below, which rebuilds the page
        if (Build.VERSION.SDK_INT >= 29 && w.webViewRenderProcess?.terminate() == true) return
        rebuild(w)
    }

    private fun rebuild(old: WebView) {
        if (web !== old) return
        val last = old.url
        frame.removeView(old); old.destroy(); web = null; missed = 0
        main.post { if (!isDestroyed && web == null) { makeWeb(null, last?.takeIf { isOurs(it) } ?: HOME) } }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        comeBackAfterCrash()
        live?.let { it.replaced = true; it.finishAndRemoveTask() }
        live = this
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // After a restart, show over the swipe screen. A tablet with its own PIN or pattern still asks for it first.
        if (Build.VERSION.SDK_INT >= 27 && !(getSystemService(KEYGUARD_SERVICE) as KeyguardManager).isDeviceSecure) { setShowWhenLocked(true); setTurnScreenOn(true) }
        Kiosk.prepare(this)
        window.decorView.setBackgroundColor(Color.parseColor("#f4ecdc"))
        // Lets the automatic in-app test drive the website. Only possible when USB debugging is
        // switched on in the tablet's developer settings, which restaurant tablets don't have.
        WebView.setWebContentsDebuggingEnabled(adbOn())

        frame = FrameLayout(this)
        offline = TextView(this).apply {
            text = "📶  No internet — trying again…"
            textSize = 22f; gravity = Gravity.CENTER
            setTextColor(Color.parseColor("#3e4a22")); setBackgroundColor(Color.parseColor("#f4ecdc"))
            visibility = View.GONE
            setOnClickListener { main.removeCallbacks(retry); retry.run() }
        }
        setContentView(frame)
        makeWeb(savedInstanceState)
        frame.addView(offline, FrameLayout.LayoutParams(-1, -1))
        // Full-screen apps aren't resized for the keyboard, so make room for it here.
        frame.viewTreeObserver.addOnGlobalLayoutListener {
            val r = Rect(); frame.getWindowVisibleDisplayFrame(r)
            val at = IntArray(2); frame.getLocationOnScreen(at)
            val gap = at[1] + frame.height - r.bottom
            val pad = if (gap > frame.height * 0.15) gap else 0
            if (frame.paddingBottom != pad) frame.setPadding(0, 0, 0, pad)
        }

        getSharedPreferences("t57", MODE_PRIVATE).edit().putBoolean("open", true).apply()
        KeepAlive.start(this)
        nextStep()
        main.postDelayed(updateTick, 60_000L)
        main.postDelayed(heartbeat, 30_000L)
    }

    /** A fault in the app: close at once instead of showing "has stopped", so Android opens the till again. Twice in a minute: let Android deal with it. */
    private fun comeBackAfterCrash() {
        if (crashSet) return
        crashSet = true
        val usual = Thread.getDefaultUncaughtExceptionHandler(); val p = applicationContext.getSharedPreferences("t57", MODE_PRIVATE)
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            val now = System.currentTimeMillis(); val again = now - p.getLong("crashAt", 0) in 0..60_000
            p.edit().putLong("crashAt", now).commit()
            android.util.Log.e("T57", "app fault", e)
            if (again && usual != null) usual.uncaughtException(t, e) else android.os.Process.killProcess(android.os.Process.myPid())
        }
    }

    private fun adbOn() = try { Settings.Global.getInt(contentResolver, Settings.Global.ADB_ENABLED, 0) == 1 } catch (_: Exception) { false }

    @SuppressLint("SetJavaScriptEnabled")
    private fun makeWeb(state: Bundle?, start: String = HOME) {
        val w = WebView(this)
        web = w
        w.setBackgroundColor(Color.parseColor("#f4ecdc"))
        with(w.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true          // the website's saved data (login, station, carts)
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false   // new-order and alarm sounds play by themselves
            textZoom = 100
            setSupportMultipleWindows(false)
            userAgentString = userAgentString + " T57App/" + Updater.installed(this@MainActivity)
        }
        CookieManager.getInstance().setAcceptCookie(true)
        w.addJavascriptInterface(Bridge(), "T57App")
        w.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null); fileCb = cb
                leave(onCancel = { fileDone(null) }) {
                    try { @Suppress("DEPRECATION") startActivityForResult(p.createIntent(), ASK_FILE) } catch (_: Exception) { fileDone(null); say("No photos app on this tablet") }
                }
                return true
            }
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val u = req.url.toString()
                if (isOurs(u)) return false
                openOutside(req.url); return true
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, err: WebResourceError) {
                if (req.isForMainFrame) noPage()
            }
            override fun onReceivedHttpError(view: WebView, req: WebResourceRequest, res: WebResourceResponse) {
                if (req.isForMainFrame) noPage()
            }
            override fun onPageFinished(view: WebView, url: String) {
                if (!failed) offline.visibility = View.GONE
                if (isOurs(url)) view.evaluateJavascript(SAVE_JS, null)
                CookieManager.getInstance().flush()
            }
            // If the page's engine crashes or Android reclaims it, rebuild it and carry on (instead of the app closing).
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                rebuild(view)
                return true
            }
        }
        frame.addView(w, 0, FrameLayout.LayoutParams(-1, -1))
        if (state == null || w.restoreState(state) == null) w.loadUrl(start)
    }

    private fun noPage() {
        failed = true; offline.visibility = View.VISIBLE
        main.removeCallbacks(retry); main.postDelayed(retry, 5000)
    }

    private fun isOurs(u: String): Boolean {
        val uri = Uri.parse(u)
        return (uri.scheme == "https" && uri.host == HOST && (uri.path ?: "").startsWith(PATH)) || uri.scheme == "about" || uri.scheme == "blob" || uri.scheme == "data"
    }

    /** Phone numbers, emails, WhatsApp, review links… open in the tablet's own apps. */
    private fun openOutside(uri: Uri) = leave {
        try {
            val i = if (uri.scheme == "intent") Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, uri)
            i.addCategory(Intent.CATEGORY_BROWSABLE); i.component = null; i.selector = null
            startActivity(i)
        } catch (_: ActivityNotFoundException) { say("No app on this tablet can open that"); Kiosk.lock(this) } catch (_: Exception) { Kiosk.lock(this) }
    }

    private fun say(msg: String) { main.post { Toast.makeText(this, msg, Toast.LENGTH_LONG).show() } }

    /** First start: Android's own questions one after another (each asked once), then the lock PIN. */
    private fun nextStep() {
        if (replaced || isFinishing || isDestroyed || oldEngine()) return
        val p = getSharedPreferences("t57", MODE_PRIVATE)
        fun once(k: String): Boolean { if (p.getBoolean(k, false)) return false; p.edit().putBoolean(k, true).apply(); return true }
        @Suppress("DEPRECATION")
        fun open(i: Intent): Boolean = try { startActivityForResult(i, ASK_STEP); true } catch (_: Exception) { false }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && once("askedNotif")) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASK_NOTIF); return
        }
        @SuppressLint("BatteryLife")
        if (!(getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName) && once("askedBattery") &&
            open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))) return
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls() && !Kiosk.fullLock(this) && once("askedInstall") &&
            open(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))) {
            say("Switch this on so the app can update itself, then press Back"); return
        }
        if (!Kiosk.isHome(this) && !Kiosk.fullLock(this) && once("askedHome") && askHome()) return
        if (!Kiosk.hasPin(this) && !p.getBoolean("askedPin", false)) newPin()
    }

    /** The till can't go online on a very old web engine (it's updated from the Play Store, not with Android). Says so once each start. */
    private fun oldEngine(): Boolean {
        if (toldOld || Build.VERSION.SDK_INT < 26) return false
        val pkg = WebView.getCurrentWebViewPackage() ?: return false
        if ((pkg.versionName?.substringBefore('.')?.toIntOrNull() ?: 999) >= 100) return false
        toldOld = true
        var going = false
        show(AlertDialog.Builder(this).setTitle("This tablet needs an update first")
            .setMessage("The part of Android that shows the till is too old, so the till can't connect. Tap Update now, update it in the Play Store, then restart the tablet.")
            .setPositiveButton("Update now") { _, _ -> going = true; openOutside(Uri.parse("market://details?id=" + pkg.packageName)) }
            .setNegativeButton("Close", null).setOnDismissListener { if (!going) nextStep() })
        return true
    }

    /** Makes the till the tablet's Home screen: it then opens by itself when the tablet starts. */
    private fun askHome(): Boolean = try {
        @Suppress("DEPRECATION")
        startActivityForResult(if (Build.VERSION.SDK_INT >= 29) getSystemService(RoleManager::class.java).createRequestRoleIntent(RoleManager.ROLE_HOME)
            else Intent(Settings.ACTION_HOME_SETTINGS), ASK_STEP); true
    } catch (_: Exception) { false }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        if (code == ASK_NOTIF) { KeepAlive.start(this); nextStep() }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        if (code == ASK_STEP) nextStep()
        if (code == ASK_FILE) fileDone(WebChromeClient.FileChooserParams.parseResult(result, data))
    }

    private fun fileDone(u: Array<Uri>?) { fileCb?.onReceiveValue(u); fileCb = null; Kiosk.lock(this) }

    // ---- the lock ----
    /** Runs something that opens another app. When the tablet is locked it needs the PIN; it locks again on the way back. */
    private fun leave(onCancel: () -> Unit = {}, go: () -> Unit) {
        if (!Kiosk.lockOn(this)) { go(); return }
        askPin("This opens another app", onCancel) { Kiosk.unlock(this, go) }
    }

    private fun show(b: AlertDialog.Builder): AlertDialog { dialog?.dismiss(); return b.show().also { dialog = it } }

    private fun pinBox(hint: String) = EditText(this).apply {
        inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        filters = arrayOf(InputFilter.LengthFilter(8)); this.hint = hint; gravity = Gravity.CENTER; textSize = 24f; contentDescription = hint
    }

    private fun askPin(title: String, onCancel: () -> Unit = {}, ok: () -> Unit) {
        if (!Kiosk.hasPin(this)) { ok(); return }
        val box = pinBox("Lock PIN"); var done = false
        val d = show(AlertDialog.Builder(this).setTitle(title).setMessage("Enter the tablet's lock PIN").setView(box)
            .setPositiveButton("OK", null).setNegativeButton("Cancel", null).setOnDismissListener { if (!done) onCancel() })
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val wait = Kiosk.waitSecs(this)
            if (wait > 0) d.setMessage("Too many wrong tries. Wait $wait seconds.")
            else if (Kiosk.checkPin(this, box.text.toString())) { done = true; d.dismiss(); ok() }
            else { box.text.clear(); d.setMessage("Wrong PIN. Try again.") }
        }
    }

    private fun newPin() {
        val box = pinBox("4 to 8 numbers")
        val d = show(AlertDialog.Builder(this).setTitle("Choose a lock PIN").setCancelable(false).setView(box)
            .setMessage("Staff can't leave the till without it. Write it down.\n\nTo open the tablet menu later, press and hold the top left corner of the screen for 5 seconds.")
            .setPositiveButton("Lock the tablet", null)
            .setNegativeButton("Not now") { _, _ -> getSharedPreferences("t57", MODE_PRIVATE).edit().putBoolean("askedPin", true).apply() })
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if (box.text.length < 4) d.setMessage("The PIN needs at least 4 numbers.")
            else { Kiosk.setPin(this, box.text.toString()); Kiosk.setLock(this, true); d.dismiss(); Kiosk.lock(this) }
        }
    }

    private fun menu() {
        val items = ArrayList<Pair<String, () -> Unit>>()
        val on = Kiosk.lockOn(this)
        fun out(i: Intent) = Kiosk.unlock(this) { try { startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); say("Press the Home button to come back to the till") } catch (_: Exception) { say("Couldn't open that"); Kiosk.lock(this) } }
        packageManager.getLaunchIntentForPackage(PRINTER)?.let { i -> items.add("🖨  Open T57 Printer" to { out(i) }) }
        items.add("⚙  Tablet settings (Wi-Fi, sound)" to { out(Intent(Settings.ACTION_SETTINGS)) })
        otherHome()?.let { i -> items.add("📱  Leave the till" to { out(i) }) }
        items.add("🔄  Reload the till" to { retry.run() })
        items.add("⬇  Check for an app update" to { Updater.check(this, true) { say(it) } })
        if (!Kiosk.isHome(this) && !Kiosk.fullLock(this)) items.add("🏠  Open the till when the tablet starts" to { Kiosk.unlock(this) { if (!askHome()) Kiosk.lock(this) } })
        items.add(if (on) "🔓  Turn the lock off" to { Kiosk.setLock(this, false); Kiosk.unlock(this); say("The lock is off") }
            else "🔒  Turn the lock on" to { if (Kiosk.hasPin(this)) { Kiosk.setLock(this, true); Kiosk.lock(this) } else newPin() })
        if (Kiosk.hasPin(this)) items.add("🔢  Change the PIN" to { newPin() })
        if (Kiosk.fullLock(this)) items.add("🧰  Remove the full lock from this tablet" to { Kiosk.setLock(this, false); Kiosk.unlock(this) { Kiosk.removeFullLock(this); say("Full lock removed") } })
        show(AlertDialog.Builder(this).setTitle("Tablet menu (app version ${Updater.installed(this)})")
            .setItems(items.map { it.first }.toTypedArray()) { _, n -> items[n].second() }.setNegativeButton("Close", null))
    }

    /** The tablet's own Home screen (Samsung, Lenovo…). */
    private fun otherHome(): Intent? {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val a = packageManager.queryIntentActivities(home, 0).map { it.activityInfo }
            .firstOrNull { it.packageName != packageName && it.packageName != "com.android.settings" } ?: return null
        return Intent(home).setClassName(a.packageName, a.name)
    }

    /** Watches for a 5-second hold in the top left corner. Everything else goes to the till as normal. */
    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        val corner = 72 * resources.displayMetrics.density
        val inside = e.pointerCount == 1 && e.x < corner && e.y < corner
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { swallow = false; if (inside) { holding = true; main.postDelayed(held, 5000) } }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> stopHold()
            else -> if (!inside) stopHold()
        }
        return if (swallow) true else super.dispatchTouchEvent(e)
    }
    private fun stopHold() { if (holding) { holding = false; main.removeCallbacks(held) } }
    private fun cancelTouch() {
        val t = android.os.SystemClock.uptimeMillis()
        val c = MotionEvent.obtain(t, t, MotionEvent.ACTION_CANCEL, 0f, 0f, 0); super.dispatchTouchEvent(c); c.recycle()
    }

    private fun immersive() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) immersive() }

    override fun onResume() {
        super.onResume(); immersive()
        getSharedPreferences("t57", MODE_PRIVATE).edit().putBoolean("open", true).apply()
        KeepAlive.start(this)
        KeepAlive.clearReopen(this)
        Kiosk.lock(this)
        // just after the full lock is switched on, Android can need a moment to allow it
        if (Kiosk.fullLock(this)) main.postDelayed({ if (hasWindowFocus()) Kiosk.lock(this) }, 2000)
    }

    // The website is never paused here: orders keep syncing while another app is on top or the screen is off.
    override fun onPause() { super.onPause(); CookieManager.getInstance().flush() }

    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); web?.saveState(out) }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent) }

    /** Back closes the open pop-up first, then goes back a screen. It never closes the app by accident. */
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val w = web ?: return
        w.evaluateJavascript("(function(){var o=[].slice.call(document.querySelectorAll('.overlay.show')).pop();if(!o)return 'none';var x=o.querySelector('.x,#xClose,[data-xdone]');if(x){x.click();return 'closed'}return 'none'})()") { r ->
            if (r?.contains("none") != false && w.canGoBack()) w.goBack()
        }
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        dialog?.dismiss()
        if (live === this) live = null
        if (isFinishing && !replaced) {
            getSharedPreferences("t57", MODE_PRIVATE).edit().putBoolean("open", false).apply()
            KeepAlive.stop(this, reopen = true)
        }
        web?.let { frame.removeView(it); it.destroy() }; web = null
        super.onDestroy()
    }

    /** What the website can ask the app for (window.T57App in the page). */
    inner class Bridge {
        @JavascriptInterface fun version(): Long = Updater.installed(this@MainActivity)
        @JavascriptInterface fun checkUpdate() { Updater.check(this@MainActivity, true) { say(it) } }
        /** A report or picture made by the website: saved in the tablet's Downloads, with a button to email or share it. */
        @JavascriptInterface fun saveFile(b64: String, name: String, type: String) {
            try {
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                val safe = name.replace(Regex("[^A-Za-z0-9._ -]"), "_").trim('.', ' ').ifBlank { "Trattoria57" }
                val mime = type.substringBefore(';').ifBlank { "application/octet-stream" }
                var saved = false
                if (Build.VERSION.SDK_INT >= 29) {
                    val v = ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, safe); put(MediaStore.MediaColumns.MIME_TYPE, mime); put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS) }
                    contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v)?.let { u -> contentResolver.openOutputStream(u)?.use { it.write(bytes); saved = true } }
                }
                val dir = File(cacheDir, "pdf").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
                val f = File(dir, safe).apply { writeBytes(bytes) }
                val uri = FileProvider.getUriForFile(this@MainActivity, "uk.trattoria57.app.files", f)
                val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                    .putExtra(Intent.EXTRA_SUBJECT, f.nameWithoutExtension.replace('_', ' ')).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                main.post {
                    show(AlertDialog.Builder(this@MainActivity).setTitle(safe).setMessage(if (saved) "Saved in this tablet's Downloads." else "Ready to send.")
                        .setPositiveButton("Email or share") { _, _ -> leave { try { startActivity(Intent.createChooser(send, "Send it with")) } catch (_: Exception) { Kiosk.lock(this@MainActivity) } } }
                        .setNegativeButton("Close", null))
                }
            } catch (e: Exception) { say("Couldn't save that file here") }
        }
    }
}
