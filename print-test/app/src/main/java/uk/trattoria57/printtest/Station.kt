package uk.trattoria57.printtest

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Talks to the Trattoria 57 database (Supabase) — the same one the website uses. */
object Cloud {
    const val BASE = "https://uzrkewizkqdnqpovwune.supabase.co"
    const val KEY = "sb_publishable_Hix2EgA_xpjxMYFvmarVIQ_Hj0qx3YM"

    // ---- sign-in (the restaurant login): needed once the database is locked down ----
    private var prefs: android.content.SharedPreferences? = null
    @Volatile private var token: String? = null
    @Volatile private var tokenExp = 0L
    fun init(ctx: android.content.Context) { if (prefs == null) prefs = ctx.applicationContext.getSharedPreferences("t57", android.content.Context.MODE_PRIVATE) }
    val signedInAs: String get() = prefs?.getString("auth_email", "") ?: ""

    private fun authCall(grant: String, body: JSONObject): Boolean {
        val c = (URL("$BASE/auth/v1/token?grant_type=$grant").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"; connectTimeout = 8000; readTimeout = 12000; doOutput = true
            setRequestProperty("apikey", KEY); setRequestProperty("Content-Type", "application/json") }
        try {
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            if (c.responseCode !in 200..299) return false
            val j = JSONObject(c.inputStream.bufferedReader().readText())
            token = j.getString("access_token"); tokenExp = System.currentTimeMillis() + j.optLong("expires_in", 3600) * 1000
            prefs?.edit()?.putString("auth_refresh", j.optString("refresh_token"))?.apply()
            return true
        } finally { c.disconnect() }
    }

    /** Signs this tablet in. Keeps the login so it can sign itself back in after a restart. */
    fun signIn(email: String, password: String): Boolean {
        val ok = try { authCall("password", JSONObject().put("email", email).put("password", password)) } catch (_: Exception) { false }
        if (ok) prefs?.edit()?.putString("auth_email", email)?.putString("auth_pass", password)?.apply()
        return ok
    }
    fun signOut() { token = null; tokenExp = 0; prefs?.edit()?.remove("auth_email")?.remove("auth_pass")?.remove("auth_refresh")?.apply() }

    @Synchronized private fun bearer(): String {
        val p = prefs ?: return KEY
        if (token != null && System.currentTimeMillis() < tokenExp - 120_000) return token!!
        val rt = p.getString("auth_refresh", "") ?: ""
        if (rt.isNotBlank() && try { authCall("refresh_token", JSONObject().put("refresh_token", rt)) } catch (_: Exception) { false }) return token!!
        val e = p.getString("auth_email", "") ?: ""; val pw = p.getString("auth_pass", "") ?: ""
        if (e.isNotBlank() && pw.isNotBlank() && try { authCall("password", JSONObject().put("email", e).put("password", pw)) } catch (_: Exception) { false }) return token!!
        return KEY
    }

    private fun conn(path: String, method: String) = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
        requestMethod = method; connectTimeout = 8000; readTimeout = 12000
        setRequestProperty("apikey", KEY); setRequestProperty("Authorization", "Bearer ${bearer()}")
        setRequestProperty("Content-Type", "application/json"); setRequestProperty("Accept", "application/json")
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    /** Saved items in a collection, filtered on text fields (e.g. "date" to "2026-11-09").
     *  unprinted = only items no printer has printed yet; since = only items created at/after that time.
     *  (These checks run every few seconds all day, so the database only sends what's still waiting:
     *  usually nothing. Downloading the whole day each time used most of the free data allowance.) */
    fun list(coll: String, filters: List<Pair<String, String>>, unprinted: Boolean = false, since: Long = 0L): List<Pair<String, JSONObject>> =
        either({ TillHub.list(coll, filters, unprinted, since) }) { onlineList(coll, filters, unprinted, since) }

    /** Adds fields to a saved item (used to mark an order as printed). */
    fun merge(coll: String, id: String, patch: JSONObject) { either({ if (TillHub.merge(coll, id, patch)) Unit else null }) { onlineMerge(coll, id, patch) } }

    // ---- no internet: the till computer (Windows app) keeps a copy of everything, so orders still print over the Wi-Fi ----
    // Online first, as always. When online fails, the till computer, and it stays on the till (asking online first
    // would hold every ticket up while it times out) until a quick check every 30 seconds sees the internet is back.
    @Volatile private var onlineDown = false
    @Volatile private var nextProbe = 0L
    /** true while tickets are coming from the till computer because the internet is down */
    @Volatile var viaTill = false
        private set
    private fun <T> either(hub: () -> T?, online: () -> T): T {
        if (onlineDown) hub()?.let { viaTill = true; probeLater(); return it }
        try { val r = online(); onlineDown = false; viaTill = false; TillHub.lookForTill(); return r }
        catch (e: Exception) {
            onlineDown = true; nextProbe = System.currentTimeMillis() + 30_000L
            hub()?.let { viaTill = true; return it }
            viaTill = false
            throw e
        }
    }
    private fun probeLater() {
        if (System.currentTimeMillis() < nextProbe) return
        nextProbe = System.currentTimeMillis() + 30_000L
        Thread {
            try {
                val c = (URL("$BASE/auth/v1/health").openConnection() as HttpURLConnection).apply { connectTimeout = 4000; readTimeout = 4000; setRequestProperty("apikey", KEY) }
                try { if (c.responseCode in 200..499) onlineDown = false } finally { c.disconnect() }
            } catch (_: Exception) {}
        }.apply { isDaemon = true }.start()
    }
    /** Used by the till: reads the till computer's details online (only signed-in devices can). */
    internal fun get(path: String): String {
        val c = conn(path, "GET")
        try { if (c.responseCode !in 200..299) throw Exception("HTTP ${c.responseCode}"); return c.inputStream.bufferedReader().readText() } finally { c.disconnect() }
    }
    internal val savedLogin: Pair<String, String> get() = (prefs?.getString("auth_email", "") ?: "") to (prefs?.getString("auth_pass", "") ?: "")
    internal val store: android.content.SharedPreferences? get() = prefs

    private fun onlineList(coll: String, filters: List<Pair<String, String>>, unprinted: Boolean, since: Long): List<Pair<String, JSONObject>> {
        val q = StringBuilder("/rest/v1/t57_docs?select=id,data&coll=eq.").append(enc(coll))
        filters.forEach { (k, v) -> q.append('&').append(enc("data->>$k")).append("=eq.").append(enc(v)) }
        // (an order saved back by a tablet can carry printed = 0, which still means "not printed")
        if (unprinted) q.append("&or=").append(enc("(data->>printed.is.null,data->>printed.eq.0)"))
        if (since > 0) q.append('&').append(enc("data->createdAt")).append("=gte.").append(since)
        val c = conn(q.toString(), "GET")
        try {
            if (c.responseCode !in 200..299) throw Exception("HTTP ${c.responseCode} " + (c.errorStream?.bufferedReader()?.readText()?.take(100) ?: ""))
            val arr = JSONArray(c.inputStream.bufferedReader().readText())
            return (0 until arr.length()).map { val o = arr.getJSONObject(it); o.getString("id") to o.getJSONObject("data") }
        } finally { c.disconnect() }
    }

    private fun onlineMerge(coll: String, id: String, patch: JSONObject) {
        val c = conn("/rest/v1/rpc/t57_merge", "POST"); c.doOutput = true
        try {
            c.outputStream.use { it.write(JSONObject().put("c", coll).put("i", id).put("patch", patch).toString().toByteArray()) }
            if (c.responseCode !in 200..299) throw Exception("HTTP ${c.responseCode}")
        } finally { c.disconnect() }
    }
}

/**
 * The till computer (Trattoria 57 for Windows) as the restaurant hub. It keeps every order on the computer and the
 * tablets save there over the Wi-Fi, so with the internet down this printer still gets its tickets from it.
 * Found online (its address and linking key), remembered on this tablet, linked by itself: nothing to set up.
 */
object TillHub {
    @Volatile private var lastLook = 0L
    @Volatile private var lastPair = 0L
    @Volatile private var working = ""   // the address that answered last

    private val p get() = Cloud.store
    private fun urls(): List<String> {
        val a = try { JSONArray(p?.getString("hub_urls", "[]") ?: "[]") } catch (_: Exception) { JSONArray() }
        val l = (0 until a.length()).map { a.optString(it) }.filter { it.startsWith("http://") }
        return if (working in l) listOf(working) + (l - working) else l
    }

    /** Online: note the till computer's addresses and linking key (every couple of minutes, a tiny read). */
    fun lookForTill() {
        if (System.currentTimeMillis() - lastLook < 120_000L) return
        lastLook = System.currentTimeMillis()
        try {
            val arr = JSONArray(Cloud.get("/rest/v1/t57_docs?select=data&coll=eq.hub&id=eq.main"))
            if (arr.length() == 0) return
            val d = arr.getJSONObject(0).getJSONObject("data")
            val u = d.optJSONArray("urls") ?: JSONArray().apply { if (d.optString("url").isNotBlank()) put(d.optString("url")) }
            if (u.length() == 0) return
            p?.edit()?.putString("hub_urls", u.toString())?.putString("hub_key", d.optString("key"))?.apply()
            if ((p?.getString("hub_tok", "") ?: "").isBlank()) pair()
        } catch (_: Exception) {}
    }

    /** Links this tablet to the till computer: with the linking key, or the restaurant login kept on this tablet. */
    private fun pair(): String {
        if (System.currentTimeMillis() - lastPair < 30_000L) return ""
        lastPair = System.currentTimeMillis()
        val (email, pass) = Cloud.savedLogin
        val body = JSONObject().put("key", p?.getString("hub_key", "") ?: "").put("email", email).put("password", pass).put("name", "T57 Printer " + (android.os.Build.MODEL ?: ""))
        for (u in urls()) try {
            val r = post(u + "hub/pair", body, null) ?: continue
            if (r.first == 200) { val t = JSONObject(r.second).optString("token"); if (t.isNotBlank()) { p?.edit()?.putString("hub_tok", t)?.apply(); working = u; return t } }
        } catch (_: Exception) {}
        return ""
    }

    private fun post(url: String, body: JSONObject, tok: String?): Pair<Int, String>? {
        val c = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"; connectTimeout = 3000; readTimeout = 8000; doOutput = true
            setRequestProperty("Content-Type", "application/json"); if (tok != null) setRequestProperty("Authorization", "Bearer $tok") }
        try {
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            val code = c.responseCode
            return code to ((if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.readText() ?: "")
        } catch (_: Exception) { return null } finally { c.disconnect() }
    }

    /** Asks the till computer. null = not there / not ready (then the caller goes online). */
    private fun api(q: JSONObject): String? {
        if (urls().isEmpty()) return null
        var tok = p?.getString("hub_tok", "") ?: ""
        if (tok.isBlank()) tok = pair()
        if (tok.isBlank()) return null
        for (u in urls()) {
            var r = post(u + "hub/api", q, tok) ?: continue
            if (r.first == 401) { p?.edit()?.remove("hub_tok")?.apply(); lastPair = 0L; val t = pair(); if (t.isBlank()) return null; r = post(u + "hub/api", q, t) ?: continue }
            if (r.first == 200) { working = u; return r.second }
            return null   // 503: still copying from online when it started
        }
        return null
    }

    fun list(coll: String, filters: List<Pair<String, String>>, unprinted: Boolean, since: Long): List<Pair<String, JSONObject>>? {
        val f = JSONArray(); filters.forEach { (k, v) -> f.put(JSONArray().put(k).put(v)) }
        val t = api(JSONObject().put("op", "printlist").put("coll", coll).put("filters", f).put("unprinted", unprinted).put("since", since)) ?: return null
        return try { val a = JSONArray(t); (0 until a.length()).map { val x = a.getJSONArray(it); x.getString(0) to x.getJSONObject(1) } } catch (_: Exception) { null }
    }

    fun merge(coll: String, id: String, patch: JSONObject): Boolean = api(JSONObject().put("op", "merge").put("coll", coll).put("id", id).put("patch", patch)) != null
}

/** Turns orders and print jobs from the website into printer slips. */
object Format {
    private val ALG = Regex("allerg|gluten|coeliac|celiac|dairy|lactose|\\bnuts?\\b|peanut|shellfish|prawn|\\begg|sesame|vegan|soya|\\bfish\\b|mustard|celery|anaphyl", RegexOption.IGNORE_CASE)

    fun ticket(t: JSONObject, cols: Int, lg: Logos, copy: Int = 1, copies: Int = 1, training: Boolean = false, big: Boolean = false, buzz: Boolean = false): ByteArray = EscPos(cols).apply {
        val bar = t.optString("station") == "bar"
        heavy()   // kitchen and bar: all text bold and extra dark (owner, Dec 2026: bar too)
        // owner, Dec 2026: no logo on bar slips
        if (!bar) { if (lg.small != null) image(lg.small).feed(1) else align(1).bold(true).line("TRATTORIA 57").bold(false) }
        align(1).bold(true).line(if (bar) "*** BAR ***" else "*** KITCHEN ***")
        if (training) line("** TRAINING - NOT REAL **")
        if (copies > 1) line("Copy $copy of $copies")
        if (t.optBoolean("pickup")) {
            // pickups/takeaways: collection time huge at the very top, everything cooked together (no courses)
            val pat = t.optString("pat")
            if (!bar) { line("COLLECTION TIME"); size(4, 4).line(if (pat.isNotBlank()) pat else "ASAP").size(1, 1); bar(8) }
            else if (pat.isNotBlank()) size(2, 2).line("FOR $pat").size(1, 1)
            // takeaway number: kitchen prints it as big as the collection time, centred, so it can be called out at a glance
            // owner, Dec 2026: TAKEAWAY itself printed bigger on the kitchen slip
            align(1); if (!bar) size(2, 2); line("TAKEAWAY").size(if (bar) 2 else 4, if (bar) 2 else 4).line("#" + t.optInt("pno")).size(1, 1).align(0)
            val who = listOf(t.optString("pname"), t.optString("pphone")).filter { it.isNotBlank() }.joinToString(" · ")
            if (who.isNotBlank()) wline(who)
            // website orders (owner, Dec 2026): a big white-on-black banner so nobody misses how it's paid
            if (t.optBoolean("web")) {
                val card = t.optString("paid") == "card"
                val amt = Regex("£\\s?([0-9]+(?:\\.[0-9]{1,2})?)").find(t.optString("note"))?.groupValues?.get(1)
                val cash = if (amt != null) "CASH £" + String.format(Locale.UK, "%.2f", amt.toDouble()) else "CASH"
                align(1).feed(1).reverse(true).size(2, 2).line(" ONLINE ORDER ")
                line(if (card) " CARD - PAID " else " $cash ")
                if (!card) line(" TAKE PAYMENT ")
                size(1, 1).reverse(false).feed(1).align(0)
            }
        } else { val ts = if (bar) 3 else 2; size(ts, ts).line(t.optString("label").uppercase(Locale.UK)).size(1, 1) }   // owner, Dec 2026: bigger table on bar slips
        bold(false)
        val time = SimpleDateFormat("HH:mm", Locale.UK).format(Date(t.optLong("createdAt", System.currentTimeMillis())))
        if (t.optLong("firedAt", 0L) > 0L) line("*** MAINS - FIRED ***")
        val covers = t.optInt("covers")
        line("Order #${t.optInt("no")} · $time" + if (covers > 0) " · $covers covers" else "")
        val by = t.optString("byName")
        if (t.optBoolean("qr")) line("Ordered by QR code") else if (by.isNotBlank()) line("Waiter: $by")
        align(0).rule()
        var alg = ALG.containsMatchIn(t.optString("note"))
        var total = 0.0
        val items = t.optJSONArray("items") ?: JSONArray()
        // kitchen: group by course — STARTERS, thick bar, MAINS, thick bar, DESSERTS
        val order = mutableListOf<Int>()
        val course = { i: Int -> items.getJSONObject(i).optString("c") }
        val grouped = !bar && !t.optBoolean("pickup") && (0 until items.length()).any { course(it).isNotBlank() }
        // kitchen: skip deal price lines ("kx", e.g. "Monday offer"), the dishes are listed separately
        val skip = { i: Int -> val y = items.getJSONObject(i); y.optBoolean("v") || (!bar && y.optBoolean("kx")) }
        if (grouped) { for (c in listOf("s", "m", "", "d")) for (i in 0 until items.length()) if (course(i) == c && !skip(i)) order += i }
        else for (i in 0 until items.length()) if (!skip(i)) order += i
        var lastC: String? = null
        for (i in order) {
            val x = items.getJSONObject(i)
            if (grouped) {
                val c = x.optString("c").ifBlank { "m" }
                if (c != lastC) {
                    if (lastC != null) { feed(1); bar(12); feed(1) }
                    align(1).bold(true).reverse(true).size(2, 2)
                        .line(" " + when (c) { "s" -> "STARTERS"; "d" -> "DESSERTS"; else -> "MAINS" } + " ")
                        .size(1, 1).reverse(false).bold(false).align(0)
                    lastC = c
                }
            }
            val q = x.optInt("q", 1); val amt = q * x.optDouble("p", 0.0); total += amt
            // kitchen prints the English name the website saves as "en" (older orders: the Italian "n"); bar stays Italian
            val dish = if (bar) x.optString("n") else x.optString("en").ifBlank { x.optString("n") }
            val name = "$q x $dish"; val price = money(amt)
            val guest = x.optString("g")
            val note = if (!bar && x.has("kn")) x.optString("kn") else x.optString("note")   // kitchen: the note without the deal name
            val isAlg = note.isNotBlank() && ALG.containsMatchIn(note)
            if (isAlg) alg = true
            if (!bar) {
                // kitchen: no prices. Dish ("1x Garlic Mushrooms") and options drawn big and heavy, normal letter spacing
                val paper = if (cols >= 48) 576 else 384
                // takeaways (owner, Dec 2026): dishes and options bigger again
                val tk = if (t.optBoolean("pickup")) 1.12f else 1f
                image(TextPic.make("${q}x $dish", paper, (if (big) 64f else 52f) * tk, 40))
                if (guest.isNotBlank()) bold(true).size(1, 2).line("   for: $guest").size(1, 1).bold(false)
                if (note.isNotBlank()) image(TextPic.make((if (isAlg) "> !! " else "> ") + note, paper, (if (big) 52f else 42f) * tk, 32))
                feed(1)
            } else if (big) {
                // extra-large: dish name double width + double height (the printer wraps long names), price small underneath
                bold(true).size(2, 2).wline(name).size(1, 1).bold(false)
                lr(if (guest.isNotBlank()) "   for: $guest" else "", price)
                if (note.isNotBlank()) bold(true).size(1, 2).wline((if (isAlg) " > !! " else " > ") + note, "   ").size(1, 1).bold(false)
                feed(1)
            } else {
                bold(true).size(1, 2)
                if (name.length + price.length + 1 > cols) wline(name).lr("", price) else lr(name, price)
                size(1, 1).bold(false)
                if (guest.isNotBlank()) line("   for: $guest")
                if (note.isNotBlank()) {
                    if (isAlg) bold(true).wline("   > !! $note", "     ").bold(false) else wline("   > $note", "     ")
                }
            }
        }
        rule()
        if (bar) { bold(true).lr("TOTAL", money(total)).bold(false); rule() }   // kitchen tickets: no prices
        val tn = t.optString("note")
        if (tn.isNotBlank()) { bold(true); if (big) size(1, 2); wline("NOTE: $tn").size(1, 1).bold(false); rule() }
        if (alg) align(1).bold(true).size(1, 2).line("!! ALLERGY - CHECK NOTES !!").size(1, 1).bold(false).align(0)
        feed(4); cut()
        if (buzz) buzz()   // kitchen printer with a buzzer: beep and flash the light for a new order
    }.bytes()

    /** Bills and reports: the website sends ready-made lines. */
    fun job(j: JSONObject, cols: Int, lg: Logos): ByteArray = EscPos(cols).apply {
        val logo = j.optString("logo", "full")
        if (logo == "small") { if (lg.small != null) image(lg.small).feed(1) }
        else if (logo != "none") {
            if (lg.full != null) image(lg.full) else align(1).bold(true).line("T R A T T O R I A").size(2, 2).line("57").size(1, 1).line("ITALIAN KITCHEN & BAR").bold(false)
            align(1).line("55/57 Gisburn Road, Barnoldswick").line("BB18 5HB  ·  01282 816554").align(0).rule('=')
        }
        val lines = j.optJSONArray("lines") ?: JSONArray()
        for (i in 0 until lines.length()) {
            val o = lines.optJSONObject(i) ?: continue
            val b = o.optInt("b") == 1
            when {
                o.has("rule") -> rule(o.optString("rule").firstOrNull() ?: '-')
                o.has("l") -> {
                    val l = o.optString("l"); val r = o.optString("r")
                    if (o.optInt("s", 1) > 1) {
                        // big line (TOTAL): double width + height, so it reads by torchlight
                        val c2 = cols / 2; val room = c2 - r.length - 1
                        val ll = if (l.length > room) l.substring(0, maxOf(0, room)) else l
                        bold(true).size(2, 2).line(ll + " ".repeat(maxOf(1, c2 - ll.length - r.length)) + r).size(1, 1).bold(false)
                    } else if (l.length + r.length + 1 > cols && r.isNotBlank()) bold(b).wline(l).lr("", r).bold(false)   // long dish name: whole name (wrapped between words), price underneath
                    else if (l.length > cols) bold(b).wline(l).bold(false)
                    else bold(b).lr(l, r).bold(false)
                }
                else -> {
                    val s = o.optInt("s", 1)
                    align(when (o.optString("a")) { "c" -> 1; "r" -> 2; else -> 0 }).bold(b)
                    // 2 = tall; 3-4 = that many times wider and taller (e.g. a takeaway number)
                    if (s == 2) size(1, 2) else if (s > 2) minOf(s, 4).let { size(it, it) }
                    wline(o.optString("t"), "")
                    if (s > 1) size(1, 1)
                    bold(false).align(0)
                }
            }
        }
        // review codes: "reviews" = [{n,u}] (Google, TripAdvisor…); older pages send a single "review" link
        val revArr = j.optJSONArray("reviews")
        val reviews = if (revArr != null) (0 until revArr.length()).mapNotNull { revArr.optJSONObject(it) }
            .filter { it.optString("u").isNotBlank() }.map { it.optString("n") to it.optString("u") }
            else j.optString("review").let { if (it.isNotBlank()) listOf("" to it) else emptyList() }
        if (reviews.isNotEmpty()) {
            rule(); align(1).bold(true).size(1, 2).line("ENJOYED YOUR MEAL?").size(1, 1).bold(false)
            line("Scan to leave us a review")
            reviews.forEachIndexed { i, (name, url) ->
                feed(if (i == 0) 2 else 3)
                qr(url, if (cols >= 48) 7 else 6)
                if (name.isNotBlank()) bold(true).line(name).bold(false)
            }
            feed(1); line("Grazie mille!"); align(0)
        }
        val soc = j.optJSONArray("social")
        if (soc != null) social((0 until soc.length()).mapNotNull { soc.optJSONObject(it) }
            .filter { it.optString("u").isNotBlank() }.map { Triple(it.optString("n"), it.optString("h"), it.optString("u")) })
        feed(4); cut()
    }.bytes()
}

private fun money(v: Double) = "£" + String.format(Locale.UK, "%.2f", v)
