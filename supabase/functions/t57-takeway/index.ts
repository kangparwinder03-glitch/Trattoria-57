// Trattoria 57 — website takeaway orders (collection only).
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
//
// An order reaches the till ONLY after Stripe confirms payment, or after the customer types the right text code.
// It arrives exactly like a takeaway taken on a tablet: same "Takeaway #" number, kitchen ticket, collection time,
// automatic takeaway discount, red PAID on the floor for card orders. Food only (no drinks online): dishes, extra large,
// half & half pizzas, extras and sauces, and deals. Customers are saved under Guests by phone number.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   STRIPE_SECRET_KEY       sk_test_… for testing, sk_live_… when going live       (no key → card payment hidden)
//   STRIPE_WEBHOOK_SECRET   whsec_… from Stripe → Developers → Webhooks
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SID                        (missing → cash hidden)
//   TURNSTILE_SECRET        optional Cloudflare Turnstile bot check
//   SITE_URL                optional, defaults to the GitHub Pages website
//   RESEND_API_KEY          emails for website bookings and takeaway orders (see mail.ts)  (missing → no emails)
//   POST {a:"bk",d}         the database: that day's floor plan changed → send any booking emails due (mail.ts)
//   POST {a:"enq",id}       the database: a large party enquiry was recorded → email the owner and the customer (mail.ts)
// Deploy with JWT verification OFF (Stripe can't send a Supabase login): supabase functions deploy t57-takeway --no-verify-jwt
import { createClient } from "jsr:@supabase/supabase-js@2";
import { appRequestMail, bookingMail, enquiryMail, takeawayMail, type MailDeps } from "./mail.ts";

// Secrets typed by hand in the Supabase dashboard can end up named "stripe_secret_key" or similar, so match the name loosely,
// and for the two Stripe secrets fall back to any secret whose value has Stripe's own prefix.
const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
const PREFIX: Record<string, RegExp> = { STRIPE_SECRET_KEY: /^(sk|rk)_(test|live)_/, STRIPE_WEBHOOK_SECRET: /^whsec_/, RESEND_API_KEY: /^re_[A-Za-z0-9_]{10,}$/ };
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
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const SITE = (env("SITE_URL") || "https://kangparwinder03-glitch.github.io/T57wedsite/").replace(/\/?$/, "/");
const TZ = "Europe/London";

// opening hours, Sunday first (same as the website). null = closed.
const HOURS: ([string, string] | null)[] = [["16:00", "21:30"], ["16:30", "21:00"], null, null, ["16:30", "21:00"], ["16:00", "21:30"], ["16:00", "21:30"]];
const STEP = 15;          // collection times every 15 minutes
const PICK_LEAD = 20;     // the kitchen gets a scheduled order 20 minutes before collection (drinks 5) — same as the app

type Item = { n: string; en?: string; kn?: string; d?: string; cat: string; p: number; tk?: boolean; ch?: string[]; xl?: number; ex?: string[]; only?: number; op?: string[]; ck?: number; al?: number };
type Ad = { p: number; kn?: string; tk?: boolean; l: string; ask?: string; sauce?: boolean };
type Deal = { n: string; p: number; d?: string; when?: string; days: number[]; from: string; to: string; slots: { i: number; l: string; ch: string[] }[]; ad: { n: string; l: string; p: number }[] };
// one line on the kitchen ticket and the bill, exactly as a tablet would save it
type TI = { n: string; q: number; p: number; note: string; kn?: string; tk: boolean; lid?: string; of?: string; da?: number };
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
  return {
    on: c.on !== false,                                                     // online ordering switched on
    msg: s(c.msg, 160),                                                    // message shown when switched off
    lead: Math.max(15, Math.min(180, +c.lead || 30)),                      // earliest collection: this many minutes from now
    first: Math.max(0, Math.min(120, c.first === undefined ? 15 : +c.first || 0)),   // first collection this long after opening
    perSlot: Math.max(1, Math.min(30, +c.perSlot || 4)),                   // orders per 15-minute collection time
    cap: Math.max(20, Math.min(1000, +c.cap || 100)),                      // most a card order can be
    cash: c.cash !== false,                                                // cash on collection allowed (needs the text-code service)
    card: c.card !== false,
    tko: tk,
    loy,                                                                   // app loyalty card % today (⭐ Manager → Settings; 0 = off)
    loyEv,                                                                 // the special event giving that %, or null
    from: /^([01]\d|2[0-3]):[0-5]\d$/.test(c.from) ? c.from : "12:00",    // online orders open at this time of day (owner, 5 Dec: from 12 noon)
  };
}
async function loadMenu() {
  const [m, stock] = await Promise.all([getDoc("settings", "webmenu"), getDoc("stock", "main")]);
  const items: Item[] = Array.isArray(m?.items) ? m!.items : [];
  const out = new Set<string>(Array.isArray(stock?.out) ? stock!.out : []);
  const by = new Map(items.map((x) => [x.n, x]));
  const addons: Record<string, Ad> = m?.addons && typeof m.addons === "object" ? m.addons : {};
  const halves: Record<string, string[]> = m?.halves && typeof m.halves === "object" ? m.halves : {};
  // no deals online: the restaurant's offers (e.g. Monday Special) are for the restaurant only
  const deals: Deal[] = [];
  // …but the website and the app SHOW them, so a deal switched on in ⭐ Manager → Deals & offers appears there by itself
  const offers = (Array.isArray(m?.deals) ? m!.deals as Deal[] : []).filter((D) => D && typeof D.n === "string" && D.n.trim()).slice(0, 12)
    .map((D) => ({ n: s(D.n, 60), p: Math.max(0, Math.round(+D.p * 100) / 100 || 0), d: s(D.d, 160), when: s(D.when, 80) }));
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 30) as string[] : []);
  return { items, by, out, addons, halves, deals, offers, cats: Array.isArray(m?.cats) ? (m!.cats as string[]) : [], done: strs(m?.done), alg: strs(m?.alg) };
}
// a deal is on at this collection time (days and hours set in ⭐ Manager → Deals & offers)
const dealOn = (D: Deal, dow: number, min: number) => (!D.days?.length || D.days.includes(dow)) && (!D.from || !D.to || (min >= tMin(D.from) && min <= tMin(D.to)));
const halfShort = (n: string) => String(n).replace(/^Pizza all'/i, "").replace(/^(?:Pizza |PZ\. ?)/i, "").replace(/ Pizza$/i, "");
const halfName = (a: string, b: string) => "½ " + halfShort(a) + " / ½ " + halfShort(b);
const newLid = () => "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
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
      out.push({ n, q, p: 0, note: [D.n, c].filter(Boolean).join(", ").slice(0, 120), kn: it?.kn || n, tk: !!it?.tk, of: lid });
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
    soldOut(a); soldOut(b);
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
  soldOut(it.n);
  let c = "";
  if (it.ch?.length) { c = s(raw.ch, 60); if (!it.ch.includes(c)) throw new Bad(`Please choose an option for ${it.en || it.n}.`); }
  const xl = !!raw.xl;
  if (xl && !it.xl) throw gone();
  const name = xl ? it.n + " (XL)" : it.n;
  const e = extras(it.ex || [], name), lid = e.ex.length ? newLid() : "";
  const top: TI = { n: name, q, p: xl ? it.xl! : it.p, note: [...e.txt, c, ...chips(it), note].filter(Boolean).join(", ").slice(0, 120), kn: xl ? (it.kn || it.n) + " (XL)" : it.kn, tk: !!it.tk };
  if (lid) top.lid = lid;
  return { items: [top, ...e.lines(lid)], label: (it.en || it.n) + (xl ? " (extra large)" : "") };
}

// ---------- today's collection times ----------
const t12 = (t: string) => { if (t === "12:00") return "12 noon"; let [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return h + (m ? ":" + pad(m) : "") + ap; };
const sl0 = (cfg: { first: number }, now = Date.now()) => { const h = HOURS[ukParts(now).dow]; if (!h) return "16:00"; const t = tMin(h[0]) + cfg.first; return pad(Math.floor(t / 60)) + ":" + pad(t % 60); };
async function slotsFor(cfg: Awaited<ReturnType<typeof loadCfg>>, now = Date.now()) {
  const q = ukParts(now), h = HOURS[q.dow];
  if (!h) return { slots: [] as { t: string; full: boolean }[], why: "closed" };
  const open = tMin(h[0]) + cfg.first, close = tMin(h[1]);
  const nowMin = q.h * 60 + q.mi + cfg.lead;
  let t = Math.max(open, Math.ceil(nowMin / STEP) * STEP);
  const times: string[] = [];
  for (; t <= close; t += STEP) times.push(pad(Math.floor(t / 60)) + ":" + pad(t % 60));
  if (!times.length) return { slots: [], why: q.h * 60 + q.mi > close ? "late" : "closed" };
  if (q.h * 60 + q.mi < tMin(cfg.from)) return { slots: [], why: "early" };
  // how many orders already want each time
  const { data } = await sb.from("t57_docs").select("data").eq("coll", "weborders").filter("data->>date", "eq", ymd(ukParts(now))).filter("data->>status", "eq", "placed");
  const used: Record<string, number> = {};
  (data || []).forEach((r: any) => { const p = r.data?.pat; if (p) used[p] = (used[p] || 0) + 1; });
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
const normPh = (p: string) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 7 ? d.slice(-10) : ""; };   // same key as the app's guest profiles

// ---------- outside services ----------
const form = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();
async function stripe(path: string, body?: Record<string, string | number>) {
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + env("STRIPE_SECRET_KEY"), ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? form(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || "Stripe error " + r.status);
  return j;
}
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
async function place(id: string, how: Doc) {
  const o = await getDoc("weborders", id);
  if (!o) return null;
  if (o.status === "placed" || o.status === "placing") return o;
  if (o.status !== "pay" && o.status !== "code") return o;
  // only one caller wins (Stripe can send the same event twice; the thank-you page may ask at the same moment)
  const { data: won } = await sb.from("t57_docs").update({ data: { ...o, status: "placing" }, updated_at: new Date().toISOString() })
    .eq("coll", "weborders").eq("id", id).filter("data->>status", "eq", o.status).select("id");
  if (!won || !won.length) return await getDoc("weborders", id);

  const now = Date.now(), date = o.date || ymd(ukParts(now));
  const { data: rows } = await sb.from("t57_docs").select("data").eq("coll", "tickets").filter("data->>date", "eq", date);
  const today = (rows || []).map((r: any) => r.data || {});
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

  const paid = how.pay === "card";
  const fire = o.pat ? ukToday(o.pat, now) : 0;
  const head = paid ? `🌐 WEBSITE · PAID BY CARD` : `🌐 WEBSITE · CASH ON COLLECTION £${o.total.toFixed(2)}`;
  const made: string[] = [];
  const items: TI[] = Array.isArray(o.items) ? o.items : [];
  {
    const st = "kitchen";
    const wait = !!fire && fire - PICK_LEAD * 60000 > now + 60000;     // later collection: the kitchen gets it 20 minutes before
    const tid = "t" + now.toString(36) + Math.random().toString(36).slice(2, 6) + "wk";
    const t: Doc = {
      id: tid, date, tables: [], station: st, label: "Takeaway #" + pno,
      items: items.map((l) => {
        const x: Doc = { n: l.n, q: l.q, p: l.p || 0, note: l.note, c: "" };
        if (l.kn && l.kn !== l.n) x.en = l.kn;
        if (l.lid) x.lid = l.lid;
        if (l.of) x.of = l.of;
        return x;
      }),
      note: [head, o.note].filter(Boolean).join(" · ").slice(0, 200),
      status: "new", createdAt: now, updatedAt: now, closed: false, no, covers: 0, by: "", byName: "Website",
      pickup: true, walk: false, pno, pname: o.name, pphone: o.phone, pat: o.pat || "", web: true, webId: id,
    };
    if (o.tko) t.tko = o.tko;
    if (wait) { t.wait = true; t.fireAt = fire - PICK_LEAD * 60000; }
    if (paid) { t.closed = true; t.paid = "card"; t.paidAt = now; }
    await putDoc("tickets", tid, t);
    made.push(tid);
  }
  const done = { ...o, ...how, status: "placed", pno, no, date, tickets: made, placedAt: now };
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
  const ord = { d: o.date, at: Date.now(), pno: o.pno, t: o.total, pay: o.pay, pat: o.pat || "", list: (o.labels || []).join(", ").slice(0, 200) };
  await putDoc("guests", k, {
    ...cur, name: cur.name || o.name, phone: cur.phone || o.phone, items: Object.fromEntries(top),
    ta: (cur.ta || 0) + 1, taSpend: r2((cur.taSpend || 0) + o.total), lastTa: o.date, last: o.date > (cur.last || "") ? o.date : cur.last,
    taOrders: [ord, ...(Array.isArray(cur.taOrders) ? cur.taOrders : [])].slice(0, 40), web: true, updated: Date.now(),
  });
}

// ---------- emails (mail.ts) ----------
const mailDeps: MailDeps = {
  env, getDoc, claim, today: () => ymd(ukParts(Date.now())),
  push: (phone, title, body, data) => pushTo({ ph: normPh(phone) }, title, body, data),
  justBooked: async (date, time, digits) => {
    const { count } = await sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "webbook")
      .filter("data->>date", "eq", date).filter("data->>time", "eq", time).filter("data->>digits", "eq", digits)
      .gt("updated_at", new Date(Date.now() - 6 * 3600e3).toISOString());
    return (count ?? 0) > 0;
  },
};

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
    order, hide: (Array.isArray(v.hide) ? v.hide : []).filter((k: unknown) => APP_SEC.includes(k as string)),
    story: s(v.story, 1200),
    reviews: (Array.isArray(v.reviews) ? v.reviews : []).slice(0, 8).map((r: Doc) => ({ t: s(r?.t, 300), who: s(r?.who, 40) })).filter((r: Doc) => r.t),
    updatedAt: +v.updatedAt || 0,
  };
}

async function menu() {
  const [cfg, m, appDoc] = await Promise.all([loadCfg(), loadMenu(), getDoc("settings", "app")]);
  const sl = await slotsFor(cfg);
  const card = cfg.card && !!env("STRIPE_SECRET_KEY"), cash = cfg.cash && twilioOn();
  const dish = (x: Item) => ({ n: x.n, en: x.en || "", d: x.d || "", p: x.p, ch: x.ch || undefined, tk: !!x.tk, xl: x.xl || undefined, ex: x.ex || undefined, out: m.out.has(x.n), only: x.only || undefined, op: x.op?.length ? x.op : undefined, ck: x.ck || undefined, al: x.al || undefined });
  const cats = m.cats.map((c) => [c, m.items.filter((x) => x.cat === c && !x.only).map(dish)]).filter((c: any) => c[1].length);
  const extra = m.items.filter((x) => x.only).map(dish);   // dishes only offered inside a deal
  const dow = ukParts(Date.now()).dow;
  const deals = m.deals.filter((D) => !D.days?.length || D.days.includes(dow));
  const addons = Object.fromEntries(Object.entries(m.addons).map(([k, v]) => [k, { ...v, out: m.out.has(k) }]));
  let why = "";
  if (!m.items.length) why = "Online ordering opens soon. Please call us to order.";
  else if (!cfg.on) why = cfg.msg || "We're not taking online orders right now. Please call us to order.";
  else if (!card && !cash) why = "Online ordering opens soon. Please call us to order.";
  else if (sl.why === "closed") why = "We're closed today. You can see the menu and order on a day we're open.";
  else if (sl.why === "early") why = `Online orders open at ${t12(cfg.from)} today, for collection from ${t12(sl0(cfg))}. You can look at the menu now.`;
  else if (sl.why === "late") why = "We've stopped taking online orders for today.";
  else if (sl.slots.every((x) => x.full)) why = "All of today's collection times are full. Please call us.";
  return json({ ok: true, open: !why, why, cats, extra, addons, halves: m.halves, deals, offers: m.offers, done: m.done, alg: m.alg, slots: sl.slots, card, cash, cap: cfg.cap, tko: cfg.tko, loy: cfg.loy, loyEv: cfg.loyEv, app: appCfg(appDoc), bot: env("TURNSTILE_SITE_KEY") || "" });
}

async function order(b: Doc, ip: string) {
  // bots: a hidden field people never see, and a form filled in faster than a person could
  if (s(b.web, 100)) return json({ ok: true, id: "x" + crypto.randomUUID().slice(0, 8), code: true });
  if (!(+b.ms > 4000)) return fail("Please check your order and try again.");
  if (!(await botOk(s(b.bot, 2048), ip))) return fail("Please tick the box to show you're not a robot.");
  const cfg = await loadCfg();
  if (!cfg.on) return fail(cfg.msg || "We're not taking online orders right now. Please call us.");
  // flood limits: per device, per phone number, and in total
  if ((await countSince(["ip", ip], Date.now() - 3600e3)) >= 10) return fail("Too many orders from this device. Please call us.", 429);
  if ((await countSince(null, Date.now() - 3600e3)) >= 120) return fail("We're very busy right now. Please call us to order.", 429);

  const name = s(b.name, 40), phone = s(b.phone, 30), note = s(b.note, 160), pay = b.pay === "cash" ? "cash" : "card", email = s(b.email, 80);
  const digits = phone.replace(/\D/g, "");
  if (name.length < 2) return fail("Please add your name.");
  if (digits.length < 10) return fail("Please add a phone number we can call.");
  if ((await countSince(["digits", digits], Date.now() - 864e5)) >= 8) return fail("Too many orders for this phone number today. Please call us.", 429);

  const sl = await slotsFor(cfg);
  const pat = s(b.pat, 5);
  const slot = sl.slots.find((x) => x.t === pat);
  if (sl.why === "early") return fail(`Online orders open at ${t12(cfg.from)}. Please come back then.`);
  if (!slot) return fail("Please pick a collection time.");
  if (slot.full) return fail(`${pat} is now full. Please pick another time.`);

  const m = await loadMenu();
  if (!Array.isArray(b.lines) || !b.lines.length) return fail("Your basket is empty.");
  if (b.lines.length > 40) return fail("That's a big order. Please call us.");
  const items: TI[] = [], labels: string[] = [];
  try {
    const dow = ukParts(Date.now()).dow, patMin = tMin(pat);
    for (const raw of b.lines) { const e = expand(raw, m, dow, patMin); items.push(...e.items); labels.push(`${e.items[0].q}× ${e.label}`); }
  } catch (e) { if (e instanceof Bad) return fail(e.message); throw e; }
  const sum = price(items, cfg.tko);
  if (sum.total < 1) return fail("Please add something to your basket.");

  if (pay === "card") {
    if (!cfg.card || !env("STRIPE_SECRET_KEY")) return fail("Card payment isn't available right now.");
    if (sum.total > cfg.cap) return fail(`Online card orders can be up to £${cfg.cap}. For bigger orders, please call us.`);
  } else {
    if (!cfg.cash || !twilioOn()) return fail("Cash on collection isn't available right now.");
  }
  let mobile = "";
  if (pay === "cash") { mobile = ukMobile(phone); if (!mobile) return fail("For cash on collection we text you a code, so please use a UK mobile number (07…)."); }

  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const o: Doc = { status: pay === "card" ? "pay" : "code", pay, name, phone, digits, mobile, note, email, items, labels, pat, date: ymd(ukParts(Date.now())), ...sum, tko: cfg.tko, ip, at: Date.now(), tries: 0, sends: 1 };
  if (pay === "card") {
    const list = labels.join(", ");
    const ses = await stripe("checkout/sessions", {
      mode: "payment", locale: "en-GB", client_reference_id: id, "metadata[order]": id,
      success_url: SITE + "takeaway.html?order=" + id, cancel_url: SITE + "takeaway.html?cancelled=" + id,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      "line_items[0][quantity]": 1, "line_items[0][price_data][currency]": "gbp", "line_items[0][price_data][unit_amount]": Math.round(sum.total * 100),
      "line_items[0][price_data][product_data][name]": `Takeaway for collection at ${pat}`,
      "line_items[0][price_data][product_data][description]": (list + (sum.disc ? ` (includes ${cfg.tko}% takeaway discount)` : "")).slice(0, 480),
      "payment_intent_data[description]": `Trattoria 57 takeaway · ${name} · collect ${pat}`, "payment_intent_data[metadata][order]": id,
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
  const cfg = await loadCfg();
  if (!cfg.loy) return fail("Loyalty cards aren't available right now.");
  const apple = b.apple ? await appleSub(s(b.apple, 4000)) : "";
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
  const { count } = await sb.from("t57_docs").select("id", { count: "exact", head: true }).eq("coll", "loyalty").filter("data->>ip", "eq", ip).gt("updated_at", new Date(Date.now() - 3600e3).toISOString());
  if ((count ?? 0) >= 5) return fail("Too many cards from this device. Please try again later.", 429);
  for (let i = 0; i < 6; i++) {
    const code = newCode();
    if (await claim("loyalty", code, { code, name, phone, ph, ip, created: Date.now(), uses: 0, ...(apple ? { apple } : {}) })) return json({ ok: true, card: { code, name, pct: cfg.loy } });
  }
  return fail("Something went wrong. Please try again.", 500);
}

const pub = (o: Doc | null) => o && { status: o.status, pno: o.pno || 0, pat: o.pat, total: o.total, pay: o.pay, name: o.name, ...(o.stage ? { stage: o.stage } : {}) };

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
    const n = await pushTo({ order: t.webId, ph: normPh(o.phone) }, `Your order #${o.pno} is ready`, o.pay === "card" ? "It's paid. Give your number when you collect." : `Please bring £${(+o.total || 0).toFixed(2)} in cash. Give your number when you collect.`, { url: `/order/${t.webId}` });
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
  if (o.status === "pay" && o.session && env("STRIPE_SECRET_KEY")) {
    try {
      const ses = await stripe("checkout/sessions/" + encodeURIComponent(o.session));
      if (ses.payment_status === "paid") o = await place(id, { pay: "card", pi: ses.payment_intent || "", paidVia: "check", email: s(ses.customer_details?.email, 80) });
      else if (ses.status === "expired") { o = { ...o, status: "expired" }; await putDoc("weborders", id, o); }
    } catch (_) { /* try again on the next poll */ }
  }
  if (o && o.status === "placed") o = { ...o, stage: (await stageOf(o).catch(() => "")) || o.stage || "" };
  return json({ ok: true, order: pub(o) });
}

async function webhook(req: Request) {
  const body = await req.text(), sig = req.headers.get("stripe-signature") || "", secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret) return new Response("no webhook secret set", { status: 500 });
  const parts = Object.fromEntries(sig.split(",").map((x) => x.split("=", 2)).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
  const v1s = sig.split(",").filter((x) => x.startsWith("v1=")).map((x) => x.slice(3));
  const t = +parts.t;
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) return new Response("old or missing timestamp", { status: 400 });
  const want = await hmacHex(secret, `${t}.${body}`);
  if (!v1s.some((v) => sameStr(v, want))) return new Response("bad signature", { status: 400 });
  const ev = JSON.parse(body);
  const ses = ev?.data?.object || {};
  const id = s(ses.client_reference_id || ses.metadata?.order, 40);
  if (!id) return new Response("ok");
  if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && ses.payment_status === "paid") {
    await place(id, { pay: "card", pi: ses.payment_intent || "", paidVia: "webhook", email: s(ses.customer_details?.email, 80) });
  } else if (ev.type === "checkout.session.expired") {
    const o = await getDoc("weborders", id);
    if (o && o.status === "pay") await putDoc("weborders", id, { ...o, status: "expired" });
  }
  return new Response("ok");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (req.headers.get("stripe-signature")) return await webhook(req);
    const u = new URL(req.url);
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 60);
    if (req.method === "GET") {
      const a = u.searchParams.get("a");
      if (a === "menu") return await menu();
      if (a === "status") return await status(s(u.searchParams.get("id"), 40));
      return fail("unknown", 404);
    }
    const raw = await req.text();
    if (raw.length > 20000) return fail("Too big.");
    const b = JSON.parse(raw || "{}");
    if (b.a === "order") return await order(b, ip);
    if (b.a === "verify") return await verify(b);
    if (b.a === "resend") return await resend(b);
    if (b.a === "card") return await loyaltyCard(b, ip);
    if (b.a === "push") return await pushReg(b, ip);
    if (b.a === "tkt") return json({ ok: true, ...(await ticketPush(s(b.id, 40))) });
    if (b.a === "out") return json({ ok: true, ...(await blastPush(s(b.id, 40))) });
    if (b.a === "req") return json({ ok: true, ...(await appRequestMail(mailDeps, s(b.id, 30))) });
    if (b.a === "bk") return json({ ok: true, ...(await bookingMail(mailDeps, s(b.d, 10))) });
    if (b.a === "enq") return json({ ok: true, ...(await enquiryMail(mailDeps, s(b.id, 30))) });
    return fail("unknown", 404);
  } catch (e) {
    console.error(e);
    return fail("Something went wrong. Please try again, or call us.", 500);
  }
});
