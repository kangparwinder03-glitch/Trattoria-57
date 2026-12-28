// Turns orders and print jobs from the website into printer slips.
// A copy of Format / Labels in the Android printer app (Station.kt, Labels.kt), so tickets look identical.
"use strict";
const { EscPos } = require("./escpos");
const pics = require("./pictures");

const ALG = /allerg|gluten|coeliac|celiac|dairy|lactose|\bnuts?\b|peanut|shellfish|prawn|\begg|sesame|vegan|soya|\bfish\b|mustard|celery|anaphyl/i;
const money = v => "£" + (Math.round(v * 100) / 100).toFixed(2);
const two = n => String(n).padStart(2, "0");
const hhmm = ms => { const d = new Date(ms); return two(d.getHours()) + ":" + two(d.getMinutes()); };
const str = v => (v === undefined || v === null) ? "" : String(v);
const int = v => { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };

// owner, 28 Dec 2026: four of the same dish print as one line, "4x GARLIC MUSH.", with everyone's name under it. One with a change
// ("no mushrooms") has its own line right after the plain ones. Same rules as the website (sameDishes) and the Android app (Station.kt).
const noteKey = t => { const l = str(t).toLowerCase().split(",").map(x => x.trim().replace(/\s+/g, " ")).filter(Boolean); return (l.some(x => x.includes(":")) ? l : l.sort()).join(", "); };
function whoFor(m) {
  const l = [...m.entries()]; if (l.length < 2) return l.length ? l[0][0] : "";
  return l.filter(e => e[0]).concat(l.filter(e => !e[0])).map(([n, q]) => (n || "Table") + (q > 1 ? " x" + q : "")).join(", ");
}
function sameDishes(rows) {   // rows = [{ q, amt, dish, guest, note, c }]
  const out = [];
  for (const x of rows) {
    const a = x.c + "|" + x.dish, k = a + "|" + noteKey(x.note);
    let g = out.find(o => o.k === k); if (!g) out.push(g = { a, k, x: Object.assign({}, x, { q: 0, amt: 0 }), who: new Map() });
    g.x.q += x.q; g.x.amt += x.amt; g.who.set(x.guest.trim(), (g.who.get(x.guest.trim()) || 0) + x.q);
  }
  const at = new Map(); out.forEach((o, i) => { if (!at.has(o.a)) at.set(o.a, i); });
  return out.map((o, i) => [at.get(o.a), o.x.note.trim() ? 1 : 0, i, o]).sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2])
    .map(([, , , o]) => Object.assign(o.x, { guest: whoFor(o.who) }));
}

function ticket(t, cols, lg, { copy = 1, copies = 1, training = false, big = false, buzz = false, cutter = true } = {}) {
  const p = new EscPos(cols, cutter);
  const bar = t.station === "bar";
  // owner, Dec 2026: bar slips are all bold and extra dark too, and print no logo
  p.heavy();
  if (!bar) { if (lg.small) p.image(lg.small).feed(1); else p.align(1).bold(true).line("TRATTORIA 57").bold(false); }
  p.align(1).bold(true).line(bar ? "*** BAR ***" : "*** KITCHEN ***");
  if (training) p.line("** TRAINING - NOT REAL **");
  if (copies > 1) p.line(`Copy ${copy} of ${copies}`);
  if (t.pickup) {
    const pat = str(t.pat);
    if (!bar) { p.line("COLLECTION TIME"); p.size(4, 4).line(pat.trim() ? pat : "ASAP").size(1, 1); p.bar(8); }
    else if (pat.trim()) p.size(2, 2).line("FOR " + pat).size(1, 1);
    // takeaway number: kitchen prints it as big as the collection time, centred, so it can be called out at a glance
    const n = bar ? 2 : 4;
    // owner, Dec 2026: TAKEAWAY itself printed bigger on the kitchen slip
    p.align(1); if (!bar) p.size(2, 2); p.line("TAKEAWAY").size(n, n).line("#" + int(t.pno)).size(1, 1).align(0);
    const who = [str(t.pname), str(t.pphone)].filter(s => s.trim()).join(" · ");
    if (who.trim()) p.wline(who);
    // website orders (owner, Dec 2026): a big white-on-black banner so nobody misses how it's paid (as in the Android app)
    if (!bar && t.web) {
      const card = t.paid === "card", m = /£\s?([0-9]+(?:\.[0-9]{1,2})?)/.exec(str(t.note));
      p.align(1).feed(1).reverse(true).size(2, 2).line(" ONLINE ORDER ").line(card ? " CARD - PAID " : m ? ` CASH ${money(+m[1])} ` : " CASH ");
      if (!card) p.line(" TAKE PAYMENT ");
      p.size(1, 1).reverse(false).feed(1).align(0);
    }
  } else { const ts = bar ? 3 : 2; p.size(ts, ts).line(str(t.label).toUpperCase()).size(1, 1); }   // owner, Dec 2026: bigger table on bar slips
  p.bold(false);
  const time = hhmm(t.createdAt || Date.now());
  if ((t.firedAt || 0) > 0) p.line("*** MAINS - FIRED ***");
  const covers = int(t.covers);
  p.line(`Order #${int(t.no)} · ${time}` + (covers > 0 ? ` · ${covers} covers` : ""));
  const by = str(t.byName);
  if (t.qr) p.line("Ordered by QR code"); else if (by.trim()) p.line("Waiter: " + by);
  p.align(0).rule();
  let alg = ALG.test(str(t.note));
  let total = 0;
  const items = Array.isArray(t.items) ? t.items : [];
  const course = i => str(items[i].c);
  const grouped = !bar && !t.pickup && items.some((_, i) => course(i).trim());
  const order = [];
  // kitchen: skip deal price lines ("kx", e.g. "Monday offer"), the dishes are listed separately
  const skip = x => x.v || (!bar && x.kx);
  if (grouped) { for (const c of ["s", "m", "", "d"]) items.forEach((x, i) => { if (course(i) === c && !skip(x)) order.push(i); }); }
  else items.forEach((x, i) => { if (!skip(x)) order.push(i); });
  // bar (owner, Dec 2026): a mixer or top-up picked on its drink ("Lemonade top for beer", "Lemonade (mixer)") is not
  // printed as its own line: the drink already says "> with Lemonade (shandy)", and the mixer's price goes onto the drink's line
  const addOn = {};
  if (bar) {
    const lids = {};
    for (const i of order) { const l = str(items[i].lid); if (l.trim()) lids[l] = i; }
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k], y = items[i], o = str(y.of), pi = lids[o];
      if (o.trim() && pi !== undefined && pi !== i) {
        addOn[pi] = (addOn[pi] || 0) + (y.q === undefined ? 1 : int(y.q)) * (Number(y.p) || 0);
        order.splice(k, 1);
      }
    }
  }
  let lastC = null;
  const paper = cols >= 48 ? 576 : 384;
  const tk = t.pickup ? 1.12 : 1;   // takeaways (owner, Dec 2026): dishes and options bigger again
  const rows = sameDishes(order.map(i => {
    const x = items[i], q = x.q === undefined ? 1 : int(x.q);
    return { q, amt: q * (Number(x.p) || 0) + (addOn[i] || 0), c: str(x.c).trim() ? str(x.c) : "m",
      dish: str(x.en).trim() ? str(x.en) : str(x.n),   // bar drinks only have an "en" when the website gives one (the waters)
      guest: str(x.g), note: (!bar && x.kn !== undefined) ? str(x.kn) : str(x.note) };   // kitchen: the note without the deal name
  }));
  for (const { q, amt, c, dish, guest, note } of rows) {
    if (grouped) {
      if (c !== lastC) {
        if (lastC !== null) { p.feed(1); p.bar(12); p.feed(1); }
        p.align(1).bold(true).reverse(true).size(2, 2)
          .line(" " + (c === "s" ? "STARTERS" : c === "d" ? "DESSERTS" : "MAINS") + " ")
          .size(1, 1).reverse(false).bold(false).align(0);
        lastC = c;
      }
    }
    total += amt;
    const name = `${q} x ${dish}`, price = money(amt);
    const isAlg = note.trim() !== "" && ALG.test(note);
    if (isAlg) alg = true;
    if (!bar) {
      p.image(pics.textPic(`${q}x ${dish}`, paper, (big ? 64 : 52) * tk, 40));
      if (guest.trim()) p.bold(true).size(1, 2).wline("   for: " + guest, "     ").size(1, 1).bold(false);
      if (note.trim()) p.image(pics.textPic((isAlg ? "> !! " : "> ") + note, paper, (big ? 52 : 42) * tk, 32));
      p.feed(1);
    } else if (big) {
      p.bold(true).size(2, 2).wline(name).size(1, 1).bold(false);
      const w = guest.trim() ? "   for: " + guest : "";
      if (w.length + price.length + 1 > cols) p.wline(w, "     ").lr("", price); else p.lr(w, price);
      if (note.trim()) p.bold(true).size(1, 2).wline((isAlg ? " > !! " : " > ") + note, "   ").size(1, 1).bold(false);
      p.feed(1);
    } else {
      p.bold(true).size(1, 2);
      if (name.length + price.length + 1 > cols) p.wline(name).lr("", price); else p.lr(name, price);
      p.size(1, 1).bold(false);
      if (guest.trim()) p.wline("   for: " + guest, "     ");
      if (note.trim()) { if (isAlg) p.bold(true).wline("   > !! " + note, "     ").bold(false); else p.wline("   > " + note, "     "); }
    }
  }
  p.rule();
  if (bar) { p.bold(true).lr("TOTAL", money(total)).bold(false); p.rule(); }
  const tn = str(t.note);
  if (tn.trim()) { p.bold(true); if (big) p.size(1, 2); p.wline("NOTE: " + tn).size(1, 1).bold(false); p.rule(); }
  if (alg) p.align(1).bold(true).size(1, 2).line("!! ALLERGY - CHECK NOTES !!").size(1, 1).bold(false).align(0);
  p.feed(4); p.cut();
  if (buzz) p.buzz();
  return p.bytes();
}

function header(p, lg) {
  if (lg.full) p.image(lg.full);
  else p.align(1).bold(true).line("T R A T T O R I A").size(2, 2).line("57").size(1, 1).line("ITALIAN KITCHEN & BAR").bold(false);
  p.align(1).line("55/57 Gisburn Road, Barnoldswick").line("BB18 5HB  ·  01282 816554").align(0).rule("=");
}

/** Bills and reports: the website sends ready-made lines. */
function job(j, cols, lg, cutter = true, big = true) {
  const p = new EscPos(cols, cutter);
  const paper = cols >= 48 ? 576 : 384;
  // kitchen reprints, pre-orders and cancelled slips (owner, Dec 2026): "k" lines are drawn like the live kitchen ticket, all bold and extra dark
  if (Array.isArray(j.lines) && j.lines.some(o => o && o.k)) p.heavy();
  const logo = j.logo || "full";
  if (logo === "small") { if (lg.small) p.image(lg.small).feed(1); }
  else if (logo !== "none") header(p, lg);
  for (const o of (Array.isArray(j.lines) ? j.lines : [])) {
    if (!o || typeof o !== "object") continue;
    const b = int(o.b) === 1, k = str(o.k), tk = o.z ? 1.12 : 1;
    if (k === "dish") p.image(pics.textPic(str(o.t), paper, (big ? 64 : 52) * tk, 40));
    else if (k === "opt") p.image(pics.textPic(str(o.t), paper, (big ? 52 : 42) * tk, 32));
    else if (k === "head") p.align(1).bold(true).reverse(true).size(2, 2).line(" " + str(o.t) + " ").size(1, 1).reverse(false).bold(false).align(0);
    else if (k === "wide") p.align(1).bold(true).size(2, 2).wline(str(o.t), "").size(1, 1).bold(false).align(0);
    else if (k === "bar") p.bar(12);
    else if ("rule" in o) p.rule(str(o.rule).charAt(0) || "-");
    else if ("l" in o) {
      const l = str(o.l), r = str(o.r);
      if (int(o.s || 1) > 1) {
        const c2 = Math.floor(cols / 2), room = c2 - r.length - 1;
        const ll = l.length > room ? l.slice(0, Math.max(0, room)) : l;
        p.bold(true).size(2, 2).line(ll + " ".repeat(Math.max(1, c2 - ll.length - r.length)) + r).size(1, 1).bold(false);
      } else if (l.length + r.length + 1 > cols && r.trim()) p.bold(b).wline(l).lr("", r).bold(false);
      else if (l.length > cols) p.bold(b).wline(l).bold(false);
      else p.bold(b).lr(l, r).bold(false);
    } else {
      const s = int(o.s || 1);
      p.align(o.a === "c" ? 1 : o.a === "r" ? 2 : 0).bold(b);
      const big = Math.min(s, 4);   // 2 = tall; 3-4 = that many times wider and taller (e.g. a takeaway number)
      if (s === 2) p.size(1, 2); else if (s > 2) p.size(big, big);
      p.wline(str(o.t), "");
      if (s > 1) p.size(1, 1);
      p.bold(false).align(0);
    }
  }
  const reviews = Array.isArray(j.reviews)
    ? j.reviews.filter(x => x && str(x.u).trim()).map(x => [str(x.n), str(x.u)])
    : (str(j.review).trim() ? [["", str(j.review)]] : []);
  if (reviews.length) {
    p.rule(); p.align(1).bold(true).size(1, 2).line("ENJOYED YOUR MEAL?").size(1, 1).bold(false);
    p.line("Scan to leave us a review");
    reviews.forEach(([name, url], i) => {
      p.feed(i === 0 ? 2 : 3);
      p.qr(url, cols >= 48 ? 7 : 6);
      if (name.trim()) p.bold(true).line(name).bold(false);
    });
    p.feed(1); p.line("Grazie mille!"); p.align(0);
  }
  if (Array.isArray(j.social)) p.social(j.social.filter(x => x && str(x.u).trim()).map(x => [str(x.n), str(x.h), str(x.u)]));
  p.feed(4); p.cut();
  return p.bytes();
}

/** Table QR labels for label rolls: exact-size pictures, then feed the gap. */
function labels(j, cols, cutter = true) {
  const p = new EscPos(cols, cutter);
  const paper = cols >= 48 ? 576 : 384;
  const W = Math.min(paper, Math.floor((Number(j.w) || 50) * 8));
  const H = Math.min(800, Math.max(80, Math.floor((Number(j.h) || 30) * 8)));
  const gap = Math.min(255, Math.max(0, Math.floor((j.gap === undefined ? 2 : Number(j.gap)) * 8)));
  for (const L of (Array.isArray(j.labels) ? j.labels : [])) {
    if (!L || typeof L !== "object") continue;
    p.image(pics.label(L, W, H));
    if (gap > 0) p.raw(0x1B, 0x4A, gap);
  }
  return p.bytes();
}

// ---- test slips (same as Samples.kt) ----
const now = () => { const d = new Date(); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const samples = {
  test(cols, lg, cutter) {
    const p = new EscPos(cols, cutter);
    p.image(lg.full); p.feed(1);
    p.align(1).bold(true).size(2, 2).line("PRINT TEST").size(1, 1).bold(false);
    p.line("Trattoria 57 print test (Windows)").line(now()).line(`Paper width: ${cols >= 48 ? "80mm" : "58mm"} (${cols} chars)`);
    p.rule(); p.align(0); p.line("Normal text 0123456789"); p.bold(true).line("Bold text £12.90").bold(false);
    p.size(2, 1).line("Wide text").size(1, 1); p.size(1, 2).line("Tall text").size(1, 1);
    p.rule(); p.lr("Left", "Right"); p.line("Pound sign: £  Dot: ·  Accent: é");
    p.align(1).line("If you can read this,").line("printing works!").align(0); p.feed(4); p.cut();
    return p.bytes();
  },
  kitchen(cols, lg, cutter, big) {
    return ticket({ station: "kitchen", label: "Table 5", no: 7, createdAt: Date.now(), byName: "Gopi", covers: 4,
      items: [{ n: "Pizza Diavola", q: 2, p: 12.9, c: "m", note: "Gluten free base" }, { n: "Bruschetta", en: "Bruschetta", q: 1, p: 6.5, c: "s" },
              { n: "Spaghetti Carbonara", q: 1, p: 12.5, c: "m" }, { n: "Tiramisù", en: "Tiramisu", q: 2, p: 6.5, c: "d", note: "nut allergy" }] },
      cols, lg, { cutter, big });
  },
  bar(cols, lg, cutter, big) {
    return ticket({ station: "bar", label: "Table B4", no: 8, createdAt: Date.now(), byName: "Gopi",
      items: [{ n: "Peroni · Pint", q: 2, p: 6 }, { n: "Aperol Spritz", q: 1, p: 8.5 }, { n: "Coke · Regular", q: 1, p: 2.4, note: "No ice" }] },
      cols, lg, { cutter, big });
  },
  bill(cols, lg, cutter) {
    const L = [{ l: "Table 5", r: now() }, { rule: "-" }, { l: "2 x Pizza Diavola", r: "£25.80" }, { l: "1 x Spaghetti Carbonara", r: "£12.50" },
      { l: "2 x Peroni · Pint", r: "£12.00" }, { rule: "-" }, { l: "Subtotal", r: "£50.30" }, { l: "TOTAL", r: "£50.30", b: 1, s: 2 }, { rule: "-" },
      { t: "Thank you for dining with us!", a: "c" }];
    return job({ lines: L, logo: "full" }, cols, lg, cutter);
  },
};

module.exports = { ticket, sameDishes, job, labels, samples };
