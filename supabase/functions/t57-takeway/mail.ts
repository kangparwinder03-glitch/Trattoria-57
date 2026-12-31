// Trattoria 57 — automatic emails (Resend, free up to 3,000 a month).
//
// Website and app bookings go on the till already confirmed (Dec 2026), so the customer gets one email straight away:
// "Your booking has been confirmed", or "Your booking has been cancelled" if staff cancel it later.
// A till booking left as Pending gets "We've got your booking", then "Your booking has been confirmed" when staff tap Confirmed.
// The owner (⭐ Manager → Settings → Owner email on the till) gets an alert for each new website booking.
// Website takeaway orders: the customer gets their order with the collection time (card orders: the email they gave Stripe).
//
// Bookings: the database calls this function (POST {a:"bk", d:"YYYY-MM-DD"}) every time that day's floor plan changes and
// it holds a website booking (see supabase/web-bookings.sql). This looks at the plan and sends only what hasn't been sent:
// each email is recorded once in t57_docs (coll "mailed") before it goes, so nothing is ever sent twice, and calling it
// again (by anyone) does nothing new. Bookings staff make on the till get the same customer emails when they have the
// customer's email (no owner alert); walk-ins never do.
//
// Secret: RESEND_API_KEY (Supabase → Edge Functions → Secrets). Missing → nothing is sent, but bookings are still
// recorded as seen, so adding the key later doesn't send a flood of old "we've got your booking" emails.
// The domain trattoria57.co.uk must be verified in Resend (3 DNS records in GoDaddy).

import { JANUARY_MENU_JPG } from "./january-menu.ts";
import { LOGO_PNG } from "./logo.ts";

type Doc = Record<string, any>;
export type MailDeps = {
  env: (k: string) => string;
  getDoc: (coll: string, id: string) => Promise<Doc | null>;
  claim: (coll: string, id: string, data: Doc) => Promise<boolean>;
  today: () => string;        // UK date YYYY-MM-DD
  // was this booking sent from the website in the last few hours? (coll "webbook", written by t57_web_book)
  justBooked: (date: string, time: string, digits: string) => Promise<boolean>;
  // a push notification to the customer app on that phone number (0 = no app registered)
  push?: (phone: string, title: string, body: string, data?: Doc) => Promise<number>;
  // a phone booking of 11 or more made on the till (no party enquiry): the "Pay the deposit" link for it ("" = none)
  tillDep?: (date: string, b: Doc) => Promise<string>;
  // a text message to a UK mobile (false = texts aren't set up, or it didn't go)
  text?: (phone: string, body: string) => Promise<boolean>;
  // the "Pay the deposit" link for a confirmed large party enquiry ("" = card payments aren't set up)
  depLink?: (id: string) => Promise<string>;
};

const R = { name: "Trattoria 57", addr: "55/57 Gisburn Road, Barnoldswick, BB18 5HB", tel: "01282 816554", site: "https://trattoria57.co.uk" };
const FROM = "Trattoria 57 <bookings@trattoria57.co.uk>";
const pad = (n: number) => String(n).padStart(2, "0");
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const okEmail = (e: unknown) => typeof e === "string" && e.length <= 80 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(e.trim());
const t12 = (t: string) => { if (!/^\d\d:\d\d$/.test(t || "")) return t || ""; if (t === "12:00") return "12 noon"; let [h, m] = t.split(":").map(Number); const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return h + (m ? ":" + pad(m) : "") + ap; };
const longDate = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); };
const guests = (n: number) => `${n} ${n === 1 ? "guest" : "guests"}`;
const shortDay = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }); };

// Booking references (Dec 2026): the link in emails and texts opens a page on the website that opens the app on this
// booking, or sends them to the App Store first. Pre-ordering food is in the app only.
// Not offered to customers yet (owner, 12 Dec 2026): pre-ordering waits until the app is on the App Store taking card
// payments. Until then emails show only the reference and no text is sent. Set to true to switch it all back on.
export const PRE_PUBLIC = false;
export const preLink = (ref: string) => `${R.site}/preorder.html?ref=${encodeURIComponent(ref)}`;
export function bookingText(b: Doc, date: string) {
  const f0 = String(b.guests?.[0]?.name || "").trim().split(/\s+/)[0] || "", f = f0 ? " " + f0.charAt(0).toUpperCase() + f0.slice(1) : "";
  return `Trattoria 57: thanks${f}! Your booking for ${+b.size || 0} on ${shortDay(date)} at ${t12(b.time)}. Ref ${b.ref}. ` +
    `Pre-order your food in our app: ${preLink(b.ref)}`;
}
// Pre-order link in booking emails (Dec 2026): every online booking's emails show its reference and a "Pre-order your food"
// button to the website's pre-order page (preorder.html?ref=…). Texts stay off until PRE_PUBLIC is switched on.
export const PRE_EMAIL = true;
// big: a group of 11 or more, who must pre-order (red button). Smaller tables: an optional, softer line and a plain link (owner, 30 Dec 2026).
const refRows = (b: Doc, big = false) => !b.ref ? [] : !PRE_PUBLIC ? (!PRE_EMAIL ? [box([["Booking reference", String(b.ref)]])] : !big ? [
  box([["Booking reference", String(b.ref)]]),
  p(`<b>Want to order ahead?</b> It's optional, but you can choose your food before you arrive and pay at the table as usual. You can do this up to an hour before your booking.`),
  p(`<a href="${preLink(b.ref)}" style="color:#b3261e">Pre-order if you'd like to</a>`),
] : [
  box([["Booking reference", String(b.ref)]]),
  p(`<b>Pre-order your food</b> online, so it's ready to go when you arrive. You pay at the table as usual. Use the button, or type your reference <b>${esc(b.ref)}</b> on our website's pre-order page, up to an hour before your booking.`),
  p(`<a href="${preLink(b.ref)}" style="display:inline-block;background:#b3261e;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px">Pre-order your food</a>`),
]) : [
  box([["Booking reference", String(b.ref)]]),
  p(`<b>Pre-order your food</b> in the Trattoria 57 app, so it's ready to go when you arrive. Open the app, tap <b>Book</b>, then <b>Pre-order food</b> and type <b>${esc(b.ref)}</b>.`),
  p(`<a href="${preLink(b.ref)}" style="display:inline-block;background:#b3261e;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px">Pre-order in the app</a>`),
];

// a plain, warm email in the restaurant's cream and red
function page(title: string, rows: string[], foot = "") {
  return `<!doctype html><html><body style="margin:0;background:#f6efe2;font-family:Georgia,'Times New Roman',serif;color:#2b2420">
<div style="max-width:520px;margin:0 auto;padding:28px 20px">
<div style="text-align:center;letter-spacing:4px;font-size:22px;color:#2b2420">TRATTORIA <span style="color:#b3261e">57</span></div>
<div style="background:#fffaf1;border:1px solid #e6dccb;border-radius:10px;padding:22px 20px;margin-top:16px">
<h1 style="font-size:21px;margin:0 0 12px;font-weight:normal">${esc(title)}</h1>
${rows.join("\n")}
</div>
<p style="font-size:13px;color:#6b6058;text-align:center;line-height:1.5;margin-top:16px">${foot ? foot + "<br>" : ""}${esc(R.name)} · ${esc(R.addr)}<br>
<a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${esc(R.tel)}</a> · <a href="${R.site}" style="color:#b3261e">trattoria57.co.uk</a></p>
</div></body></html>`;
}
const p = (html: string) => `<p style="font-size:16px;line-height:1.5;margin:0 0 10px">${html}</p>`;
const box = (lines: [string, string][]) =>
  `<table style="width:100%;border-collapse:collapse;margin:6px 0 12px;font-size:15px">${lines.filter(([, v]) => v).map(([k, v]) =>
    `<tr><td style="padding:5px 8px 5px 0;color:#6b6058;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:5px 0">${esc(v)}</td></tr>`).join("")}</table>`;
const textOf = (html: string) => html.replace(/<br>/g, "\n").replace(/<\/(p|tr|h1|div|li)>/g, "\n").replace(/<\/td><td[^>]*>/g, ": ").replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n\s*\n+/g, "\n\n").trim();

export async function send(deps: MailDeps, m: { to: string; subject: string; html: string; reply?: string; attachments?: { filename: string; content: string; content_id?: string }[] }) {
  const key = deps.env("RESEND_API_KEY");
  if (!key || !okEmail(m.to)) return false;
  const body: Doc = { from: FROM, to: [m.to.trim()], subject: m.subject, html: m.html, text: textOf(m.html) };
  if (okEmail(m.reply)) body.reply_to = m.reply!.trim();
  if (m.attachments?.length) body.attachments = m.attachments;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) console.error("resend", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error("resend", e); return false; }
}

// ---------- the reduced menu, 8 to 11 January 2027 ----------
// Every booking on these days with an email address (website, app or till) gets this once, with the owner's menu picture.
// One email per customer per day, so moving a booking to another time that day doesn't send it again.
export const REDUCED = { from: "2027-01-08", to: "2027-01-11" };
export function reducedMenuMail(date: string, time: string, first: string) {
  const tel = `<a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a>`;
  return {
    subject: "Your booking at Trattoria 57: our January menu",
    html: page("Our January menu", [
      p(`Hi ${esc(first)},`),
      p(`Thank you for booking with us on ${esc(longDate(date))} at ${esc(t12(time))}. We're looking forward to seeing you.`),
      p("We wanted to let you know that we'll be serving a reduced menu from Friday 8 to Monday 11 January. All our starters, pizzas, sides and children's meals will be available, along with a selection of pasta dishes. The full January menu is in the photo below."),
      p(`If this causes any problems, please get in touch by replying to this email or calling ${tel}.`),
      p("Kind regards,<br>Trattoria 57"),
      `<img src="cid:january-menu" alt="Our January menu, Friday 8 to Monday 11 January: all starters, pizzas, sides and children's meals, and a selection of pasta" width="478" style="display:block;width:100%;height:auto;border-radius:8px;margin-top:14px">`,
    ]),
    attachments: [{ filename: "january-menu.jpg", content: JANUARY_MENU_JPG, content_id: "january-menu" }],
  };
}

// ---------- bookings ----------
type Bk = { key: string; b: Doc; active: boolean; table: string };

// The floor plan saves each booking under the table's position in the till's list of tables (1 to 30), not under the
// number written on the table: 1-9 are bar tables B1-B9, 10 is table 4A, 12 is table 3 (renumbered 13 Dec 2026), 20 is table 10A, and so on.
// Emails must show the table's real name, the same way the till does. Same order as PLAN in docs/index.html.
const TABLES = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "4A", "4B", "3", "2", "1", "5", "6", "7", "8", "9",
  "10A", "10B", "11A", "11B", "12", "13", "Extra 1", "Extra 2", "Extra 3", "Extra 4", "Extra 5"];
const PAIRS: [number, number, string][] = [[10, 11, "4"], [20, 21, "10"], [22, 23, "11"]];   // two halves of one table
const oneName = (id: number) => { const n = TABLES[id - 1]; return !n ? "" : n.startsWith("Extra") ? "Extra table " + n.slice(6) : n.startsWith("B") ? "Bar " + n.slice(1) : n; };
// the name of the table (or joined tables) a booking sits on, as the till shows it: "Table 2", "Table 10", "Tables 3 + 4"
export function tableName(plan: Doc | null, key: string, own?: unknown): string {   // own: the tables a later booking is for
  if (!/^\d{1,2}$/.test(key)) return key;                        // already a name (finished bookings keep the till's label)
  const id = +key;
  if (!TABLES[id - 1]) return "";
  const groups: number[][] = Array.isArray(plan?.groups) ? plan!.groups : PAIRS.map(([a, b]) => [a, b]);
  const g = (Array.isArray(own) && own.length ? own : groups.find((x) => Array.isArray(x) && x.map(Number).includes(id)) || [id]).map(Number).filter((i) => TABLES[i - 1]).sort((a, b) => a - b);
  const out: string[] = [], used = new Set<number>();
  for (const i of g) {
    if (used.has(i)) continue;
    const pr = PAIRS.find(([a, b]) => (a === i || b === i) && g.includes(a) && g.includes(b));
    if (pr) { used.add(pr[0]); used.add(pr[1]); out.push(pr[2]); } else { used.add(i); out.push(oneName(i)); }
  }
  if (out.length === 1) return /^\d/.test(out[0]) ? "Table " + out[0] : out[0];
  return "Tables " + out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(" + ");
}
const digitsOf = (b: Doc) => String(b?.guests?.[0]?.phone || "").replace(/\D/g, "");

// every booking on that day's plan that we may email (or text) about, as the tablets see it (bookings + "b:" changes, later "q:",
// finished "done"/"d:"): website bookings, and bookings staff made on the till with the customer's email or, with a
// booking reference, their phone number (not walk-ins)
export function webBookings(plan: Doc | null): Bk[] {
  if (!plan || typeof plan !== "object") return [];
  const on: Record<string, Doc> = {}, later: Record<string, Doc> = {};
  if (plan.bookings && typeof plan.bookings === "object") for (const k in plan.bookings) on[k] = plan.bookings[k];
  for (const k in plan) {
    if (k.startsWith("b:")) { if (plan[k] && typeof plan[k] === "object") on[k.slice(2)] = plan[k]; else delete on[k.slice(2)]; }
    else if (k.startsWith("q:")) { if (plan[k] && typeof plan[k] === "object") later[k.slice(2)] = plan[k]; else delete later[k.slice(2)]; }
  }
  const done = (Array.isArray(plan.done) ? plan.done : []).concat(Object.keys(plan).filter((k) => k.startsWith("d:")).map((k) => plan[k]));
  const out: Bk[] = [];
  const add = (b: Doc, active: boolean, table: string) => {
    if (!b || typeof b !== "object" || b.walkin || !/^\d\d:\d\d$/.test(b.time || "")) return;
    const d = digitsOf(b), em = okEmail(b.email) ? String(b.email).trim().toLowerCase() : "";
    if (b.web ? d.length < 10 : !em && !(b.ref && d.length >= 10)) return;   // till bookings: an email, or a reference and a phone to text
    const who = d.length >= 10 ? d : "e" + em.replace(/[^a-z0-9]/g, "").slice(0, 40);
    out.push({ key: who + "-" + b.time.replace(":", ""), b, active, table });
  };
  for (const k in on) add(on[k], true, tableName(plan, k));
  for (const k in later) add(later[k], true, tableName(plan, String(later[k]?.table || ""), later[k]?.tb));
  for (const b of done) add(b, false, String(b?.label || ""));
  return out;
}

export async function bookingMail(deps: MailDeps, date: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < deps.today()) return { sent: 0 };
  const [plan, main] = await Promise.all([deps.getDoc("plan23", date), deps.getDoc("settings", "main")]);
  const owner = okEmail(main?.ownerEmail) ? String(main!.ownerEmail).trim() : "";
  const list = webBookings(plan);
  // what each booking is now: a booking still on the plan wins over a finished copy of it
  const now = new Map<string, Bk>();
  for (const x of list) { const cur = now.get(x.key); if (!cur || (x.active && !cur.active)) now.set(x.key, x); }
  const live = !!deps.env("RESEND_API_KEY");
  let sent = 0;
  // record first (only one caller wins), then send
  const once = async (key: string, kind: string, extra: Doc = {}) => deps.claim("mailed", `bk-${date}-${key}-${kind}`, { date, key, kind, at: Date.now(), live, ...extra });
  const had = async (key: string, kind: string) => !!(await deps.getDoc("mailed", `bk-${date}-${key}-${kind}`));
  // the first time this day is looked at, bookings already on it are only recorded (no emails for bookings made before
  // emails were switched on); a booking staff add after that is new. Website bookings: new if sent in the last few hours.
  const baseline = await deps.claim("mailed", `bk-${date}-init`, { date, at: Date.now() });

  for (const [key, x] of now) {
    const b = x.b, st = b.status || "pending", name = String(b.guests?.[0]?.name || "").trim(), first0 = name.split(/\s+/)[0] || "there", first = first0.charAt(0).toUpperCase() + first0.slice(1);
    const email = okEmail(b.email) ? String(b.email).trim() : "";
    const when = `${longDate(date)} at ${t12(b.time)}`;
    const details = box([["When", when], ["Party", guests(+b.size || 0)], ["Name", name]]);
    const reduced = async () => {
      if (!live || !email || date < REDUCED.from || date > REDUCED.to || !(await once(key.replace(/-\d{4}$/, ""), "reduced"))) return;
      if (await send(deps, { to: email, reply: owner, ...reducedMenuMail(date, b.time, first) })) sent++;
    };
    // a large party given a table from a confirmed enquiry: the enquiry already sent "We've got your enquiry" and "Your table
    // is confirmed" (with the deposit and pre-order buttons), so no second confirmation and no owner alert here. Recorded as
    // told, so a later cancellation on the floor plan still emails them. (Older ones: the till's "Large party (confirmed)" note.)
    if ((b.enq || /^Large party \(confirmed\)/.test(String(b.notes || ""))) && x.active && st !== "cancelled" && st !== "noshow") {
      await once(key, "new", { fresh: false, enq: true });
      await once(key, "ok", { enq: true });
      await reduced();
      continue;
    }
    if (x.active && st !== "cancelled" && st !== "noshow") {
      // new booking: tell the customer we've got it, and the owner too for a website booking
      // (a till booking with a reference: new if the reference was given out in the last few hours)
      const fresh = !(await had(key, "new")) && (b.web ? await deps.justBooked(date, b.time, digitsOf(b))
        : b.ref ? Date.now() - (+(await deps.getDoc("bkref", String(b.ref)))?.at || 0) < 6 * 3600e3 : !baseline);
      const won = await once(key, "new", { fresh });
      // an old booking seen for the first time: if it's already confirmed, don't send "confirmed" for it now
      if (won && !fresh && st === "confirmed") await once(key, "ok", { quiet: true });
      if (won && fresh) {
        // the booking reference and the app link by text: phone and website bookings (an app booking is already in the app)
        if (PRE_PUBLIC && b.ref && !b.app && deps.text && digitsOf(b).length >= 10 && (await once(key, "sms"))) await deps.text(String(b.guests?.[0]?.phone || ""), bookingText(b, date)).catch(() => false);
        if (live && owner && b.web) {
          await send(deps, {
            to: owner, reply: email, subject: `New website booking: ${name || "Guest"}, ${guests(+b.size || 0)}, ${longDate(date)} ${t12(b.time)}`,
            html: page("New booking from the website", [
              box([["When", when], ["Party", guests(+b.size || 0)], ["Name", name], ["Phone", String(b.guests?.[0]?.phone || "")], ["Email", email],
                ["Table", x.table], ["Notes", String(b.notes || "").replace(/^Website:?\s*/, "")]]),
              p(st === "confirmed" ? "It's already marked Confirmed on the till." : "It's on the till as <b>Pending</b>. Tap <b>Confirmed</b> on the booking and the customer gets an email by themselves."),
            ]),
          }) && sent++;
        }
        if (live && email && st !== "confirmed") {
          await send(deps, {
            to: email, reply: owner, subject: `We've got your booking at Trattoria 57, ${longDate(date)}`,
            html: page(`Grazie, ${first}!`, [
              p("We've received your booking request:"), details,
              p("It isn't confirmed yet. We'll email you again as soon as we've confirmed your table, usually within a few hours."),
              ...refRows(b, depositAmount(main, +b.size || 0) > 0),
              p(`Need to change anything? Call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a> or reply to this email.`),
            ]),
          }) && sent++;
        }
      }
      if (st === "confirmed" && email && (await once(key, "ok"))) {
        // a group of 11 or more booked on the till (phone): the deposit link and "a pre-order is required", like an online party
        const pp = depositAmount(main, +b.size || 0), big = pp > 0;
        const link = big && !b.dep && live && deps.tillDep ? await deps.tillDep(date, b).catch(() => "") : "";
        if (live) await send(deps, {
          to: email, reply: owner, subject: `Your booking has been confirmed: ${longDate(date)} at ${t12(b.time)}`,
          html: page(`Your booking has been confirmed, ${first}`, [
            p("We look forward to seeing you:"), details,
            ...(link ? depRows(pp, +b.size || 0, link) : []),
            ...(big && !b.pre ? [p(`<b>A pre-order of your food is also required</b> for groups of ${depositFrom(main)} or more.`)] : []),
            ...(b.pre ? [] : refRows(b, big)),
            p("Please tell us about any allergies when you arrive. If your plans change, please call us so we can give the table to someone else."),
            p(`Need to change anything? Call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a> or reply to this email.`),
          ]),
        }) && sent++;
      }
      // the app: "Your table is confirmed" as a notification too (website/app bookings that we told about in the first place)
      if (st === "confirmed" && b.web && deps.push && (await deps.getDoc("mailed", `bk-${date}-${key}-new`))?.fresh && (await once(key, "pok"))) {
        await deps.push(String(b.guests?.[0]?.phone || ""), "Your booking has been confirmed", `${guests(+b.size || 0)}, ${when}. See you then!`, { url: "/book" }).catch(() => 0);
      }
      await reduced();
    } else if (!x.active && st === "cancelled" && b.web && deps.push && (await deps.getDoc("mailed", `bk-${date}-${key}-new`))?.fresh && !(await had(key, "pno")) && (await once(key, "pno"))) {
      await deps.push(String(b.guests?.[0]?.phone || ""), "Your booking has been cancelled", `${guests(+b.size || 0)}, ${when}. Please call us if this is a mistake.`, { url: "/book" }).catch(() => 0);
    }
    if (!x.active && st === "cancelled" && email && ((await deps.getDoc("mailed", `bk-${date}-${key}-new`))?.fresh || ((await deps.getDoc("mailed", `bk-${date}-${key}-ok`)) && !(await deps.getDoc("mailed", `bk-${date}-${key}-ok`))?.quiet)) && (await once(key, "cancel"))) {
      // only when we told them about the booking in the first place
      if (live) await send(deps, {
        to: email, reply: owner, subject: `Your booking at Trattoria 57 has been cancelled`,
        html: page(`Your booking has been cancelled`, [
          p(`Hi ${esc(first)}, your booking for ${esc(guests(+b.size || 0))} on <b>${esc(when)}</b> has been cancelled.`),
          p(`If this is a mistake, or you'd like another time, please call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a> or book again at <a href="${R.site}/#book" style="color:#b3261e">trattoria57.co.uk</a>.`),
        ]),
      }) && sent++;
    }
  }
  // for the Supabase function logs: counts only, no names or addresses
  console.log("booking mail", date, JSON.stringify({ bookings: now.size, key: live, owner: !!owner, first: baseline, sent }));
  return { sent };
}

// ---------- takeaway ----------
// Large party enquiries (7 to 20 guests, see t57_web_enquiry in supabase/web-bookings.sql). The database calls this
// (POST {a:"enq", id}) when one is sent and when staff press Confirm or Decline on the till. Each email goes once:
//   sent      → the owner gets the details to call back; the customer gets "We've got your enquiry" (not confirmed yet)
//   confirmed → the customer gets "Your table is confirmed" (only ever after a person pressed Confirm on the till)
//   declined  → the customer gets "Sorry, we can't fit you in"
// The deposit policy (till → Settings, "depositPolicy") goes in the customer's emails when one is set. The confirmed email
// carries a "Pay the deposit" button instead (£10 a person for 11 or more) (Dec 2026, see depositAmount), when card payments are set up.
export async function enquiryMail(deps: MailDeps, id: string) {
  if (!/^\d{8}-\d{6}-[0-9a-f]{6}$/.test(id)) return { sent: 0 };
  const [q, main] = await Promise.all([deps.getDoc("webbook", id), deps.getDoc("settings", "main")]);
  if (!q || !q.enq || !["enquiry", "confirmed", "declined"].includes(q.status)) return { sent: 0 };
  const live = !!deps.env("RESEND_API_KEY");
  const owner = okEmail(main?.ownerEmail) ? String(main!.ownerEmail).trim() : "";
  const email = okEmail(q.email) ? String(q.email).trim() : "";
  const name = String(q.name || "").trim(), first0 = name.split(/\s+/)[0] || "there", first = first0.charAt(0).toUpperCase() + first0.slice(1);
  const date = String(q.date || ""), when = `${longDate(date)} at ${t12(String(q.time))}`, party = guests(+q.size || 0);
  const deposit = typeof main?.depositPolicy === "string" ? main.depositPolicy.trim().slice(0, 600) : "";
  const depo = deposit ? [p(`<b>Deposit:</b> ${esc(deposit)}`)] : [];
  // the online deposit (till → Settings, "depOnline", £10 a person for parties of "depFrom" = 11 or more unless changed, 0 = off): the
  // confirmed email carries a "Pay the £120 deposit" button (Stripe) for 12 guests. Paid → it comes off the bill on the night. Shown instead of the policy text.
  const tel = `<a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a>`;
  const depPP = depositAmount(main, +q.size || 0), depAmt = depPP * (+q.size || 0), link = depAmt && !q.dep && q.status === "confirmed" && deps.depLink ? await deps.depLink(id) : "";
  const payDep = link ? depRows(depPP, +q.size || 0, link) : depo;
  // groups of 11 or more pre-order their food too: a link to the website's pre-order page, filled in with the name, day and
  // phone (they get a booking reference only once staff give them a table, so it finds the booking by name)
  const ph4 = String(q.phone || "").replace(/\D/g, "").slice(-4);
  const preUrl = `${R.site}/preorder.html?name=${encodeURIComponent(name)}&date=${encodeURIComponent(date)}&ph=${ph4}`;
  const preRow = depPP ? [
    p(`<b>A pre-order of your food is also required</b> for groups of ${depositFrom(main)} or more. You can do it online, with the name, day and phone number on your booking:`),
    p(`<a href="${esc(preUrl)}" style="display:inline-block;background:#2b2420;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:16px">Pre-order your food</a>`),
  ] : [];
  const details = box([["When", when], ["Party", party], ["Name", name]]);
  const once = (kind: string) => deps.claim("mailed", `enq-${id}-${kind}`, { kind: "enq-" + kind, at: Date.now(), live });
  let sent = 0;
  // the enquiry itself: only one sent in the last hour (an old one seen late sends nothing)
  if (Date.now() - (+q.at || 0) < 3600_000 && (await once("new"))) {
    if (live && owner) {
      await send(deps, {
        to: owner, reply: email, subject: `Large party enquiry: ${name || "Guest"}, ${party}, ${longDate(date)} ${t12(String(q.time))}`,
        html: page("Large party enquiry", [
          box([["When", when], ["Party", party], ["Name", name], ["Phone", String(q.phone || "")], ["Email", email],
            ["Notes", String(q.notes || "")], ["From", q.from === "app" ? "The app" : "The website"]]),
          p("This is <b>not confirmed and not on the floor plan</b>. Please call them, then press <b>Confirm</b> or <b>Decline</b> under the orange <b>Party enquiries</b> button on the till, and put the party on the floor plan."),
        ]),
      }) && sent++;
    }
    if (live && email && q.status === "enquiry") {
      await send(deps, {
        to: email, reply: owner, subject: `We've got your enquiry for ${party} at Trattoria 57`,
        html: page(`Grazie, ${first}!`, [
          p("We've received your enquiry for a larger table:"), details,
          p("<b>This isn't a confirmed booking yet.</b> We'll get in contact with you."),
          ...(depPP ? [p(`<b>Deposit:</b> for parties of ${depositFrom(main)} or more we ask for £${depPP} per person, so <b>£${depPP * (+q.size || 0)} for ${party}</b>. It's taken off your bill at the end of your meal, and refundable if you cancel at least 48 hours before. A pre-order of your food is also required, and we'll get in contact with you about it.`)] : depo),
          p(`Questions? Call us on ${tel} or reply to this email.`),
        ]),
      }) && sent++;
    }
  }
  if (q.status === "confirmed" && deps.push && date >= deps.today() && (await once("pok"))) {
    await deps.push(String(q.phone || ""), "Your table is confirmed", `${party}, ${when}. See you then!`, { url: "/book" }).catch(() => 0);
  }
  if (q.status === "declined" && deps.push && date >= deps.today() && (await once("pno"))) {
    await deps.push(String(q.phone || ""), "About your enquiry", `Sorry, we can't fit ${party} in on ${when}. Please call us to find another time.`, { url: "/book" }).catch(() => 0);
  }
  if (q.status === "confirmed" && email && date >= deps.today() && (await once("ok"))) {
    if (live) await send(deps, {
      to: email, reply: owner, subject: `Your table is confirmed: ${party}, ${when}`,
      html: page(`Your table is confirmed, ${first}`, [
        p("We look forward to seeing you all:"), details, ...payDep, ...preRow,
        p("Please tell us about any allergies when you arrive. If your numbers or plans change, please call us."),
      ]),
    }) && sent++;
  }
  if (q.status === "declined" && email && date >= deps.today() && (await once("no"))) {
    if (live) await send(deps, {
      to: email, reply: owner, subject: `About your enquiry at Trattoria 57`,
      html: page(`Sorry, ${first}`, [
        p(`We're sorry, we can't fit a party of ${esc(party)} in on <b>${esc(when)}</b>.`),
        p(`Please call us on ${tel} and we'll try to find another time.`),
      ]),
    }) && sent++;
  }
  console.log("enquiry mail", JSON.stringify({ status: q.status, key: live, owner: !!owner, email: !!email, sent }));
  return { sent };
}

// A reminder to a large party that still owes its deposit and/or its pre-order (31 Dec 2026, sent by hand: see remind in index.ts).
// The same design and buttons as "Your table is confirmed". Leaves out whichever is already done. No refund line: it only
// goes out within 48 hours of the booking, when the deposit is no longer refundable.
export function reminderMail(x: { name: string; date: string; time: string; size: number; pp: number; link: string; ref: string; phone: string; tomorrow: boolean }) {
  const first0 = x.name.trim().split(/\s+/)[0] || "there", first = first0.charAt(0).toUpperCase() + first0.slice(1);
  const when = `${longDate(x.date)} at ${t12(x.time)}`, party = guests(x.size), amt = x.pp * x.size;
  const pre = x.ref ? preLink(x.ref) : `${R.site}/preorder.html?name=${encodeURIComponent(x.name)}&date=${encodeURIComponent(x.date)}&ph=${x.phone.replace(/\D/g, "").slice(-4)}`;
  const btn = (href: string, bg: string, label: string) => p(`<a href="${esc(href)}" style="display:inline-block;background:${bg};color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:16px">${label}</a>`);
  const need = [x.link ? "deposit" : "", x.phone || x.ref ? "pre-order" : ""].filter(Boolean).join(" and ");
  return {
    subject: `Reminder: your ${need} for ${longDate(x.date)} at Trattoria 57`,
    html: page(`A quick reminder, ${first}`, [
      p(`We're looking forward to seeing you all${x.tomorrow ? " tomorrow" : ""}. Before you come, we still need your ${need}:`),
      box([["When", when], ["Party", party], ["Name", x.name], ["Booking reference", x.ref]]),
      ...(x.link ? [
        p(`<b>A deposit of £${amt} is required to hold your table</b> (£${x.pp} per person × ${x.size} guests). It will be taken off your bill at the end of your meal.`),
        btn(x.link, "#b3261e", `Pay the £${amt} deposit`),
        p(`<span style="font-size:14px;color:#6b6058">Card, Apple Pay or Google Pay, through Stripe.</span>`),
      ] : []),
      p(`<b>${x.link ? "A pre-order of your food is also required" : "A pre-order of your food is required"}</b>, so it's ready to go when you arrive. Your booking details are already filled in:`),
      btn(pre, "#2b2420", "Pre-order your food"),
      p(`Please do this today if you can. If you've already done it, or your numbers or plans have changed, call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a> or reply to this email.`),
    ]),
  };
}

// the deposit part of a confirmation email: how much, refundable, and the "Pay the deposit" button
function depRows(pp: number, size: number, link: string) {
  return [
    p(`<b>A deposit of £${pp * size} is required to hold your table</b> (£${pp} per person × ${size} guests). It will be taken off your bill at the end of your meal.`),
    p(`The deposit is <b>refundable if you cancel at least 48 hours before your booking</b>.`),
    p(`<a href="${esc(link)}" style="display:inline-block;background:#b3261e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:16px">Pay the £${pp * size} deposit</a>`),
    p(`<span style="font-size:14px;color:#6b6058">Card, Apple Pay or Google Pay, through Stripe.</span>`),
  ];
}
// the online deposit for a large party, a person: £10 for parties of 11 or more (they pre-order their food too) unless changed on the till
// (settings/main depOnline and depFrom). 0 = no deposit (a smaller party, or switched off). The party's deposit is this
// × the number of guests (12 guests → £120).
export function depositFrom(main: Doc | null): number {
  const f = Math.round(+main?.depFrom);
  return f >= 7 && f <= 20 ? f : 11;
}
export function depositAmount(main: Doc | null, size: number): number {
  if (!((+size || 0) >= depositFrom(main))) return 0;
  const v = main?.depOnline;
  if (v === undefined || v === null || v === "") return 10;
  const n = Math.round(+v);
  return n > 0 && n <= 500 ? n : 0;
}
// the deposit was paid (Stripe): a thank-you to the customer and a note to the owner. Once each.
export async function depositMail(deps: MailDeps, id: string) {
  const [q, main] = await Promise.all([deps.getDoc("webbook", id), deps.getDoc("settings", "main")]);
  if (!q || !q.enq || !q.dep) return { sent: 0 };
  const live = !!deps.env("RESEND_API_KEY");
  const owner = okEmail(main?.ownerEmail) ? String(main!.ownerEmail).trim() : "";
  const email = okEmail(q.email) ? String(q.email).trim() : okEmail(q.dep.email) ? String(q.dep.email).trim() : "";
  const name = String(q.name || "").trim(), first0 = name.split(/\s+/)[0] || "there", first = first0.charAt(0).toUpperCase() + first0.slice(1);
  const date = String(q.date || ""), when = `${longDate(date)} at ${t12(String(q.time))}`, party = guests(+q.size || 0);
  const amt = `£${(+q.dep.a || 0).toFixed(2)}`, test = q.dep.live === false;
  const once = (kind: string) => deps.claim("mailed", `enq-${id}-${kind}`, { kind: "enq-" + kind, at: Date.now(), live });
  let sent = 0;
  if (live && email && (await once("dep"))) {
    await send(deps, {
      to: email, reply: owner, subject: `Deposit received: ${party}, ${when}`,
      html: page(`Thank you, ${first}`, [
        p(`We've received your <b>${amt} deposit</b>, so your table is held:`), box([["When", when], ["Party", party], ["Name", name]]),
        p(`The ${amt} will be taken off your bill at the end of your meal. If you need to cancel, it's refundable up to 48 hours before your booking.`),
        p(`If your numbers or plans change, please call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a>.`),
      ]),
    }) && sent++;
  }
  if (live && owner && (await once("depown"))) {
    await send(deps, {
      to: owner, reply: email, subject: `${test ? "TEST " : ""}Deposit paid: ${name || "Guest"}, ${party}, ${longDate(date)} ${t12(String(q.time))}`,
      html: page(`${amt} deposit paid online`, [
        box([["When", when], ["Party", party], ["Name", name], ["Phone", String(q.phone || "")], ["Email", email]]),
        p(test ? "This was a Stripe <b>test</b> payment: no money was taken, and it isn't put on the bill." :
          q.booked ? "The till puts it on the party's booking by itself, and it comes off their bill on the night." :
          "When you give the party a table on the till, the deposit goes on the booking by itself and comes off their bill on the night."),
        ...(test ? [] : [p("If they cancel at least 48 hours before, refund it in Stripe (Payments → this payment → Refund) and take the deposit off their booking on the till (💷 Deposit).")]),
      ]),
    }) && sent++;
  }
  return { sent };
}

// "Request a change" from the till's App manager (coll "appreq"): to the developer's email (settings/app devEmail),
// or the owner's, with the photo attached. Once each, and only for a request made in the last 10 minutes.
export async function appRequestMail(deps: MailDeps, id: string) {
  if (!/^[a-z0-9]{6,20}$/.test(id)) return { sent: 0 };
  const [q, app, main] = await Promise.all([deps.getDoc("appreq", id), deps.getDoc("settings", "app"), deps.getDoc("settings", "main")]);
  if (!q || !(Date.now() - (+q.at || 0) < 600_000) || !(await deps.claim("mailed", `appreq-${id}`, { kind: "appreq", at: Date.now() }))) return { sent: 0 };
  const to = okEmail(app?.devEmail) ? String(app!.devEmail).trim() : okEmail(main?.ownerEmail) ? String(main!.ownerEmail).trim() : "";
  if (!to || !deps.env("RESEND_API_KEY")) return { sent: 0 };
  const photo = typeof q.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(q.photo) && q.photo.length < 900_000 ? q.photo.split(",")[1] : "";
  const ok = await send(deps, {
    to, subject: `App change request${q.who ? " from " + String(q.who).slice(0, 40) : ""}`,
    html: page("App change request", [
      box([["From", String(q.who || "The till")], ["When", new Date(+q.at).toLocaleString("en-GB", { timeZone: "Europe/London" })]]),
      p(esc(String(q.text || "")).replace(/\n/g, "<br>")),
      ...(photo ? [p("The photo is attached.")] : []),
    ]),
    ...(photo ? { attachments: [{ filename: "photo.jpg", content: photo }] } : {}),
  });
  return { sent: ok ? 1 : 0 };
}

export async function takeawayMail(deps: MailDeps, o: Doc, email: string) {
  if (!okEmail(email) || !o?.pno) return false;
  if (!(await deps.claim("mailed", `ta-${o.date}-${o.pno}-${String(o.no || "")}`, { kind: "ta", at: Date.now(), live: !!deps.env("RESEND_API_KEY") }))) return false;
  const main = await deps.getDoc("settings", "main");
  const owner = okEmail(main?.ownerEmail) ? String(main!.ownerEmail).trim() : "";
  const first = String(o.name || "").trim().split(/\s+/)[0] || "there";
  const items = (Array.isArray(o.labels) ? o.labels : []).map((l: string) => `<li style="margin:0 0 4px">${esc(l)}</li>`).join("");
  if (o.kind === "delivery") return await send(deps, {
    to: email, reply: owner, subject: `Your Trattoria 57 delivery: #${o.pno}, around ${t12(o.pat)}`,
    html: page(`Grazie, ${first}! Your order is with the kitchen`, [
      box([["Order", "Delivery #" + o.pno], ["Delivery around", `${t12(o.pat)} today`], ["To", String(o.addrLine || "")], ["Total", `£${(+o.total || 0).toFixed(2)} (paid by card${o.fee ? `, includes £${(+o.fee).toFixed(2)} delivery` : ""})`]]),
      items ? `<ul style="font-size:15px;line-height:1.4;padding-left:20px;margin:0 0 12px">${items}</ul>` : "",
      p(`Anything wrong? Call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a>.`),
    ]),
  });
  return await send(deps, {
    to: email, reply: owner, subject: `Your Trattoria 57 takeaway: #${o.pno}, collect at ${t12(o.pat)}`,
    html: page(`Grazie, ${first}! Your order is with the kitchen`, [
      box([["Order", "Takeaway #" + o.pno], ["Collect at", `${t12(o.pat)} today`], ["Total", `£${(+o.total || 0).toFixed(2)}${o.pay === "card" ? " (paid by card)" : " (pay cash on collection)"}`]]),
      items ? `<ul style="font-size:15px;line-height:1.4;padding-left:20px;margin:0 0 12px">${items}</ul>` : "",
      p(`Collection only, from ${esc(R.addr)}. Give your name or number at the bar.`),
      p(`Anything wrong? Call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a>.`),
    ]),
  });
}

// ---------- New Year's Eve, 31 December 2026: "see you tonight" to everyone booked with an email (sent once, by hand) ----------
export function nyeMail(x: { name: string; date: string; time: string; size: number }) {
  const w = x.name.trim().split(/\s+/), titled = /^(mr|mrs|ms|miss|dr)\.?$/i.test(w[0] || ""), cap = (t: string) => t.charAt(0).toUpperCase() + (t === t.toUpperCase() ? t.slice(1).toLowerCase() : t.slice(1));
  const first = (titled ? w : w.slice(0, 1)).map(cap).join(" ");
  const c = (html: string) => p(html).replace('style="', 'style="text-align:center;');
  const line = (k: string, v: string) => `<div style="font-size:16px;line-height:1.7;text-align:center"><span style="color:#6b6058">${esc(k)}:</span> ${esc(v)}</div>`;
  return {
    subject: "See you tonight! Let's celebrate New Year's Eve at Trattoria 57",
    html: page(`Let's get ready to celebrate${first ? ", " + first : ""}!`, [
      c("New Year's Eve is here, and we can't wait to see you tonight. Your table is booked:"),
      `<div style="margin:6px 0 18px">${line("When", `Tonight, ${longDate(x.date)}, at ${t12(x.time)}`)}${line("Party", guests(x.size))}${line("Name", x.name)}</div>`,
      `<div style="border-top:2px solid #b3261e;border-bottom:2px solid #b3261e;text-align:center;padding:14px 8px;margin:4px 0 16px"><div style="font-size:14px;letter-spacing:2px;color:#6b6058">OUR NEW YEAR'S EVE OFFER</div><div style="font-size:30px;color:#b3261e;margin:4px 0">£25</div><div style="font-size:16px;line-height:1.4">Any starter, pasta or pizza, and dessert</div></div>`,
      c("So come hungry, bring your party spirit, and let's see out 2026 together with good food and good company."),
      c(`Running late, or has your party size changed? Call us on <a href="tel:${R.tel.replace(/\s/g, "")}" style="color:#b3261e">${R.tel}</a> or reply to this email. Please tell us about any allergies when you arrive.`),
      c("Buon anno, and see you tonight!<br>Everyone at Trattoria 57"),
    ]).replace(/<div style="text-align:center;letter-spacing:4px[^]*?<\/span><\/div>/, `<div style="text-align:center"><img src="cid:t57-logo" alt="Trattoria 57, Italian Kitchen &amp; Bar" width="240" style="width:240px;max-width:70%;height:auto;border:0"></div>`)
      .replace("<h1 style=\"", "<h1 style=\"text-align:center;"),
    attachments: [{ filename: "trattoria57-logo.png", content: LOGO_PNG, content_id: "t57-logo" }],
  };
}
