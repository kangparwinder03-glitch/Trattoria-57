// The four problems from the busy-service test (21 Dec 2026), each one replayed on two pretend iPads working from the till computer:
//   1. PINs on tablets opened from the till   2. order numbers against website orders   3. delete whole order frees the table
//   4. split bills paid while another update arrives, and both halves paid on two iPads at once
//   node test/service-bugs-test.js      (needs Playwright + Chromium; T57_DOCS / T57_HUB = another version to test)
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), crypto = require("crypto");
const { chromium } = require("playwright");
const out = path.join(__dirname, "out-bugs"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const IP = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === "IPv4" && !a.internal).address;
const DB = 54361, SITE = 54362, HUB = 57591;
process.env.T57_SUPA_BASE = `http://${IP}:${DB}`; process.env.T57_IPIFY = `http://${IP}:${DB}/ipify`; process.env.T57_HUB_PORT = "" + HUB;
const lib = path.join(out, "mocklib.js"); fs.writeFileSync(lib, fs.readFileSync(path.join(__dirname, "mocklib.js"), "utf8").replace(":54341", ":" + DB));
process.env.T57_SUPA_LIB_FILE = lib;
const { Hub } = require(process.env.T57_HUB || "../src/hub");
const mock = spawn(process.execPath, [path.join(__dirname, "mock.js"), out, "" + DB], { stdio: "inherit", env: Object.assign({}, process.env, { MOCK_HOST: "0.0.0.0" }) });
const docs = process.env.T57_DOCS || path.join(__dirname, "..", "..", "docs"), site = path.join(out, "site"); fs.mkdirSync(site);
for (const f of fs.readdirSync(docs)) fs.copyFileSync(path.join(docs, f), path.join(site, f));
let html = fs.readFileSync(path.join(site, "index.html"), "utf8"); const at = html.indexOf("\n", html.indexOf('"use strict";', html.indexOf("<script>\n(function(){"))) + 1;
fs.writeFileSync(path.join(site, "index.html"), html.slice(0, at) + "window.__ev=s=>eval(s);\n" + html.slice(at));
http.createServer((q, s) => { const f = path.join(site, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "") || "index.html");
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200); s.end(b); }); }).listen(SITE, "127.0.0.1");

const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (info !== undefined ? "  — " + info : "")); if (!ok) fails++; };
async function until(fn, ms = 10000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(150); } return false; }
const ev = (pg, s) => pg.evaluate(s => window.__ev(s), s);
const online = (c, i, d) => fetch(`http://${IP}:${DB}/rest/v1/t57_docs`, { method: "POST", headers: { Authorization: "Bearer tok-website", "Content-Type": "application/json" }, body: JSON.stringify([{ coll: c, id: i, data: d }]) }).then(r => r.status === 201);
const sha = (pin, salt) => crypto.createHash("sha256").update("t57|" + salt + "|" + pin).digest("hex");

(async () => {
  await wait(700);
  const hub = new Hub({ dir: path.join(out, "hubdata"), site: `http://127.0.0.1:${SITE}/`, onLog: () => {} });
  await hub.start(); hub.online.setCreds({ email: "test@t57.local", pass: "pw" });
  check("till ready", await until(() => hub.store.meta.imported && hub.online.ok, 15000));
  const S = hub.store;
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const pads = [], errs = [];
  for (const n of [1, 2]) {
    const pg = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
    pg.on("pageerror", e => errs.push(`iPad ${n}: ${process.env.T57_DEBUG ? e.stack : e.message}`));
    await pg.goto(`http://${IP}:${HUB}/`);
    await until(() => pg.isVisible("text=Link this tablet to the till"));
    await pg.fill("#lgEmail", "test@t57.local"); await pg.fill("#lgPass", "pw"); await pg.click("#loginOv button[type=submit]");
    check(`iPad ${n}: working from the till`, await until(async () => (await pg.evaluate(() => document.body.dataset.hub)) === "till", 15000));
    pads.push(pg);
  }
  const [a, b] = pads, day = await ev(a, "dateKey");

  // ---- 1. PINs ----
  check("this page has no built-in SHA-256 (like the real tablets)", await a.evaluate(() => !(window.crypto && crypto.subtle)));
  S.put("staff", "sam1", { name: "Sam", role: "Waiter", pin: sha("4826", "sam1"), active: true });   // as the till / website saves it
  let bad = 0; const words = ["", "a", "é🍕", "x".repeat(55), "x".repeat(56), "x".repeat(64), "ü".repeat(100)];
  for (const w of words) if (await a.evaluate(([w]) => window.__ev("hashPin")("1234", w), [w]) !== sha("1234", w)) bad++;
  check("a PIN is saved the same way on every device", bad === 0, `${words.length - bad}/${words.length}`);
  await until(() => ev(a, "staffList().length===1"));
  const type = async (pg, pin) => { for (const d of pin) await pg.click(`#padBody [data-d="${d}"]`); };
  await ev(a, "pickWaiter();0"); await a.click('[data-w="sam1"]');
  await type(a, "1111"); await wait(400);
  check("wrong PIN is still refused", await ev(a, "!waiter"));
  await type(a, "4826");
  check("Sam logs in on the tablet with the PIN set on the till", await until(() => ev(a, "!!waiter&&waiter.name==='Sam'"), 3000));
  let h = 5381; for (const c of "t57|sam1|7777") h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  check("a PIN saved the older way on a tablet still works", await a.evaluate(s => { try { return window.__ev("pinOk")("7777", "sam1", s) } catch (e) { return false } }, "x" + (h >>> 0).toString(16)));
  await ev(b, "waiter={id:'sam1',name:'Sam'};0");
  for (const pg of pads) await ev(pg, "mgrUntil=Date.now()+36e5;0");

  // ---- 2. order numbers: the website and the tablets ask for the same number at the same moment ----
  let both = 0, none = 0, got = 0;
  for (let i = 0; i < 25; i++) {
    const id = `no-${day}-${500 + i}`;
    const [w, t1, t2] = await Promise.all([online("claims", id, { by: "Website" }), ev(a, `db.claim("claims","${id}",{by:"1"})`), ev(b, `db.claim("claims","${id}",{by:"2"})`)]);
    const n = [w, t1, t2].filter(Boolean).length; if (n > 1) both++; else if (!n) none++; else got++;
  }
  check("website + 2 tablets asking together: each number goes to exactly one", got === 25, `${got} once, ${both} given twice, ${none} to nobody`);
  let twice = 0;
  for (let i = 0; i < 25; i++) { const r = await Promise.all([a, b].map((p, j) => ev(p, `db.claim("claims","slip-${i}",{by:"${j}"})`))); if (r.filter(Boolean).length !== 1) twice++; }
  check("two tablets asking together: always exactly one", twice === 0, `${twice} wrong`);
  hub.online.ok = false; const creds = hub.online.creds; hub.online.creds = null;
  check("no internet: numbers are still handed out, once each", await ev(a, `db.claim("claims","off-1",{})`) === true && await ev(b, `db.claim("claims","off-1",{})`) === false);
  hub.online.creds = creds; hub.online.kick(0); await until(() => hub.online.ok);

  // ---- takeaway numbers: a website order takes the number, and is already on the screen, while a bar walk-up is being opened ----
  const webTicket = (n, i) => ({ date: day, tables: [], pickup: true, pno: n, web: true, webId: "w" + i, station: "kitchen", label: "Takeaway #" + n, items: [{ n: "Pizza Margherita", q: 1, p: 34.59, note: "" }], status: "new", createdAt: Date.now(), updatedAt: Date.now(), closed: false, no: 700 + i, printed: 1 });
  const cfg = `if(!ord.cat)0;carts[ord.lead]=[{n:Object.keys(ITEMS).find(n=>ITEMS[n].station==="bar"&&!needsChoice({n,q:1,note:""})&&!isDeal(n)&&ITEMS[n].p>0),q:1,note:""}];ord.review=true;renderOrder();0`;
  for (const how of ["while the number is being given out", "after it, before Send"]) {
    let took = 0, i = how[0] === "w" ? 1 : 2;
    const grab = async n => { took = n; if (i === 1) await online("claims", `pno-${day}-${n}`, { by: "Website" }); S.put("tickets", "web" + i, webTicket(n, i)); await until(() => ev(a, `tickets.some(t=>t.id==="web${i}")`)); };
    const hold = async r => { const q = JSON.parse(r.request().postData() || "{}"); if (i === 1 && !took && q.op === "claim" && /^pno-/.test(q.id)) await grab(+q.id.split("-").pop()); return r.continue(); };
    await a.route("**/hub/api", hold);
    await ev(a, `openPickup(0,"menu");ord.walk=true;0`); await until(() => ev(a, "!ord.pnoClaim")); await ev(a, cfg);
    if (i === 2) await grab(await ev(a, "ord.pno"));
    await a.click('#oFoot [data-f="send"]');
    const mine = () => [...S.colls.get("tickets").values()].map(r => r.data).filter(t => t.walk && t.createdAt > Date.now() - 20000 && !t.seen);
    const ok = await until(() => mine().length > 0, 6000), t = mine()[0] || {};
    check(`website order takes the takeaway number ${how}: the bar walk-up gets its own`, ok && took && t.pno !== took, `website #${took}, walk-up #${t.pno}`);
    check("…and its bill has only its own drinks", ok && await a.evaluate(([n]) => { const B = window.__ev("billOf")(window.__ev("pickupActive")(n)); return B.live.length === 1 && B.live[0].walk }, [t.pno]));
    t.seen = 1; await a.unroute("**/hub/api", hold); await ev(a, "if(ord)closeOrder();0");
  }

  // ---- tables ----
  let k = 0;
  const seat = async (L, walkin, price, extra) => {
    const id = "tt" + (++k);
    await ev(a, `state.bookings[${L}]={time:"19:00",notes:"",guests:[{name:"${walkin ? "Walk-in" : "Test Rossi"}",phone:""}],email:"",status:"confirmed",size:2,walkin:${walkin}};render();save()`);
    await a.evaluate(([id, L, price, extra]) => window.__ev("putTicket")(Object.assign({ id, date: window.__ev("dateKey"), tables: window.__ev("groupFor")(L), station: "kitchen", label: "Table " + L, items: [{ n: "Lasagne", q: 1, p: price, note: "", c: "m" }], note: "", status: "new", createdAt: Date.now(), updatedAt: Date.now(), closed: false, no: 900 + L, printed: 1 }, extra || {})), [id, L, price, extra]);
    for (const p of pads) await until(() => ev(p, `!!state.bookings[${L}]&&tickets.some(t=>t.id==="${id}")`));
    return id;
  };
  const free = async (pg, L) => ev(pg, `!state.bookings[${L}]&&!activeFor(groupFor(${L})).length`);
  const T = id => (S.get("tickets", id) || { data: {} }).data;
  const report = () => ev(a, "buildReport().paidAmt");   // what the day report says was taken

  // ---- 3. delete whole order ----
  const del = async (L, why) => { await ev(a, `openOrder(${L},"sent");deleteOrders(null);0`); await a.click(`[data-dr="${why}"]`); await wait(1500); };
  await seat(2, true, 10); await del(2, "Mistake");
  check("delete whole order: the walk-in's table is free on both iPads", await until(async () => await free(a, 2) && await free(b, 2), 5000));
  const day2 = (S.get("plan23", day) || { data: {} }).data; check("…and it's saved", !day2["b:2"]);
  const t3 = await seat(3, false, 10); await del(3, "Wrong table");
  check("delete on a booked table: the order goes, the booking stays", T(t3).closed === true && await ev(a, "!!state.bookings[3]"));
  await seat(5, false, 10); await del(5, "Customer left");
  check("booked table, customer left: table is free", await until(async () => await free(a, 5) && await free(b, 5), 5000));

  // ---- 4. split bills ----
  const half = async (pg, L, n = 0) => { await pg.click('[data-sp="eh"]'); await wait(700); await pg.click("#confYes"); };
  const open = async (pg, L) => { await ev(pg, `openOrder(${L},"sent");openSplit();0`); await wait(200); };
  // the last half is being saved (slow Wi-Fi for that one read) when another iPad's update to the same order lands
  let slow = false;
  await a.route("**/hub/api", async r => { const q = r.request().postData() || ""; if (slow && /"op":"get"/.test(q) && /"coll":"tickets"/.test(q)) { slow = false; const id = JSON.parse(q).id;
      const resp = await r.fetch(); S.merge("tickets", id, { status: "preparing", updatedAt: Date.now() }); await wait(500); return r.fulfill({ response: resp }); } return r.continue(); });
  const before = await report();
  const t6 = await seat(6, true, 69.5); await open(a, 6); await half(a, 6); await wait(1200);
  slow = true; await half(a, 6);
  check("split bill, update lands during the last payment: table goes free", await until(async () => await free(a, 6) && await free(b, 6), 6000));
  check("…bill closed with both halves", T(t6).closed === true && T(t6).pays.length === 2, JSON.stringify((T(t6).pays || []).map(p => p.a)));
  check("…and the £69.50 is in the day's takings", Math.abs(await report() - before - 69.5) < 0.001, "£" + (await report() - before).toFixed(2));

  // staff leave the order screen while the last half is being saved
  const t8 = await seat(8, true, 40); await open(a, 8); await half(a, 8); await wait(1200);
  slow = true; await half(a, 8); await ev(a, "closeX();closeOrder();0");
  check("order screen closed during the last payment: table still goes free", await until(async () => await free(a, 8) && T(t8).closed === true, 6000), JSON.stringify((T(t8).pays || []).map(p => p.a)));

  // slow internet: looking up the loyalty card takes seconds, and the app is closed on that tablet meanwhile
  await ev(a, "ptsCfg.on=true;0");
  const t10 = await seat(14, true, 30); let asked = false;
  const slowLoy = async r => { if (/loybill/.test(r.request().postData() || "")) { asked = true; await wait(4000); } return r.continue().catch(() => {}); };
  await open(a, 14); await half(a, 14); await wait(1200); await a.route("**/hub/api", slowLoy); await half(a, 14);
  await until(() => asked, 5000);
  check("slow loyalty look-up after the last payment: the table is free straight away", asked && await until(() => free(b, 14), 2000), asked ? "" : "loyalty wasn't asked");
const dn = () => ((S.get("plan23", day) || { data: {} }).data);
  check("…and it's in the day's finished tables", await until(() => T(t10).paidAt && Object.keys(dn()).some(k => k.startsWith("d:" + T(t10).paidAt)), 3000), T(t10).paidAt + " " + Object.keys(dn()).filter(k => /^d/.test(k)).join(" ") + " " + await ev(b, "JSON.stringify(state.done.map(d=>[d.label,d.paidAt]))"));
  await a.unroute("**/hub/api", slowLoy); await wait(4500); await ev(a, "ptsCfg.on=false;0");

  // both halves at once, one on each iPad
  const jobs = () => [...(S.colls.get("printjobs") || new Map()).values()].filter(r => r.data.kind === "receipt").length;
  let stuck = 0, wrong = 0;
  for (const L of [7, 9, 12]) {
    const id = await seat(L, true, 30); await Promise.all([open(a, L), open(b, L)]);
    await Promise.all(pads.map(p => p.click('[data-sp="eh"]'))); await wait(700);
    await Promise.all(pads.map((p, i) => p.evaluate(ms => new Promise(r => setTimeout(() => { document.getElementById("confYes").click(); r(); }, ms)), i * 25)));
    if (!await until(async () => await free(a, L) && await free(b, L), 14000)) stuck++;
    const p = T(id).pays || []; if (process.env.T57_DEBUG) console.log(L, JSON.stringify([T(id).closed, p, await free(a, L), await free(b, L)])); if (p.length !== 2 || Math.abs(p.reduce((x, y) => x + y.a, 0) - 30) > 0.001) wrong++;
    for (const pg of pads) await ev(pg, "closeX();if(ord)closeOrder();0");
  }
  check("both halves paid on two iPads at once: every table goes free", stuck === 0, `${stuck} of 3 stuck`);
  check("…with both payments, once each", wrong === 0, `${wrong} wrong`);

  // ordinary payments still work
  const t13 = await seat(13, true, 25); await ev(a, `openOrder(13,"sent");finishBill("card");0`);
  check("ordinary card payment still closes the table", await until(async () => await free(a, 13) && T(t13).paid === "card", 6000));
  const t4 = await seat(4, true, 25); await open(a, 4); await half(a, 4); await wait(9000);
  check("half-paid bill stays open", T(t4).closed === false && T(t4).pays.length === 1 && !await free(a, 4));
  check("no errors on the iPads", errs.length === 0, errs.slice(0, 5).join(" | "));
  await browser.close(); mock.kill("SIGTERM");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("CRASH", e); mock.kill(); process.exit(1); });
