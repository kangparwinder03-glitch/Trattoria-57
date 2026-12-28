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
    fun list(coll: String, filters: List<Pair<String, String>>, unprinted: Boolean = false, since: Long = 0L): List<Pair<String, JSONObject>> {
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

    /** Adds fields to a saved item (used to mark an order as printed). */
    fun merge(coll: String, id: String, patch: JSONObject) {
        val c = conn("/rest/v1/rpc/t57_merge", "POST"); c.doOutput = true
        try {
            c.outputStream.use { it.write(JSONObject().put("c", coll).put("i", id).put("patch", patch).toString().toByteArray()) }
            if (c.responseCode !in 200..299) throw Exception("HTTP ${c.responseCode}")
        } finally { c.disconnect() }
    }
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
        // bar (owner, Dec 2026): a mixer or top-up picked on its drink ("Lemonade top for beer", "Lemonade (mixer)") is not
        // printed as its own line: the drink already says "> with Lemonade (shandy)", and the mixer's price goes onto the drink's line
        val addOn = HashMap<Int, Double>()
        if (bar) {
            val lids = HashMap<String, Int>()
            for (i in order) { val l = items.getJSONObject(i).optString("lid"); if (l.isNotBlank()) lids[l] = i }
            order.removeAll { i ->
                val y = items.getJSONObject(i); val p = lids[y.optString("of")]
                if (y.optString("of").isNotBlank() && p != null && p != i) {
                    addOn[p] = (addOn[p] ?: 0.0) + y.optInt("q", 1) * y.optDouble("p", 0.0); true
                } else false
            }
        }
        var lastC: String? = null
        val rows = sameDishes(order.map { i ->
            val x = items.getJSONObject(i); val q = x.optInt("q", 1)
            // kitchen prints the English name the website saves as "en" (older orders: the Italian "n").
            // Bar drinks keep their menu name, except the few the website gives an "en" (Acqua Frizzante -> Sparkling Water)
            Row(q, q * x.optDouble("p", 0.0) + (addOn[i] ?: 0.0), x.optString("c").ifBlank { "m" }, x.optString("en").ifBlank { x.optString("n") },
                x.optString("g"), if (!bar && x.has("kn")) x.optString("kn") else x.optString("note"))   // kitchen: the note without the deal name
        })
        for (r in rows) {
            if (grouped) {
                val c = r.c
                if (c != lastC) {
                    if (lastC != null) { feed(1); bar(12); feed(1) }
                    align(1).bold(true).reverse(true).size(2, 2)
                        .line(" " + when (c) { "s" -> "STARTERS"; "d" -> "DESSERTS"; else -> "MAINS" } + " ")
                        .size(1, 1).reverse(false).bold(false).align(0)
                    lastC = c
                }
            }
            total += r.amt
            val q = r.q; val dish = r.dish; val guest = r.guest; val note = r.note
            val name = "$q x $dish"; val price = money(r.amt)
            val isAlg = note.isNotBlank() && ALG.containsMatchIn(note)
            if (isAlg) alg = true
            if (!bar) {
                // kitchen: no prices. Dish ("1x Garlic Mushrooms") and options drawn big and heavy, normal letter spacing
                val paper = if (cols >= 48) 576 else 384
                // takeaways (owner, Dec 2026): dishes and options bigger again
                val tk = if (t.optBoolean("pickup")) 1.12f else 1f
                image(TextPic.make("${q}x $dish", paper, (if (big) 64f else 52f) * tk, 40))
                if (guest.isNotBlank()) bold(true).size(1, 2).wline("   for: $guest", "     ").size(1, 1).bold(false)
                if (note.isNotBlank()) image(TextPic.make((if (isAlg) "> !! " else "> ") + note, paper, (if (big) 52f else 42f) * tk, 32))
                feed(1)
            } else if (big) {
                // extra-large: dish name double width + double height (the printer wraps long names), price small underneath
                bold(true).size(2, 2).wline(name).size(1, 1).bold(false)
                val w = if (guest.isNotBlank()) "   for: $guest" else ""
                if (w.length + price.length + 1 > cols) wline(w, "     ").lr("", price) else lr(w, price)
                if (note.isNotBlank()) bold(true).size(1, 2).wline((if (isAlg) " > !! " else " > ") + note, "   ").size(1, 1).bold(false)
                feed(1)
            } else {
                bold(true).size(1, 2)
                if (name.length + price.length + 1 > cols) wline(name).lr("", price) else lr(name, price)
                size(1, 1).bold(false)
                if (guest.isNotBlank()) wline("   for: $guest", "     ")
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
    fun job(j: JSONObject, cols: Int, lg: Logos, big: Boolean = true): ByteArray = EscPos(cols).apply {
        val paper = if (cols >= 48) 576 else 384
        val lines = j.optJSONArray("lines") ?: JSONArray()
        // kitchen reprints, pre-orders and cancelled slips (owner, Dec 2026): "k" lines are drawn like the live kitchen ticket, all bold and extra dark
        if ((0 until lines.length()).any { lines.optJSONObject(it)?.has("k") == true }) heavy()
        val logo = j.optString("logo", "full")
        if (logo == "small") { if (lg.small != null) image(lg.small).feed(1) }
        else if (logo != "none") {
            if (lg.full != null) image(lg.full) else align(1).bold(true).line("T R A T T O R I A").size(2, 2).line("57").size(1, 1).line("ITALIAN KITCHEN & BAR").bold(false)
            align(1).line("55/57 Gisburn Road, Barnoldswick").line("BB18 5HB  ·  01282 816554").align(0).rule('=')
        }
        for (i in 0 until lines.length()) {
            val o = lines.optJSONObject(i) ?: continue
            val b = o.optInt("b") == 1
            val tk = if (o.optInt("z") == 1) 1.12f else 1f
            when {
                o.optString("k") == "dish" -> image(TextPic.make(o.optString("t"), paper, (if (big) 64f else 52f) * tk, 40))
                o.optString("k") == "opt" -> image(TextPic.make(o.optString("t"), paper, (if (big) 52f else 42f) * tk, 32))
                o.optString("k") == "head" -> align(1).bold(true).reverse(true).size(2, 2).line(" " + o.optString("t") + " ").size(1, 1).reverse(false).bold(false).align(0)
                o.optString("k") == "wide" -> align(1).bold(true).size(2, 2).wline(o.optString("t"), "").size(1, 1).bold(false).align(0)
                o.optString("k") == "bar" -> bar(12)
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

/** One line on an order slip. */
class Row(val q: Int, val amt: Double, val c: String, val dish: String, val guest: String, val note: String)

private fun noteKey(t: String): String {
    val l = t.lowercase(Locale.UK).split(",").map { it.trim().replace(Regex("\\s+"), " ") }.filter { it.isNotEmpty() }
    return (if (l.any { it.contains(":") }) l else l.sorted()).joinToString(", ")
}

private fun whoFor(l: List<Pair<String, Int>>): String = if (l.size < 2) l.firstOrNull()?.first ?: "" else
    (l.filter { it.first.isNotEmpty() } + l.filter { it.first.isEmpty() }).joinToString(", ") { (n, q) -> n.ifEmpty { "Table" } + if (q > 1) " x$q" else "" }

/**
 * Owner, 28 Dec 2026: four of the same dish print as one line, "4x GARLIC MUSH.", with everyone's name under it. One with a change
 * ("no mushrooms") has its own line right after the plain ones. Same rules as the website (sameDishes) and the Windows app (format.js).
 */
fun sameDishes(rows: List<Row>): List<Row> {
    val groups = LinkedHashMap<String, MutableList<Row>>()
    for (r in rows) groups.getOrPut(r.c + "|" + r.dish + "|" + noteKey(r.note)) { mutableListOf() }.add(r)
    val out = groups.values.map { g ->
        val who = LinkedHashMap<String, Int>()
        g.forEach { who[it.guest.trim()] = (who[it.guest.trim()] ?: 0) + it.q }
        Row(g.sumOf { it.q }, g.sumOf { it.amt }, g[0].c, g[0].dish, whoFor(who.toList()), g[0].note)
    }
    val at = HashMap<String, Int>()
    out.forEachIndexed { i, r -> at.putIfAbsent(r.c + "|" + r.dish, i) }
    return out.sortedWith(compareBy({ at[it.c + "|" + it.dish] }, { if (it.note.isBlank()) 0 else 1 }))   // a stable sort: otherwise as ordered
}

private fun money(v: Double) = "£" + String.format(Locale.UK, "%.2f", v)
