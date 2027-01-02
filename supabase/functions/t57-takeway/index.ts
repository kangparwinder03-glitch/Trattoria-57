// Trattoria 57 — website and app takeaway orders: collection, and (app) delivery.
//
// The website's "Order takeaway" page talks only to this function. It never touches the database itself.
//   GET  ?a=menu              → the live menu (from the app), today's collection times, what payment is switched on
//                               + offers: the till's Deals & offers, to show on the website and the app (not orderable online)
//   POST {a:"order", ...}     → checks the basket against the menu and prices it here (never trusts the browser's prices)
//                               card: makes a Stripe Checkout page (card, Apple Pay, Google Pay) and returns its link
//                               cash: texts a 6-digit code to the customer's mobile (Twilio Verify)
//   POST {a:"verify",id,code} → cash: right code → the order goes to the till
//   POST {a:"resend",id}      → cash: send the code again
//   GET  ?a=status&id=…       → the thank-you page asks how the order is doing
//   POST {a:"card",name,phone,apple?}→ the customer app's loyalty card: one per phone number / Apple ID, never a second one, staff scan it at the till for loyPct % off
//                               (or the special event % in loyEv while one is on)
//   POST (from Stripe)        → payment confirmed → the order goes to the till
//   POST {a:"pts",code}       → the app card's loyalty points (when ⭐ Loyalty points is on in the App manager): balance,
//                               whether the welcome offer is used, the rewards and the card's history. Points are added at the till.
//   GET  ?a=pass&code=…       → the loyalty card for Apple Wallet (a .pkpass file); /wallet/v1/… is Apple's own service that keeps it up
//                               to date, ?a=walletcsr the signing request for the Wallet certificate (wallet.ts, website/WALLET-SETUP.md)
//   POST {a:"apple",token,name?} → Sign in with Apple (the app): the customer's account (coll "accounts": name, phone,
//                               email, delivery address), a sign-in key for this phone, and their loyalty card if they have one
//   POST {a:"acct",key,p}     → save the signed-in customer's details        POST {a:"logout",key} → forget this phone's key
//   POST {a:"forget",key?,card?,push?} → "Delete my data" in the app: deletes the account, switches the loyalty card off
//                               and wipes its name and phone, and removes this phone's notification sign-up
//   POST {a:"dq",addr}        → delivery quote: is this address in range, how far, what the delivery charge is
//   POST {a:"bkfind",ref} or {a:"bkfind",name,date,ph} → the app finds a booking by its reference (KX4P), or by name, day
//                               and the last 4 digits of the phone: day, time, party, first name and its pre-order
//   POST {a:"pre",ref,lines,note} → the app saves (or with no lines removes) the booking's pre-order, checked and priced
//                               here like a takeaway basket. It lands on the till as the booking's pre-order (see below)
//   POST {a:"bksms",ref}      → the till's "Text the app link": texts the booking reference and the app link (3 at most)
//   POST {a:"hit",p,r,u,me?}  → a page of the website opened: count today's different visitors, where they came from,
//                               pages, phone or computer and rough town (see supabase/web-visits.sql).
//                               No cookies; the internet address is scrambled here and never stored. me:1 = the owner's own
//                               device (opened trattoria57.co.uk/?notme once): not counted
//
// Delivery (the app; switched on and priced in ⭐ Manager → App manager → Delivery, kept in settings/app "del"):
// card only, no takeaway discount, a delivery charge by distance bands, a minimum order and an optional free-delivery
// amount. The distance is the driving distance from Google Maps (secret GOOGLE_MAPS_KEY, Routes API) or, without a
// key, the straight-line distance between the postcodes (postcodes.io, free) × 1.3. The ticket says DELIVERY and the address.
//
// An order reaches the till ONLY after Stripe confirms payment, or after the customer types the right text code.
// It arrives exactly like a takeaway taken on a tablet: same "Takeaway #" number, kitchen ticket, collection time,
// automatic takeaway discount, red PAID on the floor for card orders. Food only (no drinks online): dishes, extra large,
// half & half pizzas, extras and sauces, and deals. Customers are saved under Guests by phone number.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   STRIPE_SECRET_KEY       sk_test_… for testing, sk_live_… when going live       (no key → card payment hidden)
//   STRIPE_PUBLISHABLE_KEY  pk_test_… / pk_live_… (same mode as the secret key): Apple Pay inside the iOS app
//                           (POST {a:"order", wallet:"apple"} → a PaymentIntent the app pays with the Apple Pay sheet)
//   STRIPE_WEBHOOK_SECRET   whsec_… from Stripe → Developers → Webhooks
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SID                        (missing → cash hidden)
//   TURNSTILE_SECRET        optional Cloudflare Turnstile bot check
//   SITE_URL                optional, defaults to the GitHub Pages website
//   RESEND_API_KEY          emails for website bookings and takeaway orders (see mail.ts)  (missing → no emails)
//   IPGEO_KEY               optional: website visitors' rough town (ipgeolocation.io free plan). Missing → no towns
//   GOOGLE_MAPS_KEY         optional: driving distances for delivery (Routes API). Missing → postcode distance × 1.3
//   TWILIO_SMS_FROM or TWILIO_MSG_SID  optional: text each new booking its reference and the app link (with the Twilio
//                           account above). A sender name ("Trattoria57") or a Twilio number. Missing → no texts
//   POST {a:"bk",d}         the database: that day's floor plan changed → send any booking emails due (mail.ts)
//   POST {a:"enq",id}       the database: a large party enquiry was recorded → email the owner and the customer (mail.ts)
//   GET  ?a=dep&id=…&k=…    the "Pay the deposit" button (£10 a person for 10 or more: 12 guests → £120) in a confirmed large party's email → a Stripe Checkout page.
//                           Paid (Stripe webhook, metadata "dep") → saved on the enquiry as "dep", emails to the customer
//                           and the owner, and the till puts it on the party's booking so it comes off the bill
// Deploy with JWT verification OFF (Stripe can't send a Supabase login): supabase functions deploy t57-takeway --no-verify-jwt
import { createClient } from "jsr:@supabase/supabase-js@2";
import { appRequestMail, bookingMail, bookingText, depositAmount, depositMail, enquiryMail, nyeMail, reminderMail, send, webBookings, REDUCED, takeawayMail, type MailDeps } from "./mail.ts";
import { walletCsr, walletPass, walletReady, walletService, walletSync, type CardNow, type WalletDeps } from "./wallet.ts";

// Secrets typed by hand in the Supabase dashboard can end up named "stripe_secret_key" or similar, so match the name loosely,
// and for the two Stripe secrets fall back to any secret whose value has Stripe's own prefix.
const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
const PREFIX: Record<string, RegExp> = { STRIPE_SECRET_KEY: /^(sk|rk)_(test|live)_/, STRIPE_PUBLISHABLE_KEY: /^pk_(test|live)_/, STRIPE_WEBHOOK_SECRET: /^whsec_/, RESEND_API_KEY: /^re_[A-Za-z0-9_]{10,}$/, GOOGLE_MAPS_KEY: /^AIza[0-9A-Za-z_-]{30,}$/ };
const env = (k: string): string => {
  const exact = Deno.env.get(k);
  if (exact) return exact.trim();
  let all: Record<string, string> = {};
  try { all = Deno.env.toObject(); } catch { return ""; }
  const n = norm(k), loose = Object.keys(all).find((x) => norm(x) === n && all[x]);
  if (loose) return all[loose].trim();
  const re = PREFIX[k];
  if (re) { const v = Object.values(all).find((x) => re.test(String(x).trim())); if (v) return v.trim(); }
  return "";
};
// Stripe keys. A test key and a live key can both be stored as secrets, and which one the lookup above found used to depend on
// the order Supabase happened to hand the secrets over in, so some orders went to a Stripe TEST page (owner, 18 Dec: order #77
// was "paid" on a test page, no money was taken, and the till showed PAID). Now the live key is always used when there is one.
const stripeKeys = (k: string) => {
  let all: Record<string, string> = {};
  try { all = Deno.env.toObject(); } catch { /* only the exact name then */ }
  const re = PREFIX[k], list = [...new Set([env(k), ...Object.values(all)].map((v) => String(v || "").trim()).filter((v) => re.test(v)))];
  return list;
};
const keyMode = (k: string) => (/_live_/.test(k) ? "live" : /_test_/.test(k) ? "test" : "");
const stripeKey = (k: string, mode?: string) => {
  const list = stripeKeys(k), want = mode || (list.some((v) => keyMode(v) === "live") ? "live" : "test");
  return list.find((v) => keyMode(v) === want) || "";
};
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const SITE = (env("SITE_URL") || "https://kangparwinder03-glitch.github.io/T57wedsite/").replace(/\/?$/, "/");
const TZ = "Europe/London";

// opening hours, Sunday first (same as the website). null = closed.
const HOURS: ([string, string] | null)[] = [["16:00", "21:30"], ["16:30", "21:00"], null, null, ["16:30", "21:00"], ["16:00", "21:30"], ["16:00", "21:30"]];
// 📅 special open & closed days (⭐ Manager → Website manager, settings/web days): {d, open, from, to, why}.
// open on a normally closed day, or closed on a normally open one. They win over HOURS for that date.
type SpDay = { d: string; open: boolean; from: string; to: string; why: string };
const hhmm = (x: unknown) => (typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : "");
const dowOfYmd = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();
function cleanSpDays(a: unknown, from = ""): SpDay[] {
  const seen = new Set<string>(), out: SpDay[] = [];
  for (const x of Array.isArray(a) ? a : []) {
    if (!x || typeof x !== "object") continue;
    const d = typeof x.d === "string" && /^\d{4}-\d\d-\d\d$/.test(x.d) ? x.d : "";
    if (!d || seen.has(d) || (from && d < from)) continue;
    seen.add(d);
    const open = !!x.open, norm = HOURS[dowOfYmd(d)] || ["16:30", "21:00"];
    let f = hhmm(x.from), t = hhmm(x.to);
    if (!open) f = t = ""; else if (!f || !t || t <= f) { f = norm[0]; t = norm[1]; }
    out.push({ d, open, from: f, to: t, why: s(x.why, 60) });
  }
  return out.sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, 60);
}
// that date's opening hours: a special day first, then the normal week. null = closed
const hoursOn = (d: string, sp: SpDay[]) => { const x = sp.find((y) => y.d === d); return x ? (x.open ? [x.from, x.to] as [string, string] : null) : HOURS[dowOfYmd(d)]; };
// today's special days, read at most once a minute
let spCache = { at: 0, days: [] as SpDay[] };
async function spDays() {
  if (Date.now() - spCache.at > 60000) {
    const w = await getDoc("settings", "web").catch(() => null);
    spCache = { at: Date.now(), days: cleanSpDays(w?.days, ymd(ukParts(Date.now()))) };
  }
  return spCache.days;
}
const STEP = 15;          // collection times every 15 minutes

type Item = { n: string; en?: string; kn?: string; d?: string; cat: string; p: number; tk?: boolean; ch?: string[]; xl?: number; ex?: string[]; only?: number; op?: string[]; ck?: number; al?: number };
type Ad = { p: number; kn?: string; tk?: boolean; l: string; ask?: string; sauce?: boolean };
type Deal = { n: string; p: number; d?: string; when?: string; days: number[]; from: string; to: string; slots: { i: number; l: string; ch: string[] }[]; ad: { n: string; l: string; p: number }[] };
// one line on the kitchen ticket and the bill, exactly as a tablet would save it
type TI = { n: string; q: number; p: number; note: string; kn?: string; tk: boolean; lid?: string; of?: string; da?: number; dn?: string };
type Menu = Awaited<ReturnType<typeof loadMenu>>;
type Doc = Record<string, any>;

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });
const fail = (msg: string, status = 400) => json({ ok: false, msg }, status);
const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const s = (v: unknown, max: number) => (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

// ---------- time (always UK time, whatever the server's clock zone) ----------
function ukParts(ms: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, dow };
}
const ymd = (q: { y: number; m: number; d: number }) => `${q.y}-${pad(q.m)}-${pad(q.d)}`;
const tMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
// epoch ms of today's HH:MM in the UK
function ukToday(t: string, now = Date.now()) {
  const q = ukParts(now), off = Date.UTC(q.y, q.m - 1, q.d, q.h, q.mi) - Math.floor(now / 60000) * 60000;
  const [h, m] = t.split(":").map(Number);
  return Date.UTC(q.y, q.m - 1, q.d, h, m) - off;
}

// ---------- database helpers (one table, t57_docs: coll + id + data) ----------
async function getDoc(coll: string, id: string): Promise<Doc | null> {
  const { data } = await sb.from("t57_docs").select("data").eq("coll", coll).eq("id", id).maybeSingle();
  return (data?.data as Doc) ?? null;
}
// the same, but a database that doesn't answer is an error, never "not there" (used where "not there" would make a second ticket)
async function getDocStrict(coll: string, id: string): Promise<Doc | null> {
  const { data, error } = await sb.from("t57_docs").select("data").eq("coll", coll).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.data as Doc) ?? null;
}
async function putDoc(coll: string, id: string, data: Doc) {
  const { error } = await sb.from("t57_docs").upsert({ coll, id, data, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
async function claim(coll: string, id: string, data: Doc) {
  const { error } = await sb.from("t57_docs").insert({ coll, id, data, updated_at: new Date().toISOString() });
  return !error;
}
async function countSince(filter: [string, string] | null, sinceMs: number) {
  let q = sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "weborders").gt("updated_at", new Date(sinceMs).toISOString());
  if (filter) q = q.filter("data->>" + filter[0], "eq", filter[1]);
  const { count } = await q;
  return count ?? 0;
}

// ---------- settings (⭐ Manager → 🌐 Website orders in the app) ----------
const clampMin = (v: unknown, d: number) => { const n = Math.round(+(v as number)); return Number.isFinite(n) && v !== null && v !== "" ? Math.max(600, Math.min(1425, n)) : d; };
async function loadCfg() {
  const [ta, main] = await Promise.all([getDoc("settings", "takeaway"), getDoc("settings", "main")]);
  const c = ta || {};
  const tk = main && main.tkPct !== undefined && main.tkPct !== null && main.tkPct !== "" ? Math.max(0, Math.min(50, Math.round(+main.tkPct) || 0)) : 15;
  let loy = main && main.loyPct !== undefined && main.loyPct !== null && main.loyPct !== "" ? Math.max(0, Math.min(50, Math.round(+main.loyPct) || 0)) : 5;
  // special event loyalty % (⭐ Manager → Settings): a different card % up to and including its last day, then back to normal
  let loyEv: { name: string; to: string } | null = null;
  const ev = main && main.loyEv;
  if (ev && typeof ev === "object" && /^\d{4}-\d{2}-\d{2}$/.test(ev.to) && ymd(ukParts(Date.now())) <= ev.to) {
    const p = Math.max(0, Math.min(50, Math.round(+ev.pct) || 0));
    if (p) { loy = p; loyEv = { name: s(ev.name, 30), to: ev.to }; }
  }
  // 🔥 extremely busy (switched on in ⭐ Manager → 🌐 Website takeaway orders, for that UK day only): a longer wait for collections,
  // and the takeaway page shows the busy notice. Never set on the till yet = 24 Dec 2026, 1 hour (owner, 24 Dec).
  const busyDay = /^(\d{4}-\d{2}-\d{2})?$/.test(c.busyDay) ? c.busyDay : "2026-12-24";
  const lead = Math.max(15, Math.min(180, +c.lead || 30));
  const busy = busyDay === ymd(ukParts(Date.now())) ? Math.max(lead, 15, Math.min(180, +c.busyWait || 60)) : 0;
  return {
    busy,                                                                  // minutes to allow today, or 0 when it's a normal day
    on: c.on !== false,                                                     // online ordering switched on
    msg: s(c.msg, 160),                                                    // message shown when switched off
    lead: busy || lead,                                                    // earliest collection: this many minutes from now
    // collection times every day (owner, 9 Dec: first collection 4:30pm, last 9pm), in minutes after midnight.
    // Set on the till: ⭐ Manager → 🌐 Website takeaway orders. Never outside that day's opening hours.
    at: clampMin(c.at, 990),                                               // first collection (16:30)
    last: Math.max(clampMin(c.at, 990), clampMin(c.last, 1260)),           // last collection (21:00)
    perSlot: Math.max(1, Math.min(30, +c.perSlot || 4)),                   // orders per 15-minute collection time
    cap: Math.max(20, Math.min(1000, +c.cap || 100)),                      // most a card order can be
    cash: c.cash !== false,                                                // cash on collection allowed (needs the text-code service)
    card: c.card !== false,
    tko: tk,
    loy,                                                                   // app loyalty card % today (⭐ Manager → Settings; 0 = off)
    loyEv,                                                                 // the special event giving that %, or null
    from: /^([01]\d|2[0-3]):[0-5]\d$/.test(c.from) ? c.from : "00:00",    // online orders open at this time of day: set on the till (⭐ Manager → 🌐 Website takeaway orders). Owner, 13 Dec: any time (00:00)
  };
}
async function loadMenu() {
  const [m, stock] = await Promise.all([getDoc("settings", "webmenu"), getDoc("stock", "main")]);
  // one size only: extra large is never offered online, even if an older till still sends an XL price
  const items: Item[] = (Array.isArray(m?.items) ? m!.items : []).map((x: Item) => ({ ...x, xl: undefined }));
  const out = new Set<string>(Array.isArray(stock?.out) ? stock!.out : []);
  const by = new Map(items.map((x) => [x.n, x]));
  const addons: Record<string, Ad> = m?.addons && typeof m.addons === "object" ? m.addons : {};
  const halves: Record<string, string[]> = m?.halves && typeof m.halves === "object" ? m.halves : {};
  // no deals online: the restaurant's offers (e.g. Monday Special) are for the restaurant only
  const deals: Deal[] = [];
  // …but the website and the app SHOW them, so a deal switched on in ⭐ Manager → Deals & offers appears there by itself
  const offers = (Array.isArray(m?.deals) ? m!.deals as Deal[] : []).filter((D) => D && typeof D.n === "string" && D.n.trim()).slice(0, 12)
    .map((D) => ({ n: s(D.n, 60), p: Math.max(0, Math.round(+D.p * 100) / 100 || 0), d: s(D.d, 160), when: s(D.when, 80) }));
  const lim = null as Set<string> | null;   // set by order() and preSave() when the food is for a day with the limited menu
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 30) as string[] : []);
  return { items, by, out, lim, addons, halves, deals, offers, cats: Array.isArray(m?.cats) ? (m!.cats as string[]) : [], done: strs(m?.done), alg: strs(m?.alg) };
}
// ---------- the limited menu, 8 to 11 January 2027 (the owner's January menu poster; the same dates as REDUCED in mail.ts) ----------
// All starters, pizzas, sides and children's meals, and these pastas (also as a starter). Takeaway orders on those days and
// pre-orders for bookings on those days can only have these dishes. Nothing changes on any other day.
const LIM_CATS = ["Starters", "Garlic Pizzas", "Pizza", "Sides", "Children"];
const LIM_PASTA = ["Lasagna", "Spaghetti Bolognese", "Spaghetti Carbonara", "Cannelloni", "Cannelloni Contadina", "Tortellini House Special", "Tortellini alla Panna", "Penne Napoli"];
const limOn = (d: string) => d >= REDUCED.from && d <= REDUCED.to;
const limNames = (items: Item[]) => {
  const pastas = new Set(items.filter((x) => x.cat === "Pasta").map((x) => x.n));
  return items.filter((x) => {
    const base = x.n.replace(/ \(Starter\)$/i, "");
    return pastas.has(base) ? LIM_PASTA.includes(base) : LIM_CATS.includes(x.cat);
  }).map((x) => x.n);
};
// a deal is on at this collection time (days and hours set in ⭐ Manager → Deals & offers)
const dealOn = (D: Deal, dow: number, min: number) => (!D.days?.length || D.days.includes(dow)) && (!D.from || !D.to || (min >= tMin(D.from) && min <= tMin(D.to)));
const halfShort = (n: string) => String(n).replace(/^Pizza all'/i, "").replace(/^(?:Pizza |PZ\. ?)/i, "").replace(/ Pizza$/i, "");
const halfName = (a: string, b: string) => "½ " + halfShort(a) + " / ½ " + halfShort(b);
const newLid = () => "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// does the dish's note already say this extra? "+ extra meat: chicken" for "Extra Meat (pizza)", "+ pepe sauce" for "Sauce: Pepe"
const saysExtra = (top: TI, l: TI) => {
  const d = l.note.startsWith(`for ${top.n}: `) ? l.note.slice(top.n.length + 6) : "";
  if (!d && l.note !== `for ${top.n}`) return false;
  const sauce = /^Sauce:\s*/i.test(l.n);
  const lab = (sauce ? l.n.replace(/^Sauce:\s*/i, "") + " sauce" : l.n.replace(/\s*\((pizza|pasta)\)$/i, "").replace(/^Extra Vegetables$/i, "Extra veg").replace(/^Gluten free pizza base$/i, "Gluten free base")) + (d ? ": " + d : "");
  return `, ${top.note}, `.toLowerCase().includes(`, + ${lab}, `.toLowerCase());
};
class Bad extends Error {}

// the basket from the website → ticket lines, checked against the live menu and priced here (the browser's prices are never used)
function expand(raw: Doc, m: Menu, dow: number, patMin: number): { items: TI[]; label: string } {
  const q = Math.floor(+raw?.q);
  if (!(q >= 1 && q <= 20)) throw new Bad("Please check the quantities.");
  const note = s(raw.note, 80);
  const gone = () => new Bad("Something in your basket is no longer on the menu. Please refresh the page.");
  // the till's free quick options for a dish (No onion, Well done, Nut allergy…): only its own words are accepted
  const chips = (...its: (Item | undefined)[]) => {
    const ok = new Set<string>();
    its.forEach((it) => { if (!it) return; (it.op || []).forEach((t) => ok.add(t)); if (it.ck) m.done.forEach((t) => ok.add(t)); if (it.al) m.alg.forEach((t) => ok.add(t)); });
    const pc = Array.isArray(raw.pc) ? raw.pc.map((x: unknown) => s(x, 40)) : [];
    return [...new Set(pc)].filter((t) => ok.has(t)).slice(0, 12) as string[];
  };
  const soldOut = (n: string) => { if (m.out.has(n)) throw new Bad(`Sorry, ${m.by.get(n)?.en || n} has just sold out. Please take it out of your basket.`); };
  // a dish that isn't on the limited menu that day
  const onLim = (n: string) => { if (m.lim && !m.lim.has(n)) throw new Bad(`Sorry, ${n} isn't on our menu from 8 to 11 January. Please take it out of your basket.`); };
  // priced extras / sauces on a dish: their own bill lines, linked to the dish, and written on the dish's kitchen note
  const extras = (allowed: string[], parent: string) => {
    const ex: [string, string][] = [];
    const want = raw.ex && typeof raw.ex === "object" ? raw.ex : {};
    for (const k of Object.keys(want).slice(0, 12)) { if (!allowed.includes(k) || !m.addons[k]) throw gone(); soldOut(k); ex.push([k, s(want[k], 40)]); }
    const txt = ex.map(([k, d]) => "+ " + m.addons[k].l.toLowerCase() + (m.addons[k].sauce ? " sauce" : "") + (d ? ": " + d : ""));
    const lines = (lid: string): TI[] => ex.map(([k, d]) => ({ n: k, q, p: m.addons[k].p, note: ("for " + parent + (d ? ": " + d : "")).slice(0, 120), kn: m.addons[k].kn, tk: !!m.addons[k].tk, of: lid }));
    return { ex, txt, lines };
  };
  if (raw.deal) {
    const D = m.deals.find((x) => x.n === s(raw.deal, 60));
    if (!D) throw gone();
    if (!dealOn(D, dow, patMin)) throw new Bad(`${D.n} is only for ${D.when || "certain times"}. Please pick another collection time or take it out.`);
    const picks = Array.isArray(raw.picks) ? raw.picks : [];
    const lid = newLid(), out: TI[] = [{ n: D.n, q, p: D.p, note: ["price only, dishes listed separately", note].filter(Boolean).join(", ").slice(0, 120), kn: D.n, tk: false, lid }];
    const names: string[] = [];
    D.slots.forEach((sl, i) => {
      const pk = picks[i] || {}, n = s(pk.n, 80);
      if (!sl.ch.includes(n)) throw new Bad(`${D.n}: please choose your ${sl.l.toLowerCase()}.`);
      soldOut(n);
      const it = m.by.get(n);
      let c = "";
      if (it?.ch?.length) { c = s(pk.ch, 60); if (!it.ch.includes(c)) throw new Bad(`${D.n}: please choose an option for ${it.en || n}.`); }
      out.push({ n, q, p: 0, note: [D.n, c].filter(Boolean).join(", ").slice(0, 120), kn: it?.kn || n, tk: !!it?.tk, of: lid, dn: D.n });
      names.push(it?.en || n);
    });
    for (const an of (Array.isArray(raw.ad) ? raw.ad : []).slice(0, 6)) {
      const a = D.ad.find((x) => x.n === an);
      if (!a) throw gone();
      out.push({ n: a.n, q, p: a.p, note: "", kn: a.n, tk: false, of: lid, da: 1 });
    }
    return { items: out, label: `${D.n} (${names.join(", ")})` };
  }
  if (Array.isArray(raw.half)) {
    const cat = s(raw.cat, 30), list = m.halves[cat] || [];
    const [a, b] = raw.half.map((x: unknown) => s(x, 80));
    if (!list.includes(a) || !list.includes(b) || a === b) throw gone();
    onLim(a); onLim(b); soldOut(a); soldOut(b);
    const A = m.by.get(a)!, B = m.by.get(b)!;
    const name = halfName(a, b), kn = halfName(A.kn || a, B.kn || b);
    const allowed = A.cat === "Pizza" ? A.ex || [] : B.cat === "Pizza" ? B.ex || [] : [];
    const e = extras(allowed, name), lid = e.ex.length ? newLid() : "";
    const top: TI = { n: name, q, p: Math.max(A.p, B.p), note: [...e.txt, ...chips({ ...A, ck: 0 }, { ...B, ck: 0 }), note].filter(Boolean).join(", ").slice(0, 120), kn, tk: true };
    if (lid) top.lid = lid;
    return { items: [top, ...e.lines(lid)], label: `Half & half: ${A.en || a} / ${B.en || b}` };
  }
  const it = m.by.get(s(raw.n, 80));
  if (!it || it.only) throw gone();
  onLim(it.n); soldOut(it.n);
  let c = "";
  if (it.ch?.length) { c = s(raw.ch, 60); if (!it.ch.includes(c)) throw new Bad(`Please choose an option for ${it.en || it.n}.`); }
  const xl = !!raw.xl && !!it.xl;   // one size only: an old app or website basket asking for XL gets the normal dish
  const name = xl ? it.n + " (XL)" : it.n;
  const e = extras(it.ex || [], name), lid = e.ex.length ? newLid() : "";
  const top: TI = { n: name, q, p: xl ? it.xl! : it.p, note: [...e.txt, c, ...chips(it), note].filter(Boolean).join(", ").slice(0, 120), kn: xl ? (it.kn || it.n) + " (XL)" : it.kn, tk: !!it.tk };
  if (lid) top.lid = lid;
  return { items: [top, ...e.lines(lid)], label: (it.en || it.n) + (xl ? " (extra large)" : "") };
}

// ---------- today's collection times ----------
const t12 = (t: string) => { if (t === "12:00") return "12 noon"; let [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return h + (m ? ":" + pad(m) : "") + ap; };
const sl0 = (cfg: { at: number }, sp: SpDay[], now = Date.now()) => { const h = hoursOn(ymd(ukParts(now)), sp); const t = h ? Math.max(tMin(h[0]), cfg.at) : cfg.at; return pad(Math.floor(t / 60)) + ":" + pad(t % 60); };
type SlotCfg = { at: number; last: number; lead: number; perSlot: number; from: string };
// collection and delivery have their own times: delivery has its own lead time and its own number of orders per time
// One-off live test (owner, 12 Dec 2026 late evening): collection open now until this time, whatever the opening hours.
// Harmless once it has passed; safe to delete afterwards.
const TEST_UNTIL = Date.parse("2026-12-13T01:15:00Z");

async function slotsFor(cfg: SlotCfg, now = Date.now(), kind: "collect" | "delivery" = "collect") {
  const q = ukParts(now);
  if (kind === "collect" && now < TEST_UNTIL) {
    const s0 = Math.ceil((q.h * 60 + q.mi + 15) / STEP) * STEP, ts: { t: string; full: boolean }[] = [];
    for (let t = s0; t < s0 + 60 && t < 24 * 60; t += STEP) ts.push({ t: pad(Math.floor(t / 60)) + ":" + pad(t % 60), full: false });
    if (ts.length) return { slots: ts, why: "" };
  }
  const h = hoursOn(ymd(q), await spDays());
  if (!h) return { slots: [] as { t: string; full: boolean }[], why: "closed" };
  const open = Math.max(tMin(h[0]), cfg.at), close = Math.min(tMin(h[1]), cfg.last);
  const nowMin = q.h * 60 + q.mi + cfg.lead;
  let t = Math.max(open, Math.ceil(nowMin / STEP) * STEP);
  const times: string[] = [];
  for (; t <= close; t += STEP) times.push(pad(Math.floor(t / 60)) + ":" + pad(t % 60));
  if (!times.length) return { slots: [], why: nowMin > close ? "late" : "closed" };
  if (q.h * 60 + q.mi < tMin(cfg.from)) return { slots: [], why: "early" };
  // how many orders already want each time
  const { data } = await sb.from("t57_docs").select("data").eq("coll", "weborders").filter("data->>date", "eq", ymd(ukParts(now))).filter("data->>status", "eq", "placed");
  const used: Record<string, number> = {};
  (data || []).forEach((r: any) => { const p = r.data?.pat; if (p && (r.data?.kind === "delivery") === (kind === "delivery")) used[p] = (used[p] || 0) + 1; });
  return { slots: times.map((x) => ({ t: x, full: (used[x] || 0) >= cfg.perSlot })), why: "" };
}

// ---------- pricing: the same sums as the app's bill (takeaway % off food only, per line, rounded the same way) ----------
function price(items: TI[], tko: number) {
  const merged: Record<string, { p: number; q: number; tk: boolean }> = {};
  let sub = 0;
  for (const l of items) {
    sub += l.p * l.q;
    const k = l.n + "|" + l.p;
    (merged[k] ||= { p: l.p, q: 0, tk: l.tk }).q += l.q;
  }
  let disc = 0;
  if (tko) for (const x of Object.values(merged)) if (x.tk) disc += Math.round(x.q * x.p * tko + 1e-6) / 100;
  disc = r2(disc);
  return { sub: r2(sub), disc, total: Math.max(0, r2(sub - disc)) };
}

// UK mobile → +447…  (cash orders need a mobile for the text code)
function ukMobile(ph: string) {
  let d = ph.replace(/[^\d+]/g, "");
  if (d.startsWith("+44")) d = "0" + d.slice(3); else if (d.startsWith("0044")) d = "0" + d.slice(4); else if (d.startsWith("44") && d.length === 12) d = "0" + d.slice(2);
  d = d.replace(/\D/g, "");
  return /^07\d{9}$/.test(d) ? "+44" + d.slice(1) : "";
}
// Any UK phone number (mobile or landline, +44 or 0…), tidied to "07700 900123" / "01282 816554"; "" if it isn't one.
// Every online order must have one, so staff can call the customer back. The website checks it the same way.
function ukPhone(ph: string) {
  let d = ph.replace(/[^\d+]/g, "");
  if (d.startsWith("+44")) d = "0" + d.slice(3); else if (d.startsWith("0044")) d = "0" + d.slice(4); else if (/^44\d{9,10}$/.test(d)) d = "0" + d.slice(2);
  d = d.replace(/\D/g, "").replace(/^00/, "0");
  if (!/^(07\d{9}|0[123]\d{8,9})$/.test(d)) return "";
  return /^0[23]/.test(d) && d.length === 11 ? `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}` : `${d.slice(0, 5)} ${d.slice(5)}`;
}
const normPh = (p: string) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 7 ? d.slice(-10) : ""; };   // same key as the app's guest profiles

// ---------- delivery (settings/app "del", edited in ⭐ Manager → App manager → Delivery) ----------
const HOME = "55 Gisburn Road, Barnoldswick BB18 5HB, UK", HOME_PC = "BB18 5HB";
type Band = { mi: number; fee: number };
function delCfg(app: Doc | null) {
  const d = (app && typeof app.del === "object" && app.del) || {};
  const num = (v: unknown, lo: number, hi: number, def: number) => { const n = +(v as number); return v === "" || v === undefined || v === null || !isFinite(n) ? def : Math.max(lo, Math.min(hi, n)); };
  let bands: Band[] = (Array.isArray(d.bands) ? d.bands : []).slice(0, 6).map((b: Doc) => ({ mi: Math.round(num(b?.mi, 0, 30, 0) * 10) / 10, fee: r2(num(b?.fee, 0, 50, 0)) })).filter((b: Band) => b.mi > 0);
  if (!bands.length) bands = [{ mi: 2, fee: 2 }, { mi: 4, fee: 3 }, { mi: 6, fee: 4 }];
  bands.sort((a, b) => a.mi - b.mi);
  return {
    on: d.on === true,                                   // off until switched on in the App manager
    bands, radius: bands[bands.length - 1].mi,           // furthest we deliver = the last band
    min: r2(num(d.min, 0, 200, 15)),                     // minimum food order for delivery
    free: r2(num(d.free, 0, 500, 0)),                    // free delivery when food comes to this much (0 = never)
    lead: Math.round(num(d.lead, 20, 180, 45)),          // earliest delivery: this many minutes from now
    perSlot: Math.round(num(d.perSlot, 1, 30, 3)),       // deliveries per 15-minute time
  };
}
type DelCfg = ReturnType<typeof delCfg>;
const feeFor = (dc: DelCfg, miles: number, sub: number) => {
  const b = dc.bands.find((x) => miles <= x.mi);
  if (!b) return null;
  return dc.free && sub >= dc.free ? 0 : b.fee;
};
const ukPc = (v: unknown) => { const c = s(v, 10).toUpperCase().replace(/[^A-Z0-9]/g, ""); return /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(c) ? c.slice(0, -3) + " " + c.slice(-3) : ""; };
function cleanAddr(a: Doc) {
  a = a && typeof a === "object" ? a : {};
  return { l1: s(a.l1, 60), l2: s(a.l2, 60), town: s(a.town, 40), pc: ukPc(a.pc), info: s(a.info, 120) };
}
type Addr = ReturnType<typeof cleanAddr>;
const addrLine = (a: Addr) => [a.l1, a.l2, a.town, a.pc].filter(Boolean).join(", ");
const geoCache = new Map<string, { at: number; v: { lat: number; lon: number } | null }>();
async function pcGeo(pc: string) {
  const hit = geoCache.get(pc);
  if (hit && Date.now() - hit.at < 864e5) return hit.v;
  const r = await fetch("https://api.postcodes.io/postcodes/" + encodeURIComponent(pc.replace(/\s/g, "")));
  if (r.status !== 200 && r.status !== 404) throw new Error("postcodes.io " + r.status);
  const j = await r.json().catch(() => ({}));
  const v = j?.result && isFinite(j.result.latitude) ? { lat: +j.result.latitude, lon: +j.result.longitude } : null;
  geoCache.set(pc, { at: Date.now(), v });
  return v;
}
const crow = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 3958.8, rad = Math.PI / 180, dLa = (b.lat - a.lat) * rad, dLo = (b.lon - a.lon) * rad;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const distCache = new Map<string, { at: number; mi: number; via: string }>();
// miles from the restaurant to this address: Google driving distance when there's a key, else postcode distance × 1.3
async function milesTo(a: Addr): Promise<{ mi: number; via: string } | string> {
  if (!a.pc) return "Please enter a full UK postcode, like BB18 5HB.";
  if (a.l1.length < 3) return "Please add your house number and street.";
  const key = addrLine(a).toLowerCase();
  const hit = distCache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit;
  const [home, there] = await Promise.all([pcGeo(HOME_PC), pcGeo(a.pc)]);
  if (!there) return "We couldn't find that postcode. Please check it.";
  let out: { mi: number; via: string } | null = null;
  const gk = env("GOOGLE_MAPS_KEY");
  if (gk) {
    try {
      const r = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": gk, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
        body: JSON.stringify({ origin: { address: HOME }, destination: { address: addrLine(a) + ", UK" }, travelMode: "DRIVE", regionCode: "GB", units: "IMPERIAL" }),
      });
      const j = await r.json().catch(() => ({}));
      const m = +j?.routes?.[0]?.distanceMeters;
      if (r.ok && m > 0) out = { mi: Math.round((m / 1609.344) * 10) / 10, via: "google" };
      else console.error("routes", r.status, JSON.stringify(j).slice(0, 300));
    } catch (e) { console.error("routes", e); }
  }
  // a road distance far off the postcode's distance means Google matched the wrong place: use the postcode then
  if (out && home) { const c = crow(home, there); if (out.mi < c * 0.8 || out.mi > c * 3 + 3) out = null; }
  if (!out && home) out = { mi: Math.round(crow(home, there) * 1.3 * 10) / 10, via: "postcode" };
  if (!out) return "We couldn't work out the distance right now. Please try again, or call us.";
  distCache.set(key, { at: Date.now(), ...out });
  return out;
}

// ---------- outside services ----------
const form = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();
async function stripe(path: string, body?: Record<string, string | number>, mode?: string) {
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + stripeKey("STRIPE_SECRET_KEY", mode), ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? form(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || "Stripe error " + r.status);
  return j;
}
// the app's Apple Pay sheet needs the publishable key, in the same mode (test or live) as the secret key
const applePk = () => {
  const sk = stripeKey("STRIPE_SECRET_KEY"), pk = sk ? stripeKey("STRIPE_PUBLISHABLE_KEY", keyMode(sk)) : "";
  return sk && pk ? pk : "";
};
const twilioOn = () => !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && env("TWILIO_VERIFY_SID"));
async function twilio(path: string, body: Record<string, string>) {
  const r = await fetch(`https://verify.twilio.com/v2/Services/${env("TWILIO_VERIFY_SID")}/${path}`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(env("TWILIO_ACCOUNT_SID") + ":" + env("TWILIO_AUTH_TOKEN")), "Content-Type": "application/x-www-form-urlencoded" },
    body: form(body),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, j };
}
async function botOk(token: string, ip: string) {
  const secret = env("TURNSTILE_SECRET");
  if (!secret) return true;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form({ secret, response: token || "", remoteip: ip }) });
  const j = await r.json().catch(() => ({}));
  return !!j.success;
}
async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameStr(a: string, b: string) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

// ---------- put a confirmed order on the till ----------
// An order is "placing" while its kitchen ticket is being made. If that was cut short (the service stopped, or the database
// didn't answer), the order would stay "placing" for ever and never reach the kitchen, even though it was paid. So a "placing"
// older than PLACE_STALE is picked up again by the next caller (the customer's page, Stripe's message, or the regular check in
// rescue()), with the payment it was started with. The kitchen ticket's id comes from the order, so it can never be made twice.
const PLACE_STALE = 90e3;
const ticketIdFor = (id: string) => "tw" + id.replace(/[^A-Za-z0-9]/g, "").slice(0, 24) + "wk";
async function place(id: string, how: Doc) {
  const o = await getDocStrict("weborders", id);
  if (!o) return null;
  if (o.status === "placed") return o;
  const stuck = o.status === "placing";
  if (stuck && (Date.now() - (+o.placingAt || 0) < PLACE_STALE || Date.now() - (+o.at || 0) > 12 * 3600e3)) return o;
  if (!stuck && o.status !== "pay" && o.status !== "code") return o;
  // an order stuck from before 20 Dec has no saved payment and no fixed ticket id: don't guess, the owner gets an email instead
  if (stuck && !o.pending) return o;
  if (stuck) how = o.pending;     // finish it with the payment it was started with
  // only one caller wins (Stripe can send the same event twice; the thank-you page may ask at the same moment)
  let q = sb.from("t57_docs").update({ data: { ...o, status: "placing", placingAt: Date.now(), placingSince: +o.placingSince || Date.now(), pending: how, placeTries: (+o.placeTries || 0) + 1 }, updated_at: new Date().toISOString() })
    .eq("coll", "weborders").eq("id", id).filter("data->>status", "eq", o.status);
  if (stuck) q = o.placingAt ? q.filter("data->>placingAt", "eq", String(o.placingAt)) : q.is("data->>placingAt", null);
  const { data: won } = await q.select("id");
  if (!won || !won.length) return await getDoc("weborders", id);

  const now = Date.now(), date = o.date || ymd(ukParts(now));
  // PAID only for a real (live) Stripe payment of the whole amount. A Stripe TEST payment (no money moves, even with a real card
  // in Apple Pay or Google Pay) or a short amount still reaches the kitchen, but as NOT PAID, with a warning, so staff take the money.
  if (how.pay === "card" && !(how.live === true && Math.round(+how.paidAmt || 0) >= Math.round(o.total * 100) - 1)) {
    how = { ...how, pay: "cash", cardProblem: how.live === true ? "short" : "test" };
  }
  // a ticket from an earlier try that was cut short after the ticket was saved: use it, don't make a second one
  const { data: rows, error: rowsErr } = await sb.from("t57_docs").select("data").eq("coll", "tickets").filter("data->>date", "eq", date);
  if (rowsErr) throw new Error(rowsErr.message);
  const today = (rows || []).map((r: any) => r.data || {});
  const tid = ticketIdFor(id), had = (await getDocStrict("tickets", tid)) || today.find((t: Doc) => t.webId === id) || null;
  if (had) {
    const done = { ...o, ...how, status: "placed", pno: had.pno, no: had.no, date, tickets: [had.id || tid], placedAt: +had.createdAt || now, pending: undefined };
    await putDoc("weborders", id, done);
    return done;
  }
  // takeaway number: a free one between 10 and 99, handed out once (same claims as the tablets use)
  const usedP = new Set(today.filter((t: Doc) => t.pickup).map((t: Doc) => +t.pno));
  const pool: number[] = [];
  for (let i = 10; i <= 99; i++) if (!usedP.has(i)) pool.push(i);
  if (!pool.length) for (let i = 100; i <= 999; i++) if (!usedP.has(i)) pool.push(i);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  let pno = 0;
  for (const n of pool.slice(0, 60)) if (await claim("claims", `pno-${date}-${n}`, { kind: "pno", n, date, at: now, by: "Website" })) { pno = n; break; }
  if (!pno) pno = pool[0] || 999;
  // order number: the next one after today's highest
  const no0 = today.reduce((m: number, t: Doc) => Math.max(m, +t.no || 0), 0) + 1;
  let no = no0;
  for (let i = 0; i < 40; i++) if (await claim("claims", `no-${date}-${no0 + i}`, { kind: "no", n: no0 + i, date, at: now, by: "Website" })) { no = no0 + i; break; }

  const paid = how.pay === "card", dlv = o.kind === "delivery";
  const warn = how.cardProblem === "test" ? `⚠️ STRIPE TEST PAYMENT · NO MONEY TAKEN · TAKE £${o.total.toFixed(2)}`
    : how.cardProblem === "short" ? `⚠️ CARD PAYMENT DIDN'T COVER THE ORDER · TAKE £${o.total.toFixed(2)}` : "";
  const head = warn && !dlv ? `🌐 WEBSITE · ${warn}` : dlv ? `🛵 DELIVERY · ${warn || "PAID BY CARD"} · ${o.addrLine || ""}${o.addr?.info ? " (" + o.addr.info + ")" : ""} · ${o.miles} mi`
    : paid ? `🌐 WEBSITE · PAID BY CARD` : `🌐 WEBSITE · CASH ON COLLECTION £${o.total.toFixed(2)}`;
  const made: string[] = [];
  const items: TI[] = [...(Array.isArray(o.items) ? o.items : [])];
  if (dlv && o.fee > 0) items.push({ n: "Delivery charge", q: 1, p: o.fee, note: `${o.miles} miles`, tk: false });
  {
    const st = "kitchen";
    // the kitchen gets it the moment it's placed (owner, 14 Dec: "shouldn't it have printed the very minute it was paid for?"),
    // even for a later time: the slip has COLLECTION TIME in big letters, and the kitchen starts it when it suits them.
    // (It used to be held until 20 minutes before collection, 35 for delivery.)
    const t: Doc = {
      id: tid, date, tables: [], station: st, label: (dlv ? "Delivery #" : "Takeaway #") + pno,
      items: items.map((l) => {
        const x: Doc = { n: l.n, q: l.q, p: l.p || 0, note: l.note, c: "" };
        if (l.kn && l.kn !== l.n) x.en = l.kn;
        if (l.lid) x.lid = l.lid;
        if (l.of) x.of = l.of;
        // same as the tablets: "kx" = the kitchen printer skips this line, "kn" = the note without the deal name.
        // Nothing prints twice: an extra or sauce is already on its dish's note, and a deal's dishes are listed one by one
        // (its price line only prints when the customer typed something for the whole deal).
        const nt = l.note || "";
        if (l.dn) x.kn = nt === l.dn ? "" : nt.slice(l.dn.length + 2);
        const only = "price only, dishes listed separately";
        if (nt.startsWith(only)) { x.kn = nt.slice(only.length + 2); if (!x.kn) x.kx = true; }
        const top = l.of ? items.find((y) => y !== l && y.lid === l.of) : undefined;
        if (top && !l.da && !l.dn && nt.startsWith("for ") && top.q === l.q && saysExtra(top, l)) x.kx = true;
        return x;
      }),
      note: [head, o.note].filter(Boolean).join(" · ").slice(0, 200),
      ...(dlv ? { dlv: (o.addrLine || "").slice(0, 160), dmi: o.miles, dfee: o.fee } : {}),
      status: "new", createdAt: now, updatedAt: now, closed: false, no, covers: 0, by: "", byName: "Website",
      pickup: true, walk: false, pno, pname: o.name, pphone: o.phone, pat: o.pat || "", web: true, webId: id,
    };
    if (o.tko && !dlv) t.tko = o.tko;
    if (paid) { t.closed = true; t.paid = "card"; t.paidAt = now; }
    await putDoc("tickets", tid, t);
    made.push(tid);
  }
  const done = { ...o, ...how, status: "placed", pno, no, date, tickets: made, placedAt: now, pending: undefined };
  await putDoc("weborders", id, done);
  await saveGuest(done).catch(() => {});
  await takeawayMail(mailDeps, done, s(how.email || o.email, 80)).catch((e) => console.error("mail", e));
  return done;
}

// customer profile, keyed by phone like the app's Guests: name, takeaway count and spend, favourites, recent orders
async function saveGuest(o: Doc) {
  const k = normPh(o.phone);
  if (!k) return;
  const cur = (await getDoc("guests", k)) || { phone: o.phone, created: Date.now(), visits: 0, spend: 0, items: {} };
  const items: Record<string, number> = { ...(cur.items || {}) };
  (o.items || []).forEach((l: TI) => { if (!l.of || !l.p) items[l.n] = (items[l.n] || 0) + l.q; });   // dishes, not the extras
  const top = Object.entries(items).sort((a, b) => b[1] - a[1]).slice(0, 30);
  const ord = { d: o.date, at: Date.now(), pno: o.pno, t: o.total, pay: o.pay, pat: o.pat || "", list: (o.labels || []).join(", ").slice(0, 200), ...(o.kind === "delivery" ? { dlv: o.addrLine || "" } : {}) };
  await putDoc("guests", k, {
    ...cur, name: cur.name || o.name, phone: cur.phone || o.phone, items: Object.fromEntries(top),
    ta: (cur.ta || 0) + 1, taSpend: r2((cur.taSpend || 0) + o.total), lastTa: o.date, last: o.date > (cur.last || "") ? o.date : cur.last,
    taOrders: [ord, ...(Array.isArray(cur.taOrders) ? cur.taOrders : [])].slice(0, 40), web: true, updated: Date.now(),
    ...(o.kind === "delivery" ? { addr: o.addr } : {}),
  });
}

// ---------- large party deposits (Dec 2026) ----------
// The confirmed email for a party of 7+ links here (£10 a person for 10 or more, settings/main depOnline and depFrom). (a signed link, so nobody can make deposit pages for other bookings).
// Each click makes a fresh Stripe Checkout page, so an old email still works. Paying twice: the second payment is refunded.
const FN_URL = (env("SUPABASE_URL") || "https://uzrkewizkqdnqpovwune.supabase.co").replace(/\/+$/, "") + "/functions/v1/t57-takeway";
const ENQ_ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const depTok = async (id: string) => (await hmacHex(env("SUPABASE_SERVICE_ROLE_KEY") || "t57", "dep|" + id)).slice(0, 24);
const goTo = (url: string) => new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
async function depPay(id: string, k: string) {
  const back = (why: string) => goTo(SITE + "deposit.html?" + why);
  if (!ENQ_ID.test(id) || !k || !sameStr(k, await depTok(id))) return back("bad=1");
  const [q, main] = await Promise.all([getDoc("webbook", id), getDoc("settings", "main")]);
  if (!q || !q.enq) return back("bad=1");
  if (q.dep || (await getDoc("deppaid", id))) return back("paid=1");
  const pp = depositAmount(main, +q.size || 0), amt = pp * (+q.size || 0);
  if (q.status !== "confirmed" || String(q.date || "") < ymd(ukParts(Date.now())) || !amt || !stripeKey("STRIPE_SECRET_KEY")) return back("closed=1");
  const when = `${q.date} ${q.time}`, email = s(q.email, 80);
  let ses: Doc;
  try { ses = await stripe("checkout/sessions", {
    mode: "payment", locale: "en-GB", client_reference_id: "dep-" + id, "metadata[dep]": id,
    success_url: SITE + "deposit.html?paid=1", cancel_url: SITE + "deposit.html?cancelled=1",
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { customer_email: email } : {}),
    "line_items[0][quantity]": 1, "line_items[0][price_data][currency]": "gbp", "line_items[0][price_data][unit_amount]": amt * 100,
    "line_items[0][price_data][product_data][name]": `Deposit: table for ${+q.size || 0} on ${when}`,
    "line_items[0][price_data][product_data][description]": `£${pp} per person. Taken off your bill at the end of your meal at Trattoria 57.`,
    "payment_intent_data[description]": `Trattoria 57 deposit · ${s(q.name, 60)} · ${+q.size || 0} guests · ${when}`, "payment_intent_data[metadata][dep]": id,
  }); } catch (e) { console.error("deposit page", e); return back("error=1"); }
  return goTo(ses.url);
}
// Stripe says a deposit is paid: record it once, put it on the enquiry for the till, send the emails
async function depPaid(id: string, pay: { pi: string; amt: number; live: boolean; email: string }) {
  if (!ENQ_ID.test(id)) return;
  const rec = { a: Math.round(pay.amt) / 100, pi: pay.pi, live: pay.live, email: pay.email, at: Date.now() };
  if (!(await claim("deppaid", id, rec))) {
    // the same payment told twice (Stripe sends two messages) does nothing; a second payment for the same party is refunded
    const had = await getDoc("deppaid", id);
    if (had && pay.pi && had.pi !== pay.pi && (await claim("deprefund", pay.pi, { id, at: Date.now() }))) {
      await stripe("refunds", { payment_intent: pay.pi, reason: "duplicate" }, pay.live ? "live" : "test").catch((e) => console.error("deposit refund", e));
    }
    return;
  }
  const q = await getDoc("webbook", id);
  if (q) await putDoc("webbook", id, { ...q, dep: rec });
  await depositMail(mailDeps, id).catch((e) => console.error("deposit mail", e));
}

// ---------- emails (mail.ts) ----------
const mailDeps: MailDeps = {
  env, getDoc, claim, today: () => ymd(ukParts(Date.now())),
  push: (phone, title, body, data) => pushTo({ ph: normPh(phone) }, title, body, data),
  text: (phone, body) => sendSms(phone, body),
  tillDep: async (date, b) => {
    // a phone booking of 11 or more typed in on the till has no party enquiry, so one is recorded for it (confirmed, already on
    // the floor plan, its own emails marked as sent, "till" so the till doesn't mark the booking as an online one). Then paying
    // works like an online party's: the deposit is saved on it and the till puts it on this booking (matched by day, time, phone).
    if (!stripeKey("STRIPE_SECRET_KEY")) return "";
    const phone = String(b.guests?.[0]?.phone || ""), digits = phone.replace(/\D/g, ""), time = String(b.time || "");
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time) || digits.length < 10) return "";
    const h = (await hmacHex(env("SUPABASE_SERVICE_ROLE_KEY") || "t57", `tilldep|${date}|${time}|${digits}`)).slice(0, 6);
    const id = `${date.replace(/-/g, "")}-${time.replace(":", "")}00-${h}`;
    const cur = await getDoc("webbook", id);
    if (cur?.dep) return "";
    if (!cur) {
      for (const k of ["new", "ok", "pok"]) await claim("mailed", `enq-${id}-${k}`, { kind: "enq-" + k, at: Date.now(), quiet: true });
      await putDoc("webbook", id, { id, enq: true, till: true, status: "confirmed", date, time, size: +b.size || 0, name: String(b.guests?.[0]?.name || "").trim().slice(0, 60),
        phone, digits, email: String(b.email || "").trim(), notes: "Booked on the till", auto: false, table: "", booked: `${date} ${time}`, at: Date.now(), doneAt: Date.now() });
    }
    return `${FN_URL}?a=dep&id=${encodeURIComponent(id)}&k=${await depTok(id)}`;
  },
  depLink: async (id) => stripeKey("STRIPE_SECRET_KEY") ? `${FN_URL}?a=dep&id=${encodeURIComponent(id)}&k=${await depTok(id)}` : "",
  justBooked: async (date, time, digits) => {
    const { count } = await sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "webbook")
      .filter("data->>date", "eq", date).filter("data->>time", "eq", time).filter("data->>digits", "eq", digits)
      .gt("updated_at", new Date(Date.now() - 6 * 3600e3).toISOString());
    return (count ?? 0) > 0;
  },
};

// ---------- a deposit and pre-order reminder, sent by hand (31 Dec 2026) ----------
// POST {a:"remind", k, email, d, amt, send}. Only whoever holds the key (its hash is below) can use it, and it stops working
// after REMIND_UNTIL. Without send:true it only reports what it would send. It emails the address on the booking, never another one.
// A booking staff made on the till has no party enquiry, so no deposit link: one is recorded for it (already on the floor plan,
// its other emails marked as sent), so paying works as usual and the till puts the deposit on the booking.
const REMIND_HASH = "08babde63aec9bd44b14ab2ef2a1894b4a560b99ce04cffe7c561841fd08d110", REMIND_UNTIL = "2026-12-31";
async function remind(b: Doc) {
  const today = ymd(ukParts(Date.now()));
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s(b.k, 100))))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (today > REMIND_UNTIL || !sameStr(hash, REMIND_HASH)) return fail("unknown", 404);
  const date = s(b.d, 10), em = s(b.email, 80).toLowerCase(), same = (v: unknown) => String(v || "").trim().toLowerCase() === em;
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < today || !em) return fail("bad day or email");
  const [plan, main, enq] = await Promise.all([getDoc("plan23", date), getDoc("settings", "main"),
    sb.from("t57_docs").select("id,data").eq("coll", "webbook").filter("data->>date", "eq", date)]);
  if (enq.error) return fail("database: " + enq.error.message);
  const bks = webBookings(plan).filter((x) => x.active && same(x.b.email) && !["cancelled", "noshow", "walkout"].includes(x.b.status)).map((x) => x.b);
  const qs = (enq.data || []).filter((r: Doc) => r.data?.enq && r.data.status === "confirmed" && same(r.data.email));
  if (bks.length > 1 || qs.length > 1 || !(bks.length + qs.length)) return fail(`found ${bks.length} bookings and ${qs.length} enquiries`);
  const bk: Doc | null = bks[0] || null, q: Doc | null = qs[0]?.data || null;
  const size = +(bk || q)!.size || 0, time = String((bk || q)!.time), name = String(bk ? bk.guests?.[0]?.name || q?.name || "" : q!.name || "").trim(), phone = String(bk?.guests?.[0]?.phone || q?.phone || "");
  const pp = depositAmount(main, size), paid = !!(q?.dep || bk?.dep), preDone = !!bk?.pre?.items?.length;
  const info = { name, date, time, size, enquiry: q ? { size: +q.size, time: q.time, booked: q.booked || "" } : null, ref: bk?.ref || "", phone4: phone.replace(/\D/g, "").slice(-4), amt: pp * size, paid, preDone, stripe: !!stripeKey("STRIPE_SECRET_KEY") };
  const why = paid ? "deposit already paid" : preDone ? "pre-order already made" : !pp || pp * size !== +b.amt ? "the deposit isn't the amount asked for"
    : q && (+q.size !== size || q.time !== time) ? "the enquiry and the booking don't match" : !info.stripe ? "card payments aren't set up"
    : !name ? "no name on the booking" : !info.ref ? "no booking reference" : "";
  if (b.send !== true || why) return json({ ok: !why, sent: false, why, ...info });
  const n = Math.max(1, Math.min(3, Math.round(+b.n) || 1));   // a second try only if the first one failed
  if (!(await claim("mailed", `remind-${date}-${em.replace(/[^a-z0-9]/g, "")}-${n}`, { kind: "remind", date, at: Date.now() }))) return fail("already sent");
  let id = qs[0]?.id || "";
  if (!id) {
    id = `${today.replace(/-/g, "")}-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}-${crypto.randomUUID().slice(0, 6)}`;
    for (const k of ["new", "ok", "pok"]) await claim("mailed", `enq-${id}-${k}`, { kind: "enq-" + k, at: Date.now(), quiet: true });
    await putDoc("webbook", id, { id, enq: true, status: "confirmed", date, time, size, name, phone, digits: phone.replace(/\D/g, ""), email: String(bk!.email).trim(),
      notes: "Booked on the till", auto: false, table: "", booked: `${date} ${time}`, at: Date.now(), doneAt: Date.now() });
  }
  const link = await mailDeps.depLink!(id);
  const m = reminderMail({ name, date, time, size, pp, link, ref: String(bk?.ref || ""), phone, tomorrow: date === ymd(ukParts(Date.now() + 864e5)) });
  const sent = await send(mailDeps, { to: String((bk || q)!.email).trim(), reply: s(main?.ownerEmail, 80), ...m });
  return json({ ok: sent, sent, link, ...info });
}

// ---------- the New Year's Eve email, sent by hand once (owner, 31 Dec 2026) ----------
// POST {a:"nye", k, n, send}. Only whoever holds the key can use it, on 31 December 2026 only. Without send:true it only lists who
// would get it. With it, n must be the number of people in that list. Each address gets it once, however often this is called.
const NYE_HASH = "7c8336116ae5c92c9e164fb9d14faac77d94fb0b518b2c4bf38933115c37d184", NYE_DAY = "2026-12-31";
async function nye(b: Doc) {
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s(b.k, 100))))].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (ymd(ukParts(Date.now())) !== NYE_DAY || !sameStr(hash, NYE_HASH)) return fail("unknown", 404);
  const [plan, main] = await Promise.all([getDoc("plan23", NYE_DAY), getDoc("settings", "main")]);
  const seen = new Set<string>(), list: Doc[] = [];
  for (const { b: bk, active } of webBookings(plan)) {
    const to = String(bk.email || "").trim(), em = to.toLowerCase();
    if (!active || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) || seen.has(em) || bk.status !== "confirmed") continue;
    seen.add(em); list.push({ to, name: String(bk.guests?.[0]?.name || "").trim(), date: NYE_DAY, time: String(bk.time), size: +bk.size || 0 });
  }
  if (b.send !== true) return json({ ok: true, sent: 0, key: !!env("RESEND_API_KEY"), list });
  if (list.length !== +b.n) return fail(`the list is now ${list.length}`);
  const out: Doc[] = [];
  for (const x of list) {
    if (!(await claim("mailed", `nye-${NYE_DAY}-${x.to.toLowerCase().replace(/[^a-z0-9]/g, "")}`, { kind: "nye", date: NYE_DAY, at: Date.now() }))) { out.push({ name: x.name, r: "already sent" }); continue; }
    out.push({ name: x.name, r: (await send(mailDeps, { to: x.to, reply: s(main?.ownerEmail, 80), ...nyeMail(x as { name: string; date: string; time: string; size: number }) })) ? "sent" : "failed" });
    await new Promise((r) => setTimeout(r, 600));   // Resend takes 2 a second
  }
  return json({ ok: out.every((o) => o.r !== "failed"), sent: out.filter((o) => o.r === "sent").length, out });
}

// ---------- the handlers ----------
// what the customer app shows, set on the till (⭐ Manager → App manager), checked again here
const APP_SEC = ["banner", "offer", "specials", "card", "book", "story", "reviews", "find"];
const APP_LINK = ["", "/menu", "/book", "/orders", "tel"];
function appCfg(v: Doc | null) {
  v = v || {};
  const b = v.banner || {};
  const order = (Array.isArray(v.order) ? v.order : []).filter((k: unknown) => APP_SEC.includes(k as string));
  APP_SEC.forEach((k) => { if (!order.includes(k)) order.push(k); });
  // the banner's optional dates (UK): it shows only from "from" to "until", both days included
  const today = ymd(ukParts(Date.now())), day = (x: unknown) => (typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x) ? x : "");
  const inDates = (!day(b.from) || day(b.from) <= today) && (!day(b.until) || day(b.until) >= today);
  // the seasonal look: Automatic = Christmas 1 Dec – 3 Jan, Valentine's 7 – 14 Feb; or the one picked on the till
  const md = today.slice(5), festive = ["auto", "on", "valentine", "off"].includes(v.festive) ? v.festive : "auto";
  const theme = festive === "on" ? "christmas" : festive === "valentine" ? "valentine" : festive === "off" ? ""
    : md >= "12-01" || md <= "01-03" ? "christmas" : md >= "02-07" && md <= "02-14" ? "valentine" : "";
  return {
    banner: { on: !!b.on && inDates && !!(s(b.title, 60) || s(b.text, 200)), until: day(b.until), title: s(b.title, 60), text: s(b.text, 200), btn: s(b.btn, 30), link: APP_LINK.includes(b.link) ? b.link : "" },
    offerTitle: s(v.offerTitle, 60), offerText: s(v.offerText, 200),
    festive: festive === "valentine" ? (theme ? "on" : "off") : festive,   // older apps know only auto / on / off
    theme,                                                                  // "christmas", "valentine" or "": what to show today
    // features switched on or off in the App manager: off = the app hides it completely
    feat: { collect: !(v.feat && v.feat.collect === false), delivery: delCfg(v).on, pre: !(v.feat && v.feat.pre === false) },
    order, hide: (Array.isArray(v.hide) ? v.hide : []).filter((k: unknown) => APP_SEC.includes(k as string)),
    story: s(v.story, 1200),
    reviews: (Array.isArray(v.reviews) ? v.reviews : []).slice(0, 8).map((r: Doc) => ({ t: s(r?.t, 300), who: s(r?.who, 40) })).filter((r: Doc) => r.t),
    updatedAt: +v.updatedAt || 0,
  };
}

// the website's own words, set on the till (⭐ Manager → Website manager, settings/web), checked again here.
// Blank = the website keeps its standard wording. The notice only shows between its optional dates (UK).
const WEB_LINK = ["", "book", "menu", "find", "about", "tel"];
function webCfg(v: Doc | null) {
  v = v || {};
  const n = v.notice || {};
  const today = ymd(ukParts(Date.now())), day = (x: unknown) => (typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x) ? x : "");
  const inDates = (!day(n.from) || day(n.from) <= today) && (!day(n.until) || day(n.until) >= today);
  const p = v.pop || {}, l = v.links || {};
  const popIn = (!day(p.from) || day(p.from) <= today) && (!day(p.until) || day(p.until) >= today);
  const url = (x: unknown) => { const t = s(x, 300); return /^https:\/\/[^\s"<>]+$/i.test(t) ? t : ""; };
  return {
    notice: { on: !!n.on && inDates && !!s(n.text, 160), text: s(n.text, 160), link: WEB_LINK.includes(n.link) ? n.link : "" },
    tagline: s(v.tagline, 40), intro: s(v.intro, 300), offerLine: s(v.offerLine, 60), offerFine: s(v.offerFine, 100),
    menuNote: s(v.menuNote, 200), hoursNote: s(v.hoursNote, 200), bookNote: s(v.bookNote, 200),
    aboutTitle: s(v.aboutTitle, 80),
    // About us keeps its line breaks (paragraphs); every other control character is removed
    about: (typeof v.about === "string" ? v.about : "").split(/\r?\n/).map((l: string) => s(l, 2000)).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 2000),
    tiles: [0, 1, 2, 3].map((i) => { const t = (Array.isArray(v.tiles) && v.tiles[i]) || {}; return { t: s(t.t, 30), p: s(t.p, 260) }; }),
    pop: { on: !!p.on && popIn && !!s(p.title, 60), title: s(p.title, 60), text: s(p.text, 300), price: s(p.price, 20), btn: s(p.btn, 30),
      link: WEB_LINK.includes(p.link) ? p.link : "", freq: ["visit", "day", "every"].includes(p.freq) ? p.freq : "visit", v: +p.v > 0 ? +p.v : 0 },
    links: { ig: url(l.ig), fb: url(l.fb), ta: url(l.ta), maps: url(l.maps) },
    days: cleanSpDays(v.days, today),                                      // 📅 special open & closed days, today on
    updatedAt: +v.updatedAt || 0,
  };
}

// the pop-up offer's picture (Website manager), as an image. The website asks for it with ?v=<version>, so it can be cached for good.
async function webPic() {
  const d = await getDoc("settings", "webpic");
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof d?.pic === "string" ? d.pic : "");
  if (!m) return new Response("", { status: 404, headers: cors });
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { ...cors, "content-type": m[1], "cache-control": "public, max-age=31536000, immutable" } });
}

// 🎄 The Christmas menu on the website, its PDF, the pre-order page and the app. Off since 27 Dec 2026 (owner); next year,
// check its dishes and prices on the till, then make this true. Off hides every menu section and offer with "Christmas" or
// "Xmas" in its name. The dishes still go out in "extra", so a pre-order already made with one keeps its name and price.
// The till isn't touched: the section stays in ⭐ Manager → Edit menu.
const SHOW_XMAS_MENU = false;
const hideXmas = (n: string) => !SHOW_XMAS_MENU && /christmas|xmas/i.test(n);

async function menu() {
  const [cfg, m, appDoc, webDoc] = await Promise.all([loadCfg(), loadMenu(), getDoc("settings", "app"), getDoc("settings", "web")]);
  const dc = delCfg(appDoc);
  const [sl, dsl] = await Promise.all([slotsFor(cfg), dc.on ? slotsFor({ ...cfg, lead: dc.lead, perSlot: dc.perSlot }, Date.now(), "delivery") : null]);
  const card = cfg.card && !!stripeKey("STRIPE_SECRET_KEY"), cash = cfg.cash && twilioOn();
  const lim = limNames(m.items), offToday = new Set<string>(limOn(ymd(ukParts(Date.now()))) ? m.items.map((x) => x.n).filter((n) => !lim.includes(n)) : []);   // on the limited days the rest shows as sold out in the app
  const dish = (x: Item) => ({ n: x.n, en: x.en || "", d: x.d || "", p: x.p, ch: x.ch || undefined, tk: !!x.tk, xl: x.xl || undefined, ex: x.ex || undefined, out: m.out.has(x.n) || offToday.has(x.n), only: x.only || undefined, op: x.op?.length ? x.op : undefined, ck: x.ck || undefined, al: x.al || undefined });
  const cats = m.cats.filter((c) => !hideXmas(c)).map((c) => [c, m.items.filter((x) => x.cat === c && !x.only).map(dish)]).filter((c: any) => c[1].length);
  const extra = m.items.filter((x) => x.only || hideXmas(x.cat)).map((x) => dish({ ...x, only: 1 }));   // dishes only offered inside a deal
  const dow = ukParts(Date.now()).dow;
  const deals = m.deals.filter((D) => !D.days?.length || D.days.includes(dow));
  const addons = Object.fromEntries(Object.entries(m.addons).map(([k, v]) => [k, { ...v, out: m.out.has(k) }]));
  let why = "";
  if (!m.items.length) why = "Online ordering opens soon.";
  else if (!cfg.on) why = cfg.msg || "We're not taking online orders right now.";
  else if (!card && !cash) why = "Online ordering opens soon.";
  else if (sl.why === "closed") why = "We're closed today. You can see the menu and order on a day we're open.";
  else if (sl.why === "early") why = `Online orders open at ${t12(cfg.from)} today, for collection from ${t12(sl0(cfg, await spDays()))}. You can look at the menu now.`;
  else if (sl.why === "late") why = "We've stopped taking online orders for today.";
  else if (sl.slots.every((x) => x.full)) why = "All of today's collection times are full.";
  // delivery: its own switch in the App manager (not the website's online-orders switch), card only, its own times
  let dwhy = "";
  if (!dc.on) dwhy = "We're not delivering through the app right now.";
  else if (!m.items.length) dwhy = "Delivery opens soon.";
  else if (!card) dwhy = "Delivery isn't available right now.";
  else if (!dsl || dsl.why === "closed") dwhy = "We're closed today. You can see the menu and order on a day we're open.";
  else if (dsl.why === "early") dwhy = `Delivery orders open at ${t12(cfg.from)} today. You can look at the menu now.`;
  else if (dsl.why === "late") dwhy = "We've stopped taking delivery orders for today.";
  else if (!dsl.slots.some((x) => !x.full)) dwhy = "There are no delivery times left today.";
  const del = { on: dc.on, open: dc.on && !dwhy, why: dwhy, bands: dc.bands, radius: dc.radius, min: dc.min, free: dc.free, lead: dc.lead, slots: dsl?.slots || [] };
  const apay = card ? applePk() : "";
  const wal = await walletReady(walletDeps).catch(() => false);          // show "Add to Apple Wallet" on the loyalty card
  return json({ ok: true, open: !why, why, ...(wal ? { wal } : {}), lim: { ...REDUCED, names: lim }, del, ...(apay ? { apay } : {}), cats, extra, addons, halves: m.halves, deals, offers: m.offers.filter((o) => !hideXmas(o.n)), done: m.done, alg: m.alg, slots: sl.slots, busy: cfg.busy, card, cash, cap: cfg.cap, tko: cfg.tko, loy: cfg.loy, loyEv: cfg.loyEv, pts: ptsCfg(appDoc), app: appCfg(appDoc), web: webCfg(webDoc), bot: env("TURNSTILE_SITE_KEY") || "" });
}

// delivery quote for the app's checkout: { mi, fee } for this address, or a message why not
const quoteHits = new Map<string, number[]>();
async function quote(b: Doc, ip: string) {
  const hits = (quoteHits.get(ip) || []).filter((t) => Date.now() - t < 3600e3);
  if (hits.length >= 40) return fail("Too many address checks. Please try again later, or call us.", 429);
  hits.push(Date.now()); quoteHits.set(ip, hits);
  const dc = delCfg(await getDoc("settings", "app"));
  if (!dc.on) return fail("We're not delivering through the app yet.");
  const a = cleanAddr(b.addr);
  const d = await milesTo(a);
  if (typeof d === "string") return fail(d);
  const sub = Math.max(0, +b.sub || 0);
  const fee = feeFor(dc, d.mi, sub);
  if (fee === null) return json({ ok: true, inRange: false, mi: d.mi, radius: dc.radius, msg: `Sorry, that's about ${d.mi} miles away. We deliver up to ${dc.radius} miles. You can still order for collection.` });
  return json({ ok: true, inRange: true, mi: d.mi, fee, pc: a.pc, min: dc.min, free: dc.free });
}

async function order(b: Doc, ip: string) {
  // bots: a hidden field people never see, and a form filled in faster than a person could
  if (s(b.web, 100)) return json({ ok: true, id: "x" + crypto.randomUUID().slice(0, 8), code: true });
  if (!(+b.ms > 4000)) return fail("Please check your order and try again.");
  if (!(await botOk(s(b.bot, 2048), ip))) return fail("Please tick the box to show you're not a robot.");
  const cfg = await loadCfg();
  if (!cfg.on && b.kind !== "delivery") return fail(cfg.msg || "We're not taking online orders right now.");
  // flood limits: per device, per phone number, and in total
  if ((await countSince(["ip", ip], Date.now() - 3600e3)) >= 10) return fail("Too many orders from this device. Please call us.", 429);
  if ((await countSince(null, Date.now() - 3600e3)) >= 120) return fail("We're very busy right now. Please call us to order.", 429);

  const dlv = b.kind === "delivery";
  const name = s(b.name, 40), phone = ukPhone(s(b.phone, 30)), note = s(b.note, 160), pay = b.pay === "cash" && !dlv ? "cash" : "card", email = s(b.email, 80);
  const digits = phone.replace(/\D/g, "");
  if (name.length < 2) return fail("Please add your name.");
  if (!phone) return fail(s(b.phone, 30) ? "Please check your phone number. It needs to be a UK number, like 07700 900123." : "Please add your phone number, so we can call you if we need to.");
  if ((await countSince(["digits", digits], Date.now() - 864e5)) >= 8) return fail("Too many orders for this phone number today. Please call us.", 429);

  const appDoc = dlv || b.app ? await getDoc("settings", "app") : null, dc = delCfg(appDoc);
  if (dlv && !dc.on) return fail("We're not delivering through the app right now.");
  if (!dlv && b.app && appDoc?.feat?.collect === false) return fail("Collection orders aren't available in the app right now.");
  const addr = cleanAddr(b.addr);
  const dist = dlv ? await milesTo(addr) : null;
  if (typeof dist === "string") return fail(dist);
  const sl = dlv ? await slotsFor({ ...cfg, lead: dc.lead, perSlot: dc.perSlot }, Date.now(), "delivery") : await slotsFor(cfg);
  const pat = s(b.pat, 5);
  const slot = sl.slots.find((x) => x.t === pat);
  if (sl.why === "early") return fail(`Online orders open at ${t12(cfg.from)}. Please come back then.`);
  if (!slot) return fail(dlv ? "Please pick a delivery time." : "Please pick a collection time.");
  if (slot.full) return fail(`${pat} is now full. Please pick another time.`);

  const m = await loadMenu();
  if (limOn(ymd(ukParts(Date.now())))) m.lim = new Set(limNames(m.items));
  if (!Array.isArray(b.lines) || !b.lines.length) return fail("Your basket is empty.");
  if (b.lines.length > 40) return fail("That's a big order. Please call us.");
  const items: TI[] = [], labels: string[] = [];
  try {
    const dow = ukParts(Date.now()).dow, patMin = tMin(pat);
    for (const raw of b.lines) { const e = expand(raw, m, dow, patMin); items.push(...e.items); labels.push(`${e.items[0].q}× ${e.label}`); }
  } catch (e) { if (e instanceof Bad) return fail(e.message); throw e; }
  // delivery: no takeaway discount, plus the delivery charge for the distance
  const sum: { sub: number; disc: number; total: number; fee?: number } = price(items, dlv ? 0 : cfg.tko);
  if (sum.total < 1) return fail("Please add something to your basket.");
  if (dlv && dist) {
    if (sum.sub < dc.min) return fail(`The minimum order for delivery is £${dc.min.toFixed(2)}. Please add a little more, or collect instead.`);
    const fee = feeFor(dc, dist.mi, sum.sub);
    if (fee === null) return fail(`Sorry, that address is about ${dist.mi} miles away. We deliver up to ${dc.radius} miles. You can still order for collection.`);
    sum.fee = fee; sum.total = r2(sum.total + fee);
  }

  if (pay === "card") {
    if (!cfg.card || !stripeKey("STRIPE_SECRET_KEY")) return fail("Card payment isn't available right now.");
    if (sum.total > cfg.cap) return fail(`Online card orders can be up to £${cfg.cap}. For bigger orders, please call us.`);
  } else {
    if (!cfg.cash || !twilioOn()) return fail("Cash on collection isn't available right now.");
  }
  let mobile = "";
  if (pay === "cash") { mobile = ukMobile(phone); if (!mobile) return fail("For cash on collection we text you a code, so please use a UK mobile number (07…)."); }

  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const o: Doc = { status: pay === "card" ? "pay" : "code", pay, name, phone, digits, mobile, note, email, items, labels, pat, date: ymd(ukParts(Date.now())), ...sum, tko: dlv ? 0 : cfg.tko, ip, at: Date.now(), tries: 0, sends: 1 };
  if (pay === "card") o.mode = keyMode(stripeKey("STRIPE_SECRET_KEY"));
  if (dlv && dist) Object.assign(o, { kind: "delivery", addr, addrLine: addrLine(addr), miles: dist.mi, via: dist.via, fee: sum.fee || 0 });
  // Apple Pay in the iOS app: a PaymentIntent, paid in the app's own Apple Pay sheet (no web page)
  if (pay === "card" && b.wallet === "apple" && applePk()) {
    const pi = await stripe("payment_intents", {
      amount: Math.round(sum.total * 100), currency: "gbp", "payment_method_types[]": "card",
      description: dlv ? `Trattoria 57 delivery · ${name} · ${pat} · ${addr.pc}` : `Trattoria 57 takeaway · ${name} · collect ${pat}`,
      "metadata[order]": id, ...(email ? { receipt_email: email } : {}),
    });
    o.piId = pi.id; o.wallet = "apple";
    await putDoc("weborders", id, o);
    return json({ ok: true, id, ci: pi.client_secret, total: sum.total, fee: sum.fee || 0 });
  }
  if (pay === "card") {
    const list = labels.join(", ");
    const feeLine: Record<string, string | number> = dlv && sum.fee ? {
      "line_items[1][quantity]": 1, "line_items[1][price_data][currency]": "gbp", "line_items[1][price_data][unit_amount]": Math.round(sum.fee * 100),
      "line_items[1][price_data][product_data][name]": `Delivery (${dist!.mi} miles)`,
    } : {};
    const food = r2(sum.total - (sum.fee || 0));
    const ses = await stripe("checkout/sessions", {
      mode: "payment", locale: "en-GB", client_reference_id: id, "metadata[order]": id,
      success_url: SITE + "takeaway.html?order=" + id, cancel_url: SITE + "takeaway.html?cancelled=" + id,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      "line_items[0][quantity]": 1, "line_items[0][price_data][currency]": "gbp", "line_items[0][price_data][unit_amount]": Math.round(food * 100),
      "line_items[0][price_data][product_data][name]": dlv ? `Food for delivery at ${pat} to ${addr.pc}` : `Takeaway for collection at ${pat}`,
      "line_items[0][price_data][product_data][description]": (list + (sum.disc ? ` (includes ${cfg.tko}% takeaway discount)` : "")).slice(0, 480),
      ...feeLine,
      "payment_intent_data[description]": dlv ? `Trattoria 57 delivery · ${name} · ${pat} · ${addr.pc}` : `Trattoria 57 takeaway · ${name} · collect ${pat}`, "payment_intent_data[metadata][order]": id,
    });
    o.session = ses.id;
    await putDoc("weborders", id, o);
    return json({ ok: true, id, url: ses.url });
  }
  const v = await twilio("Verifications", { To: mobile, Channel: "sms" });
  if (!v.ok) return fail("We couldn't text that number. Please check it, or pay by card.");
  await putDoc("weborders", id, o);
  return json({ ok: true, id, code: true, to: "•••• " + mobile.slice(-3) });
}

async function verify(b: Doc) {
  const id = s(b.id, 40), code = s(b.code, 10).replace(/\D/g, "");
  const o = await getDoc("weborders", id);
  if (!o) return fail("Wrong code. Please try again.");      // also what the hidden-field bots get
  if (o.status === "placed") return json({ ok: true, order: pub(o) });
  if (o.status !== "code") return fail("This order has expired. Please start again.");
  if (Date.now() - o.at > 20 * 60000) { await putDoc("weborders", id, { ...o, status: "expired" }); return fail("The code has expired. Please start again."); }
  if (o.tries >= 5) return fail("Too many wrong codes. Please start again or call us.");
  const r = await twilio("VerificationCheck", { To: o.mobile, Code: code });
  if (!r.ok || r.j?.status !== "approved") { await putDoc("weborders", id, { ...o, tries: (o.tries || 0) + 1 }); return fail("Wrong code. Please try again."); }
  const done = await place(id, { pay: "cash", verifiedAt: Date.now() });
  return json({ ok: true, order: pub(done) });
}
async function resend(b: Doc) {
  const id = s(b.id, 40), o = await getDoc("weborders", id);
  if (!o || o.status !== "code") return fail("This order has expired. Please start again.");
  if ((o.sends || 1) >= 3) return fail("We've already sent 3 codes. Please call us.");
  const v = await twilio("Verifications", { To: o.mobile, Channel: "sms" });
  if (!v.ok) return fail("We couldn't text that number.");
  await putDoc("weborders", id, { ...o, sends: (o.sends || 1) + 1 });
  return json({ ok: true });
}
// ---------- the app's loyalty card ----------
// One card per phone number, kept in "loyalty" under its code. The till looks the code up when staff scan it.
// Asking again with the same number gives the same card (so a new phone gets it back). The name the till shows stays
// the one first given, so typing someone else's number can't change what staff see when that card is scanned.
const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0/O or 1/I, easy to read out and type
const newCode = () => { const b = crypto.getRandomValues(new Uint8Array(8)); return [...b].map((x) => CODE_ABC[x % 32]).join(""); };
// Sign in with Apple (the iOS app): check the identity token Apple gave the app, and return Apple's fixed id for this person.
// The token is signed by Apple (keys at appleid.apple.com) and made for this app's bundle id, so nobody can fake someone else's.
const APPLE_AUD = "uk.co.trattoria57.app";
let appleKeys: { at: number; keys: Doc[] } | null = null;
const b64u = (x: string) => Uint8Array.from(atob(x.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((x.length + 3) % 4)), (c) => c.charCodeAt(0));
async function appleSub(token: string): Promise<string> {
  const [h, p, sig] = String(token || "").split(".");
  if (!h || !p || !sig || token.length > 4000) return "";
  try {
    const head = JSON.parse(new TextDecoder().decode(b64u(h))), body = JSON.parse(new TextDecoder().decode(b64u(p)));
    if (head.alg !== "RS256" || body.iss !== "https://appleid.apple.com" || body.aud !== APPLE_AUD || !(+body.exp * 1000 > Date.now()) || !body.sub) return "";
    if (!appleKeys || Date.now() - appleKeys.at > 6 * 3600e3 || !appleKeys.keys.some((k) => k.kid === head.kid)) {
      const r = await fetch("https://appleid.apple.com/auth/keys");
      if (r.ok) appleKeys = { at: Date.now(), keys: (await r.json()).keys || [] };
    }
    const jwk = appleKeys?.keys.find((k) => k.kid === head.kid);
    if (!jwk) return "";
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(sig), new TextEncoder().encode(h + "." + p));
    return ok ? String(body.sub).slice(0, 100) : "";
  } catch (_) { return ""; }
}

// The app loyalty card. One card per person, for good: the first card made for a phone number (or an Apple ID) is the
// only one it will ever get. Asking again (new phone, app reinstalled, another name typed) returns that same card with
// the name it was made with, so the barcode never changes and nobody can make themselves a second one.
// Sign in with Apple: the card is also tied to the Apple ID, so signing in on a new phone brings the same card back.
async function loyaltyCard(b: Doc, ip: string) {
  const [cfg, appDoc] = await Promise.all([loadCfg(), getDoc("settings", "app")]);
  if (!cfg.loy && !ptsCfg(appDoc).on) return fail("Loyalty cards aren't available right now.");
  // signed in with Apple: the account's sign-in key stands for the Apple ID
  const acct = !b.apple && b.key ? await acctByKey(b.key) : null;
  const apple = acct?.data.apple ? String(acct.data.apple) : b.apple ? await appleSub(s(b.apple, 4000)) : "";
  if (b.apple && !apple) return fail("Apple sign-in didn't work. Please try again, or use your phone number.");
  const name = s(b.name, 40), phone = s(b.phone, 30), digits = phone.replace(/\D/g, ""), ph = digits.length >= 10 ? normPh(phone) : "";
  const find = async (field: string, v: string) => {
    const { data } = await sb.from("t57_docs").select("id,data").eq("coll", "loyalty").filter("data->>" + field, "eq", v).order("updated_at", { ascending: true }).limit(1);
    return data && data[0] && !data[0].data?.off ? data[0] : null;
  };
  const give = async (had: { id: string; data: Doc }) => {
    const d: Doc = { ...had.data, seen: Date.now() };
    if (apple && !d.apple) d.apple = apple;          // tie an existing phone card to the Apple ID the first time they sign in
    await putDoc("loyalty", had.id, d);
    return json({ ok: true, card: { code: had.id, name: d.name || name, pct: cfg.loy } });
  };
  const byApple = apple ? await find("apple", apple) : null;
  if (byApple) return give(byApple);
  if (!apple && !ph) return fail("Please add your phone number.");
  const byPhone = ph ? await find("ph", ph) : null;
  if (byPhone && !(apple && byPhone.data?.apple && byPhone.data.apple !== apple)) return give(byPhone);
  if (byPhone) return fail("That phone number already has a card on another Apple ID. Please ask us in the restaurant.");
  if (name.length < 2) return fail("Please add your name.");
  // deleted before? the same Apple ID or phone number gets its old code back, not a new card
  for (const [kind, v] of [["apple", apple], ["ph", ph]] as const) {
    const fp = await cardFp(kind, v);
    if (!fp) continue;
    const { data: old } = await sb.from("t57_docs").select("id,data").eq("coll", "loyalty").filter("data->>" + (kind === "apple" ? "fpA" : "fpP"), "eq", fp).limit(1);
    if (old && old[0]) {
      const o = old[0].data as Doc;
      await putDoc("loyalty", old[0].id, { code: old[0].id, name, phone, ph, ip, created: o.created || Date.now(), back: Date.now(), uses: o.uses || 0, ...(apple ? { apple } : {}) });
      return json({ ok: true, card: { code: old[0].id, name, pct: cfg.loy } });
    }
  }
  const { count } = await sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "loyalty").filter("data->>ip", "eq", ip).gt("updated_at", new Date(Date.now() - 3600e3).toISOString());
  if ((count ?? 0) >= 5) return fail("Too many cards from this device. Please try again later.", 429);
  for (let i = 0; i < 6; i++) {
    const code = newCode();
    if (await claim("loyalty", code, { code, name, phone, ph, ip, created: Date.now(), uses: 0, ...(apple ? { apple } : {}) })) return json({ ok: true, card: { code, name, pct: cfg.loy } });
  }
  return fail("Something went wrong. Please try again.", 500);
}

// After "Delete my data" a card keeps only keyed fingerprints of its phone number and Apple ID (not reversible without the
// server key, no name or number). Signing up again with the same number or Apple ID brings back the same code, so deleting
// and re-joining never makes a second card.
const cardFp = async (kind: "ph" | "apple", v: string) => v ? (await hmacHex(env("SUPABASE_SERVICE_ROLE_KEY") || "t57", "card|" + kind + "|" + v)).slice(0, 32) : "";

// ---------- customer accounts (Sign in with Apple) and "Delete my data" ----------
const sha = async (x: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const acctId = async (sub: string) => "a" + (await sha("apple:" + sub)).slice(0, 24);
function cleanProfile(p: Doc) {
  p = p && typeof p === "object" ? p : {};
  const a = p.addr && typeof p.addr === "object" ? cleanAddr(p.addr) : null;
  return { name: s(p.name, 40), phone: s(p.phone, 30), email: s(p.email, 80), ...(a && (a.l1 || a.pc) ? { addr: { ...a, pc: a.pc || s(p.addr.pc, 10) } } : {}) };
}
async function acctByKey(key: unknown) {
  const k = s(key, 80);
  if (k.length < 20) return null;
  const h = await sha(k);
  const { data } = await sb.from("t57_docs").select("id,data").eq("coll", "accounts").filter("data->keys", "cs", JSON.stringify([h])).limit(1);
  return data && data[0] ? { id: data[0].id as string, data: data[0].data as Doc, h } : null;
}
async function appleIn(b: Doc, ip: string) {
  const sub = await appleSub(s(b.token, 4000));
  if (!sub) return fail("Apple sign-in didn't work. Please try again.");
  const id = await acctId(sub);
  const had = await getDoc("accounts", id);
  if (!had) {
    const { count } = await sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "accounts").filter("data->>ip", "eq", ip).gt("updated_at", new Date(Date.now() - 3600e3).toISOString());
    if ((count ?? 0) >= 10) return fail("Too many sign-ins from this device. Please try again later.", 429);
  }
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const acct: Doc = had || { apple: sub, created: Date.now(), ip, name: s(b.name, 40), phone: "", email: "" };
  acct.keys = [...(Array.isArray(acct.keys) ? acct.keys : []), await sha(key)].slice(-5);   // up to 5 phones signed in
  acct.seen = Date.now();
  if (!acct.name && s(b.name, 40)) acct.name = s(b.name, 40);
  await putDoc("accounts", id, acct);
  const { data: cards } = await sb.from("t57_docs").select("id,data").eq("coll", "loyalty").filter("data->>apple", "eq", sub).limit(1);
  const [cfg, appDoc] = await Promise.all([loadCfg(), getDoc("settings", "app")]);
  const c = cards && cards[0] && !cards[0].data?.off && (cfg.loy || ptsCfg(appDoc).on) ? { code: cards[0].id, name: cards[0].data.name || acct.name, pct: cfg.loy } : null;
  return json({ ok: true, key, acct: cleanProfile(acct), card: c });
}
async function acctSave(b: Doc) {
  const a = await acctByKey(b.key);
  if (!a) return fail("You're signed out. Please sign in again.", 401);
  await putDoc("accounts", a.id, { ...a.data, ...cleanProfile(b.p), seen: Date.now() });
  return json({ ok: true });
}
async function logout(b: Doc) {
  const a = await acctByKey(b.key);
  if (a) await putDoc("accounts", a.id, { ...a.data, keys: (a.data.keys || []).filter((x: string) => x !== a.h) });
  return json({ ok: true });
}
// Delete my data: the account, the loyalty card (kept only as a switched-off code with no name or number, and keyed
// fingerprints so the same person re-joining gets the same code back, see cardFp), and this phone's notification sign-up. Orders and bookings stay in the restaurant's records.
async function forget(b: Doc) {
  const a = await acctByKey(b.key);
  const codes = new Set<string>();
  const code = s(b.card, 12).toUpperCase();
  if (/^[A-Z0-9]{8}$/.test(code)) codes.add(code);
  if (a?.data.apple) {
    const { data } = await sb.from("t57_docs").select("id").eq("coll", "loyalty").filter("data->>apple", "eq", a.data.apple).limit(5);
    (data || []).forEach((r: any) => codes.add(r.id));
  }
  for (const c of codes) {
    const d = await getDoc("loyalty", c);
    if (d) await putDoc("loyalty", c, { code: c, off: true, deleted: Date.now(), uses: d.uses || 0, created: d.created || 0,
      ...(d.ph ? { fpP: await cardFp("ph", String(d.ph)) } : d.fpP ? { fpP: d.fpP } : {}),
      ...(d.apple ? { fpA: await cardFp("apple", String(d.apple)) } : d.fpA ? { fpA: d.fpA } : {}) });
  }
  // the points record keeps the scans and points, without the name; Apple Wallet sign-ups for the card go
  for (const c of codes) {
    await sb.from("t57_docs").delete().eq("coll", "walletreg").filter("data->>code", "eq", c);
    for (const coll of ["loylog", "loybill"]) {
      const { data: rows } = await sb.from("t57_docs").select("id,data").eq("coll", coll).filter("data->>code", "eq", c).limit(1000);
      for (const r of rows || []) if (r.data?.name) { const { name: _n, ...rest } = r.data; await putDoc(coll, r.id, rest); }
    }
  }
  if (a) await sb.from("t57_docs").delete().eq("coll", "accounts").eq("id", a.id);
  const token = s(b.push, 120);
  if (TOKEN_RE.test(token)) await sb.from("t57_docs").delete().eq("coll", "push").eq("id", token.replace(/[^A-Za-z0-9_-]/g, "").slice(-60));
  return json({ ok: true, cards: codes.size, account: !!a });
}

// ---------- ⭐ Loyalty points (switched on in ⭐ Manager → App manager; kept in settings/app "pts") ----------
// The till does all the counting: the card's first scan is the welcome offer (the loyalty % in Settings), then every bill
// paid with the card adds points (loypts/<code>), and rewards (a free dish for so many points) are used at the till.
// Every scan, welcome offer, points earned and reward used is recorded in loylog. Here the app only reads them.
function ptsCfg(v: Doc | null) {
  const p = v && typeof v.pts === "object" && v.pts ? v.pts : {};
  const per = Math.max(1, Math.min(100, Math.round(+p.per) || 10));
  const def = [{ pts: 500, t: "Free garlic pizza" }, { pts: 1000, t: "Free dessert (any one)" }];
  const rw = (Array.isArray(p.rw) ? p.rw : def).slice(0, 10).map((r: Doc) => ({ pts: Math.max(0, Math.round(+r?.pts) || 0), t: s(r?.t, 60) || "A free dish" }))
    .filter((r: Doc) => r.pts > 0).sort((a: Doc, b: Doc) => a.pts - b.pts);
  return { on: p.on === true, per, rw };
}
const PTS_WHAT: Record<string, string> = { welcome: "Welcome offer", earn: "Points earned", redeem: "Reward used", adjust: "Points changed by the restaurant" };
async function loyPoints(b: Doc) {
  const code = s(b.code, 12).toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(code)) return fail("That card isn't right.");
  const [card, p, appDoc, cfg] = await Promise.all([getDoc("loyalty", code), getDoc("loypts", code), getDoc("settings", "app"), loadCfg()]);
  if (!card || card.off) return fail("We couldn't find your card.", 404);
  const pc = ptsCfg(appDoc);
  if (!pc.on) return json({ ok: true, on: false });
  const { data: rows } = await sb.from("t57_docs").select("data").eq("coll", "loylog").filter("data->>code", "eq", code).order("updated_at", { ascending: false }).limit(60);
  const hist = (rows || []).map((r: any) => r.data || {}).filter((d: Doc) => PTS_WHAT[d.k])
    .sort((x: Doc, y: Doc) => (+y.at || 0) - (+x.at || 0)).slice(0, 30)
    .map((d: Doc) => ({ at: +d.at || 0, k: d.k, pts: Math.round(+d.pts || 0), what: d.k === "earn" ? `£${(+d.amt || 0).toFixed(2)} spent` : d.k === "redeem" ? s(d.rw, 60) || "Free dish" : d.k === "welcome" ? s(d.what, 60) : "" }));
  const bal = Math.max(0, Math.round(+(p?.bal) || 0));
  return json({ ok: true, on: true, bal, per: pc.per, rw: pc.rw, wel: !!(p?.wel) || +card.uses > 0, welPct: cfg.loy, hist });
}

const pub = (o: Doc | null) => o && { status: o.status, pno: o.pno || 0, pat: o.pat, total: o.total, pay: o.pay, name: o.name, ...(o.stage ? { stage: o.stage } : {}),
  ...(o.kind === "delivery" ? { kind: "delivery", addr: o.addrLine || "", fee: o.fee || 0 } : {}) };

// where a placed order is in the kitchen, read from its tickets on the till:
// scheduled (waits for its time) → sent (kitchen has it) → cooking → ready (staff tapped Ready) → collected
async function stageOf(o: Doc): Promise<string> {
  const ids: string[] = Array.isArray(o.tickets) ? o.tickets.slice(0, 5) : [];
  if (!ids.length) return "";
  const ts = (await Promise.all(ids.map((id) => getDoc("tickets", id)))).filter(Boolean) as Doc[];
  if (!ts.length) return "";
  if (ts.some((t) => t.rejected)) return "rejected";
  if (ts.some((t) => t.collected)) return "collected";
  if (ts.every((t) => t.status === "served")) return "ready";
  if (ts.some((t) => t.wait)) return "scheduled";
  if (ts.some((t) => t.status === "preparing" || t.status === "received")) return "cooking";
  return "sent";
}

// ---------- push notifications (the customer app) ----------
// The app registers its Expo push token (POST {a:"push", token, phone?, order?}); kept in coll "push", one per phone.
// Sent through Expo's push service (no secret needed). Each notification is claimed once in coll "mailed" by its caller.
const TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,80}\]$/;
async function pushReg(b: Doc, ip: string) {
  const token = s(b.token, 120);
  if (!TOKEN_RE.test(token)) return fail("Bad token.");
  const id = token.replace(/[^A-Za-z0-9_-]/g, "").slice(-60);
  const had = (await getDoc("push", id)) || {};
  if (!had.token) {
    const { count } = await sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "push").filter("data->>ip", "eq", ip).gt("updated_at", new Date(Date.now() - 3600e3).toISOString());
    if ((count ?? 0) >= 10) return fail("Too many.", 429);
  }
  const ph = normPh(s(b.phone, 30)) || had.ph || "";
  const order = s(b.order, 40);
  const orders = [...new Set([...(Array.isArray(had.orders) ? had.orders : []), ...(order ? [order] : [])])].slice(-20);
  await putDoc("push", id, { token, ph, orders, ip, at: had.at || Date.now(), seen: Date.now(), off: b.off === true });
  return json({ ok: true });
}
async function pushSend(tokens: string[], title: string, body: string, data: Doc = {}) {
  const list = [...new Set(tokens.filter((t) => TOKEN_RE.test(t)))];
  let sent = 0;
  for (let i = 0; i < list.length; i += 100) {
    const batch = list.slice(i, i + 100);
    try {
      const r = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(batch.map((to) => ({ to, title, body, data, sound: "default" }))),
      });
      const j = await r.json().catch(() => ({}));
      (Array.isArray(j.data) ? j.data : []).forEach((x: Doc, k: number) => {
        if (x.status === "ok") sent++;
        else if (x.details?.error === "DeviceNotRegistered") {
          const id = batch[k].replace(/[^A-Za-z0-9_-]/g, "").slice(-60);
          getDoc("push", id).then((d) => d && putDoc("push", id, { ...d, off: true })).catch(() => {});
        }
      });
    } catch (e) { console.error("push", e); }
  }
  return sent;
}
// to the phones of one customer: by phone number, or the phone that placed an order
async function pushTo(who: { ph?: string; order?: string }, title: string, body: string, data: Doc = {}) {
  const toks = new Set<string>();
  if (who.ph) {
    const { data: rows } = await sb.from("t57_docs").select("data").eq("coll", "push").filter("data->>ph", "eq", who.ph).limit(10);
    (rows || []).forEach((r: any) => !r.data?.off && toks.add(r.data.token));
  }
  if (who.order) {
    const { data: rows } = await sb.from("t57_docs").select("data").eq("coll", "push").filter("data->orders", "cs", JSON.stringify([who.order])).limit(10);
    (rows || []).forEach((r: any) => !r.data?.off && toks.add(r.data.token));
  }
  return toks.size ? await pushSend([...toks], title, body, data) : 0;
}
// the database: a website/app takeaway ticket changed on the till → "Your order is ready" (once)
async function ticketPush(id: string) {
  const t = await getDoc("tickets", s(id, 40));
  if (!t || !t.web || !t.webId) return { sent: 0 };
  const o = await getDoc("weborders", t.webId);
  if (!o || o.status !== "placed") return { sent: 0 };
  const stage = await stageOf(o);
  if (stage !== o.stage) await putDoc("weborders", t.webId, { ...o, stage });
  if (stage === "ready" && (await claim("mailed", `push-ready-${t.webId}`, { kind: "push-ready", at: Date.now() }))) {
    const n = o.kind === "delivery"
      ? await pushTo({ order: t.webId, ph: normPh(o.phone) }, `Your order #${o.pno} is on its way`, "It's left the kitchen and will be with you soon.", { url: `/order/${t.webId}` })
      : await pushTo({ order: t.webId, ph: normPh(o.phone) }, `Your order #${o.pno} is ready`, o.pay === "card" ? "It's paid. Give your number when you collect." : `Please bring £${(+o.total || 0).toFixed(2)} in cash. Give your number when you collect.`, { url: `/order/${t.webId}` });
    return { sent: n };
  }
  return { sent: 0 };
}
// the database: staff sent an offer from the till (⭐ Manager → Send an offer to app users) → to every app that allows it (once)
async function blastPush(id: string) {
  const m = await getDoc("pushout", s(id, 40));
  if (!m || !(Date.now() - (+m.at || 0) < 600e3) || !(await claim("mailed", `push-out-${id}`, { kind: "push-out", at: Date.now() }))) return { sent: 0 };
  const toks: string[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data: rows } = await sb.from("t57_docs").select("data").eq("coll", "push").range(from, from + 999);
    (rows || []).forEach((r: any) => !r.data?.off && toks.push(r.data.token));
    if (!rows || rows.length < 1000) break;
  }
  const sent = await pushSend(toks, s(m.title, 60) || "Trattoria 57", s(m.body, 180), { url: "/home" });
  await putDoc("pushout", id, { ...m, sent, done: Date.now() });
  return { sent };
}

async function status(id: string) {
  let o = await getDoc("weborders", id);
  if (!o) return fail("Order not found.", 404);
  // card: if Stripe's message hasn't arrived yet, ask Stripe directly
  const md = o.mode || (/^cs_test_/.test(o.session || "") ? "test" : "live");
  if (o.status === "pay" && o.piId && stripeKey("STRIPE_SECRET_KEY", md)) {
    try {
      const pi = await stripe("payment_intents/" + encodeURIComponent(o.piId), undefined, md);
      if (pi.status === "succeeded") o = await place(id, { pay: "card", pi: pi.id, paidVia: "check", live: pi.livemode === true, paidAmt: +pi.amount_received || 0 });
      else if (pi.status === "canceled" || (Date.now() - (+o.at || 0) > 35 * 60000 && pi.status === "requires_payment_method")) {
        if (pi.status !== "canceled") await stripe("payment_intents/" + encodeURIComponent(o.piId) + "/cancel", {}, md).catch(() => {});
        o = { ...o, status: "expired" }; await putDoc("weborders", id, o);
      }
    } catch (_) { /* try again on the next poll */ }
  } else if (o.status === "pay" && o.session && stripeKey("STRIPE_SECRET_KEY", md)) {
    try {
      const ses = await stripe("checkout/sessions/" + encodeURIComponent(o.session), undefined, md);
      if (ses.payment_status === "paid") o = await place(id, { pay: "card", pi: ses.payment_intent || "", paidVia: "check", email: s(ses.customer_details?.email, 80), live: ses.livemode === true, paidAmt: +ses.amount_total || 0 });
      else if (ses.status === "expired") { o = { ...o, status: "expired" }; await putDoc("weborders", id, o); }
    } catch (_) { /* try again on the next poll */ }
  }
  if (o && o.status === "placing") o = (await place(id, o.pending || { pay: o.pay }).catch(() => null)) || o;
  if (o && o.status === "placed") o = { ...o, stage: (await stageOf(o).catch(() => "")) || o.stage || "" };
  return json({ ok: true, order: pub(o) });
}

// The regular check (at most once a minute, run when the website or app loads its menu, or a customer's page asks about an order):
// - an order stuck in "placing" is finished (see place())
// - a card order still waiting for payment is checked with Stripe, in case the customer paid and closed the page before coming
//   back and Stripe's own message didn't arrive
// - a paid order that is still not on the till after 3 minutes: the owner gets one email (⭐ Manager → Settings → Owner email)
let lastRescue = 0;
async function rescue() {
  if (Date.now() - lastRescue < 60e3) return;
  lastRescue = Date.now();
  const { data } = await sb.from("t57_docs").select("id,data").eq("coll", "weborders").in("data->>status", ["placing", "pay"])
    .gt("updated_at", new Date(Date.now() - 6 * 3600e3).toISOString()).limit(40);
  for (const r of data || []) {
    const o = r.data || {}, age = Date.now() - (+o.at || 0);
    try {
      if (o.status === "placing") await place(r.id, o.pending || { pay: o.pay });
      else if (o.status === "pay" && age > 2 * 60e3 && age < 45 * 60e3) await status(r.id);
    } catch (e) { console.error("rescue", r.id, e); }
    const now = await getDoc("weborders", r.id);
    // timed from the FIRST try, so retries can't keep putting the email off
    const since = +now?.placingSince || +now?.placingAt || +now?.at || 0;
    if (now?.status === "placing" && Date.now() - since > 3 * 60e3) await stuckAlert(r.id, now).catch((e) => console.error("stuck alert", e));
  }
  await walletSync(walletDeps).catch((e) => console.error("wallet sync", e));   // cards in Apple Wallet whose points changed
}
async function stuckAlert(id: string, o: Doc) {
  if (await getDoc("claims", "stuck-" + id)) return;   // already emailed about this order
  const main = await getDoc("settings", "main"), owner = String(main?.ownerEmail || "").trim();
  const paid = o.pending?.pay === "card" ? "PAID BY CARD" : "cash on collection";
  const esc = (x: unknown) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as Record<string, string>)[c]);
  const ok = await send(mailDeps, {
    to: owner, subject: `⚠️ Website order not on the till: ${o.name || "customer"}, £${(+o.total || 0).toFixed(2)}`,
    html: `<p><b>A website order didn't reach the till.</b> Please make it by hand and call the customer.</p>
<p>Name: ${esc(o.name)}<br>Phone: ${esc(o.phone)}<br>Collect at: ${esc(o.pat)}<br>Total: £${(+o.total || 0).toFixed(2)} (${paid})</p>
<p>${(o.labels || []).map(esc).join("<br>")}</p>`,
  });
  // marked as done only once the email has really gone, so a failed email is tried again on the next check
  if (ok) await claim("claims", "stuck-" + id, { kind: "stuck", id, at: Date.now() });
  console.error("STUCK website order", id, "owner emailed:", ok);
}

async function webhook(req: Request) {
  // a test and a live webhook can both be set up: accept a message signed with any stored webhook secret (live or test is
  // checked separately below, from the message itself)
  const body = await req.text(), sig = req.headers.get("stripe-signature") || "", secrets = stripeKeys("STRIPE_WEBHOOK_SECRET");
  if (!secrets.length) return new Response("no webhook secret set", { status: 500 });
  const parts = Object.fromEntries(sig.split(",").map((x) => x.split("=", 2)).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
  const v1s = sig.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  const t = +parts.t;
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) return new Response("old or missing timestamp", { status: 400 });
  const wants = await Promise.all(secrets.map((x) => hmacHex(x, `${t}.${body}`)));
  if (!v1s.some((v) => wants.some((w) => sameStr(v, w)))) return new Response("bad signature", { status: 400 });
  const ev = JSON.parse(body);
  const ses = ev?.data?.object || {};
  // a large party's deposit (see depPay), not a takeaway order
  const depId = s(ses.metadata?.dep, 40);
  if (depId) {
    const live = ev.livemode === true && ses.livemode === true;
    if (ev.type === "payment_intent.succeeded" && ses.object === "payment_intent") await depPaid(depId, { pi: s(ses.id, 80), amt: +ses.amount_received || 0, live, email: s(ses.receipt_email, 80) });
    else if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && ses.payment_status === "paid") {
      await depPaid(depId, { pi: s(ses.payment_intent, 80), amt: +ses.amount_total || 0, live, email: s(ses.customer_details?.email, 80) });
    }
    return new Response("ok");
  }
  const id = s(ses.client_reference_id || ses.metadata?.order, 40);
  if (!id) return new Response("ok");
  if (ev.type === "payment_intent.succeeded" && ses.object === "payment_intent") {
    await place(id, { pay: "card", pi: ses.id, paidVia: "webhook", email: s(ses.receipt_email, 80), live: ev.livemode === true && ses.livemode === true, paidAmt: +ses.amount_received || 0 });
  } else if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && ses.payment_status === "paid") {
    await place(id, { pay: "card", pi: ses.payment_intent || "", paidVia: "webhook", email: s(ses.customer_details?.email, 80), live: ev.livemode === true && ses.livemode === true, paidAmt: +ses.amount_total || 0 });
  } else if (ev.type === "checkout.session.expired") {
    const o = await getDoc("weborders", id);
    if (o && o.status === "pay") await putDoc("weborders", id, { ...o, status: "expired" });
  }
  return new Response("ok");
}

// ---------- website visitor numbers (counts only; nothing about who visited is kept) ----------
// The website sends {a:"hit", p: page path, r: the site they came from (host name only), u: campaign tag (?utm_source=),
// me?}. Counted per day in the database (supabase/web-visits.sql): different visitors, how they found us, phone or
// computer, which pages they looked at, and their rough town. The town is looked up once per visitor per day from the
// internet address with IPGeolocation (secret IPGEO_KEY, free plan: ipgeolocation.io → sign up → API key); without a key
// the town is left out. Only the town is kept, never the address.
const BOT_UA = /bot|crawl|spider|slurp|preview|scan|monitor|headless|lighthouse|pingdom|facebookexternalhit|whatsapp\/|python|curl|wget|java\/|go-http|node-fetch|axios|okhttp/i;
const PAGES: Record<string, string> = { "": "Home", index: "Home", menu: "Menu", book: "Book a table", "find-us": "Find us", about: "About us", takeaway: "Takeaway", privacy: "Privacy" };
function visitPage(path: string) {
  const k = s(path, 80).toLowerCase().replace(/^\/+|\/+$/g, "").replace(/\.html?$/, "");
  return PAGES[k] || "Other";
}
const SOURCES: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"], [/(^|\.)(bing|msn)\.com$/, "Bing"], [/(^|\.)(duckduckgo|yahoo|ecosia|search\.brave)\./, "Other search"],
  [/(^|\.)instagram\.com$/, "Instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "Facebook"],
  [/(^|\.)tiktok\.com$/, "TikTok"], [/(^|\.)tripadvisor\./, "Tripadvisor"], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "X (Twitter)"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "WhatsApp"], [/(^|\.)(justeat|just-eat|ubereats|deliveroo)\./, "Food delivery apps"],
  [/(^|\.)(maps\.apple|apple\.com)$/, "Apple Maps"], [/(^|\.)(yell|thefork|opentable|restaurantguru)\./, "Restaurant guides"],
];
const TAGS: Record<string, string> = { ig: "Instagram", insta: "Instagram", instagram: "Instagram", fb: "Facebook", facebook: "Facebook", google: "Google", gmb: "Google", gbp: "Google", tiktok: "TikTok", qr: "QR code", flyer: "QR code", menu: "QR code", app: "Our app", tripadvisor: "Tripadvisor", whatsapp: "WhatsApp", email: "Email" };
function visitSource(ref: string, tag: string, ua: string) {
  tag = s(tag, 40).toLowerCase().replace(/[^a-z0-9 _-]/g, "");
  if (tag) return TAGS[tag] || tag.slice(0, 1).toUpperCase() + tag.slice(1, 30);
  const h = s(ref, 120).toLowerCase().replace(/^www\./, "");
  if (h && !/(^|\.)trattoria57\.co\.uk$|github\.io$/.test(h)) {
    for (const [re, name] of SOURCES) if (re.test(h)) return name;
    return "Other websites";
  }
  if (/Instagram/.test(ua)) return "Instagram";             // Instagram's and Facebook's own browsers often hide where the visitor came from
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return "Facebook";
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return "TikTok";
  return "Direct";
}
const visitDevice = (ua: string) => /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "Tablet" : /Mobi|iPhone|iPod|Android/i.test(ua) ? "Phone" : "Computer";
async function visitPlace(ip: string): Promise<string> {
  const key = env("IPGEO_KEY");
  if (!key || !ip) return "";
  try {
    const r = await fetch(`https://api.ipgeolocation.io/v2/ipgeo?apiKey=${encodeURIComponent(key)}&ip=${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return "";
    const j = await r.json(), L = j.location || j;
    const town = s(L.city || L.district || "", 40), area = s(L.state_prov || "", 30), country = s(L.country_name || "", 30);
    if (!country) return "";
    if (country === "United Kingdom") return town || (area ? `${area} (town unknown)` : "UK (town unknown)");   // UK towns on their own; other countries named
    return town ? `${town}, ${country}` : country;
  } catch { return ""; }
}
async function hit(b: Doc, req: Request, ip: string) {
  const ua = (req.headers.get("user-agent") || "").slice(0, 300);
  if (!ip || !ua || BOT_UA.test(ua)) return json({ ok: true });
  // the visitor's internet address + browser, scrambled with our own secret key: the database never sees the address
  const k = await hmacHex(env("SUPABASE_SERVICE_ROLE_KEY") || "t57", ip + "|" + ua + "|" + (req.headers.get("accept-language") || "").slice(0, 60));
  const me = b.me === 1 || b.me === true;
  const { data: isNew, error } = await sb.rpc("t57_visit2", { k, me, pg: visitPage(s(b.p, 80)), src: visitSource(s(b.r, 120), s(b.u, 40), ua), dev: visitDevice(ua) });
  if (error) console.error("visit", error.message);
  if (isNew === true) {
    const place = await visitPlace(ip);
    if (place) { const { error: e2 } = await sb.rpc("t57_visit_place", { k, place }); if (e2) console.error("visit place", e2.message); }
  }
  return json({ ok: true });
}

// ---------- booking references and pre-orders from the app (Dec 2026) ----------
// Every booking has a short reference such as KX4P (website and app bookings get it from t57_web_book2, the till gives
// phone bookings one). In the app the customer types it, or their name, the booking day and the last 4 digits of their
// phone, and orders food for the booking. It is saved as the booking's pre-order ("pre"), exactly like a pre-order staff
// take on the till: a big PRE-ORDER ticket prints in the kitchen at the set time and the waiter sends it when the party
// arrives. Nothing is paid in the app. Pre-ordering is APP ONLY (the owner's choice): the website only points to the app.
// Switch: ⭐ Manager → App manager → Pre-order food (settings/app feat.pre; on unless switched off).
const REF_OK = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;
const cleanRef = (v: unknown) => s(v, 20).toUpperCase().replace(/^T57[\s-]*/, "").replace(/[^A-Z0-9]/g, "");
const PRE_BEFORE = 60;   // the app stops taking changes this many minutes before the booking
type BkHit = { date: string; key: string; b: Doc; coll?: string };   // coll "train_plan23": a booking made in 🎓 Training on the till
// a day's bookings as the tablets see them: "bookings" plus "b:<table>" changes (null = gone), and later ones "q:<id>"
function dayBookings(plan: Doc | null): BkHit[] {
  if (!plan || typeof plan !== "object") return [];
  const on: Record<string, Doc | null> = {};
  if (plan.bookings && typeof plan.bookings === "object") for (const k in plan.bookings) on["b:" + k] = plan.bookings[k];
  for (const k in plan) if (k.startsWith("b:") || k.startsWith("q:")) on[k] = plan[k] && typeof plan[k] === "object" ? plan[k] : null;
  return Object.entries(on).filter(([, b]) => b && typeof b === "object" && !b.walkin && /^\d\d:\d\d$/.test(b.time || ""))
    .map(([key, b]) => ({ date: "", key, b: b as Doc }));
}
async function bookingByRef(ref: string): Promise<BkHit | null> {
  if (!REF_OK.test(ref)) return null;
  const days: string[] = [];
  const r = await getDoc("bkref", ref);
  if (r && typeof r.date === "string") days.push(r.date);
  // a reference given out in 🎓 Training: the practice floor plan, so the owner can try the whole thing without real bookings
  const coll = r && r.train ? "train_plan23" : "plan23";
  const look = async (d: string) => { const x = dayBookings(await getDoc(coll, d)).find((h) => h.b.ref === ref); return x ? { ...x, date: d, coll } : null; };
  for (const d of days) { const x = await look(d); if (x) return x; }
  if (coll !== "plan23") return null;
  // moved to another day by staff: the database finds the day
  const { data } = await sb.rpc("t57_ref_days", { code: ref });
  for (const d of (Array.isArray(data) ? data : []).map((x: any) => (typeof x === "string" ? x : x?.t57_ref_days)).filter((d: string) => d && !days.includes(d))) {
    const x = await look(d); if (x) return x;
  }
  return null;
}
const nameKey = (v: unknown) => String(v || "").toLowerCase().normalize("NFKD").replace(/[^a-z]/g, " ").split(/\s+/).filter(Boolean);
async function bookingByName(name: string, date: string, ph4: string): Promise<BkHit | null> {
  const want = nameKey(name);
  if (!want.length || !/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d{4}$/.test(ph4)) return null;
  const list = dayBookings(await getDoc("plan23", date)).filter((h) => {
    const g = Array.isArray(h.b.guests) ? h.b.guests[0] || {} : {};
    const have = nameKey(g.name), ph = String(g.phone || "").replace(/\D/g, "");
    return ph.length >= 10 && ph.endsWith(ph4) && want.some((w) => w.length >= 2 && have.includes(w));
  });
  const live = list.filter((h) => !["cancelled", "noshow"].includes(h.b.status));
  return live[0] ? { ...live[0], date } : null;
}
// can the app change this booking's pre-order now? "" = yes, otherwise why not
function preWhy(h: BkHit, on: boolean) {
  const b = h.b, p = b.pre;
  if (!on) return "Pre-ordering in the app is switched off at the moment. Please call us to pre-order.";
  if (["cancelled", "noshow", "walkout"].includes(b.status)) return "This booking has been cancelled. Please call us if that's a mistake.";
  if (p && p.sent) return "Your food has already gone to the kitchen.";
  if (p && +p.pv > 0) return "Your pre-order is already with the kitchen. To change it, please call us.";
  const today = ymd(ukParts(Date.now()));
  if (h.date < today) return "This booking has passed.";
  // a 🎓 Training booking is for trying it out: no "too close to the booking" cut-off, so it can be tested any time today
  if (h.date === today && h.coll !== "train_plan23" && ukToday(b.time) - PRE_BEFORE * 60000 < Date.now())
    return "It's too close to your booking to pre-order now. Just order when you arrive.";
  return "";
}
const first = (n: unknown) => { const f = String(n || "").trim().split(/\s+/)[0] || ""; return f.charAt(0).toUpperCase() + f.slice(1); };
// what the app shows: no phone number, no email, no table
function pubBooking(h: BkHit, on: boolean, mine: Doc | null) {
  const b = h.b, p = b.pre && Array.isArray(b.pre.items) ? b.pre : null;
  const why = preWhy(h, on);
  const items = p ? p.items.filter((x: Doc) => x && !x.of && !x.v) : [];
  return {
    ...(h.coll === "train_plan23" ? { train: true } : {}),
    ref: b.ref || "", date: h.date, time: b.time, size: +b.size || 0, name: first(b.guests?.[0]?.name),
    status: b.status === "confirmed" ? "confirmed" : ["cancelled", "noshow", "walkout"].includes(b.status) ? "cancelled" : "pending",
    can: !why, why,
    pre: p ? {
      n: items.reduce((a: number, x: Doc) => a + (+x.q || 1), 0),
      list: mine && mine.ver === p.ver && Array.isArray(mine.labels) ? mine.labels : items.map((x: Doc) => `${x.g ? x.g + ": " : ""}${+x.q || 1}× ${x.n}`),
      // the people at the table, as named on the pre-order (each dish can be for one of them, or for the table)
      names: mine && mine.ver === p.ver && Array.isArray(mine.names) ? mine.names : [...new Set(items.map((x: Doc) => s(x.g, 20)).filter(Boolean))],
      lines: mine && mine.ver === p.ver && Array.isArray(mine.lines) ? mine.lines : null,   // the app's own basket lines, to change it
      note: s(p.note, 200), by: s(p.by, 40), at: +p.ver || 0,
    } : null,
  };
}
// a guest's name on a pre-order: the till's own limit (20) and nothing odd; "Table" is the till's word for shared
const gName = (v: unknown) => { const n = s(v, 40).replace(/[\u0000-\u001f<>"`]/g, "").replace(/\s+/g, " ").trim().slice(0, 20); return n.toLowerCase() === "table" ? "Table guest" : n; };
const partySize = (b: Doc) => Math.max(+b.size || 0, Array.isArray(b.guests) ? b.guests.filter((g: Doc) => String(g?.name || "").trim()).length : 0, 1);
const preOn = async () => { const a = await getDoc("settings", "app"); return !(a && a.feat && a.feat.pre === false); };
const findHits = new Map<string, number[]>();
async function bkFind(b: Doc, ip: string) {
  const hits = (findHits.get(ip) || []).filter((t) => Date.now() - t < 3600e3);
  if (hits.length >= 30) return fail("Too many tries. Please wait a while, or call us.", 429);
  hits.push(Date.now()); findHits.set(ip, hits);
  const ref = cleanRef(b.ref);
  const h = ref ? await bookingByRef(ref) : await bookingByName(s(b.name, 60), s(b.date, 10), s(b.ph, 10).replace(/\D/g, "").slice(-4));
  if (!h) return fail(ref ? `We can't find a booking with the reference ${ref}. Please check it, or call us.` : "We can't find that booking. Please check the name, day and phone number, or call us.");
  if (!h.b.ref) return fail("We found your booking but it has no reference yet. Please call us and we'll sort it.");
  return json({ ok: true, bk: pubBooking(h, await preOn(), await getDoc("preapp", h.b.ref)) });
}
// the app's basket → the till's pre-order lines (the same lines a waiter adds), priced and checked here
function preItems(items: TI[]) {
  const out: Doc[] = items.map((l) => { const x: Doc = { n: l.n, q: l.q, note: l.note || "", cp: r2(l.p || 0) }; if (l.lid) x.lid = l.lid; if (l.of) x.of = l.of; if ((l as Doc).g) x.g = (l as Doc).g; return x; });
  for (const x of out) if (x.of) { const top = out.find((y) => y.lid === x.of && !y.of); if (top) (top.ex ||= {})[x.n] = ""; }
  return out;
}
async function preSave(b: Doc, ip: string) {
  const hits = (findHits.get(ip) || []).filter((t) => Date.now() - t < 3600e3);
  if (hits.length >= 60) return fail("Too many tries. Please wait a while, or call us.", 429);
  hits.push(Date.now()); findHits.set(ip, hits);
  const ref = cleanRef(b.ref);
  const h = await bookingByRef(ref);
  if (!h) return fail("We can't find that booking any more. Please call us.");
  const on = await preOn(), why = preWhy(h, on);
  if (why) return fail(why);
  const lines = Array.isArray(b.lines) ? b.lines : [];
  if (lines.length > 100) return fail("That's a big pre-order. Please call us and we'll take it.");
  const note = s(b.note, 160);
  // one booking, a name for each person (up to the party size): each dish is for one of them, or for the table to share
  const names: string[] = [];
  for (const v of [...(Array.isArray(b.names) ? b.names : []).slice(0, 61), ...lines.map((l: Doc) => l?.g)]) {
    const n = gName(v); if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
  }
  const size = partySize(h.b);
  if (names.length > size) return fail(`Your booking is for ${size} ${size === 1 ? "person" : "people"}, so you can add up to ${size} names. To add more people, please call us.`);
  const gOf = (v: unknown) => { const n = gName(v); return names.find((x) => x.toLowerCase() === n.toLowerCase()) || ""; };
  let pre: Doc | null = null, labels: string[] = [];
  if (lines.length) {
    const m = await loadMenu();
    if (h.date !== ymd(ukParts(Date.now()))) m.out = new Set();   // sold out today doesn't matter for another day
    if (limOn(h.date)) m.lim = new Set(limNames(m.items));
    const items: TI[] = [];
    try {
      const dow = ukParts(Date.now()).dow;
      for (const raw of lines) {
        const e = expand(raw, m, dow, tMin(h.b.time)), g = gOf(raw?.g);
        if (g) e.items.forEach((x) => { (x as Doc).g = g; });   // the till's guest tab: the dish and its extras go on that person's bill
        items.push(...e.items); labels.push(`${g ? g + ": " : ""}${e.items[0].q}× ${e.label}`);
      }
    } catch (e) { if (e instanceof Bad) return fail(e.message.replace(/basket/g, "pre-order").replace("Please refresh the page.", "Please take it out and choose again.")); throw e; }
    const old = h.b.pre || {};
    pre = { items: preItems(items), note: note.slice(0, 200), when: old.when === "before" ? "before" : "day", ver: Date.now(), pv: 0, printedAt: 0, sent: 0, by: "App" };
  }
  const { data: ok, error } = await sb.rpc("t57_pre_put", { d: h.date, k: h.key, code: ref, pre, c: h.coll || "plan23" });
  if (error) { console.error("pre put", error.message); return fail("Something went wrong. Please try again, or call us."); }
  if (ok !== true) return fail("Your booking was just changed at the restaurant. Please try again.");
  if (pre) await putDoc("preapp", ref, { ver: pre.ver, lines: lines.slice(0, 100).map((l: Doc) => { const g = gOf(l?.g); const y = { ...l }; delete y.g; return g ? { ...y, g } : y; }), labels, names, date: h.date, at: Date.now() });
  const now = await bookingByRef(ref);
  return json({ ok: true, bk: now ? pubBooking(now, on, await getDoc("preapp", ref)) : null });
}

// ---------- text messages (booking reference and the app link) ----------
// Optional secrets: TWILIO_SMS_FROM (a sender name such as "Trattoria57", up to 11 letters, or a Twilio number) or
// TWILIO_MSG_SID (a Twilio Messaging Service), with TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN. Missing → no texts.
const smsOn = () => !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && (env("TWILIO_SMS_FROM") || env("TWILIO_MSG_SID")));
async function sendSms(phone: string, body: string) {
  const to = ukMobile(phone);
  if (!to || !smsOn()) return false;
  const f: Record<string, string> = { To: to, Body: body.slice(0, 480) };
  if (env("TWILIO_MSG_SID")) f.MessagingServiceSid = env("TWILIO_MSG_SID"); else f.From = env("TWILIO_SMS_FROM");
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env("TWILIO_ACCOUNT_SID")}/Messages.json`, {
      method: "POST", body: new URLSearchParams(f).toString(),
      headers: { Authorization: "Basic " + btoa(env("TWILIO_ACCOUNT_SID") + ":" + env("TWILIO_AUTH_TOKEN")), "Content-Type": "application/x-www-form-urlencoded" },
    });
    if (!r.ok) console.error("sms", r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error("sms", e); return false; }
}
// the till's "📲 Text the app link" on a booking: at most 3 times per booking
async function bkSms(b: Doc) {
  if (!smsOn()) return fail("Texts aren't set up yet. Read the reference out to the customer instead.");
  const ref = cleanRef(b.ref), h = await bookingByRef(ref);
  if (!h) return fail("That booking isn't saved yet. Save it, then try again.");
  const phone = String(h.b.guests?.[0]?.phone || "");
  if (!ukMobile(phone)) return fail("That isn't a UK mobile number, so we can't text it.");
  let n = 0;
  for (let i = 1; i <= 3 && !n; i++) if (await claim("claims", `sms-${ref}-${i}`, { kind: "sms", ref, at: Date.now() })) n = i;
  if (!n) return fail("Already texted 3 times. Read the reference out instead.");
  const ok = await sendSms(phone, bookingText(h.b, h.date));
  return ok ? json({ ok: true, to: "•••• " + ukMobile(phone).slice(-3) }) : fail("The text didn't go. Please check the number.");
}

// ---------- the loyalty card in Apple Wallet (wallet.ts) ----------
// what the card says right now: the same numbers the app's My 57 shows
async function cardNow(code: string): Promise<CardNow | null> {
  const [card, p, appDoc, cfg] = await Promise.all([getDocStrict("loyalty", code), getDocStrict("loypts", code), getDocStrict("settings", "app"), loadCfg()]);
  if (!card) return null;
  const pc = ptsCfg(appDoc);
  return { code, name: card.off ? "" : s(card.name, 40), off: !!card.off, pct: cfg.loy, on: pc.on, per: pc.per, rw: pc.rw, bal: Math.max(0, Math.round(+(p?.bal) || 0)), wel: !!(p?.wel) || +card.uses > 0 };
}
const walletDeps: WalletDeps = {
  sb, secret: env("SUPABASE_SERVICE_ROLE_KEY"), base: env("SUPABASE_URL").replace(/\/$/, "") + "/functions/v1/t57-takeway", site: "https://trattoria57.co.uk",
  getDoc: getDocStrict, putDoc, claim, cardNow,
  // (settings/main is read strictly first: a database hiccup must not look like a changed loyalty %)
  rules: async () => { await getDocStrict("settings", "main"); const [cfg, appDoc] = await Promise.all([loadCfg(), getDocStrict("settings", "app")]); return [cfg.loy, ptsCfg(appDoc)]; },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (req.headers.get("stripe-signature")) return await webhook(req);
    const u = new URL(req.url);
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 60);
    const wp = u.pathname.indexOf("/wallet/");
    if (wp >= 0) return await walletService(walletDeps, req, u.pathname.slice(wp + 8));
    if (req.method === "GET") {
      const a = u.searchParams.get("a");
      if (a === "rescue") { await rescue(); return json({ ok: true }); }   // the regular check, every 5 minutes (rescue.yml), still at most once a minute
      if (a === "menu") { await rescue().catch((e) => console.error("rescue", e)); return await menu(); }
      if (a === "status") return await status(s(u.searchParams.get("id"), 40));
      if (a === "pass") return await walletPass(walletDeps, s(u.searchParams.get("code"), 12));
      if (a === "walletcsr") return await walletCsr(walletDeps);
      if (a === "pic") return await webPic();
      if (a === "dep") return await depPay(s(u.searchParams.get("id"), 30), s(u.searchParams.get("k"), 40));
      return fail("unknown", 404);
    }
    const raw = await req.text();
    if (raw.length > 20000) return fail("Too big.");
    const b = JSON.parse(raw || "{}");
    if (b.a === "hit") return await hit(b, req, ip);
    if (b.a === "order") return await order(b, ip);
    if (b.a === "verify") return await verify(b);
    if (b.a === "resend") return await resend(b);
    if (b.a === "card") return await loyaltyCard(b, ip);
    if (b.a === "pts") return await loyPoints(b);
    if (b.a === "dq") return await quote(b, ip);
    if (b.a === "bkfind") return await bkFind(b, ip);
    if (b.a === "pre") return await preSave(b, ip);
    if (b.a === "bksms") return await bkSms(b);
    if (b.a === "apple") return await appleIn(b, ip);
    if (b.a === "acct") return await acctSave(b);
    if (b.a === "logout") return await logout(b);
    if (b.a === "forget") return await forget(b);
    if (b.a === "push") return await pushReg(b, ip);
    if (b.a === "tkt") return json({ ok: true, ...(await ticketPush(s(b.id, 40))) });
    if (b.a === "out") return json({ ok: true, ...(await blastPush(s(b.id, 40))) });
    if (b.a === "req") return json({ ok: true, ...(await appRequestMail(mailDeps, s(b.id, 30))) });
    if (b.a === "bk") return json({ ok: true, ...(await bookingMail(mailDeps, s(b.d, 10))) });
    if (b.a === "remind") return await remind(b);
    if (b.a === "nye") return await nye(b);
    if (b.a === "enq") return json({ ok: true, ...(await enquiryMail(mailDeps, s(b.id, 30))) });
    return fail("unknown", 404);
  } catch (e) {
    console.error(e);
    return fail("Something went wrong. Please try again, or call us.", 500);
  }
});
