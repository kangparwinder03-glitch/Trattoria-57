// Two pretend iPads working from the till computer, then the till computer going off and coming back.
//   node test/tablets-test.js      (needs Playwright + Chromium)
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { chromium } = require("playwright");
const out = path.join(__dirname, "out-loyalty"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const IP = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === "IPv4" && !a.internal).address;
process.env.T57_SUPA_BASE = `http://${IP}:54351`;
process.env.T57_IPIFY = `http://${IP}:54351/ipify`;
process.env.T57_HUB_PORT = "57582";
process.env.T57_SUPA_LIB_FILE = path.join(__dirname, "mocklib.js");
const { Hub } = require("../src/hub");
const mock = spawn(process.execPath, [path.join(__dirname, "mock.js"), out, "54351"], { stdio: "inherit", env: Object.assign({}, process.env, { MOCK_HOST: "0.0.0.0" }) });

// the website, with a test hook to look inside the app
const docs = path.join(__dirname, "..", "..", "docs"), site = path.join(out, "site"); fs.mkdirSync(site);
for (const f of fs.readdirSync(docs)) fs.copyFileSync(path.join(docs, f), path.join(site, f));
let html = fs.readFileSync(path.join(site, "index.html"), "utf8"); const i = html.lastIndexOf("})();");
fs.writeFileSync(path.join(site, "index.html"), html.slice(0, i) + "window.__ev=s=>eval(s);\n" + html.slice(i));
http.createServer((q, s) => { const f = path.join(site, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "") || "index.html");
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200); s.end(b); }); }).listen(54352, "127.0.0.1");

const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  — " + info : "")); if (!ok) fails++; };
const mockAll = () => new Promise(ok => http.get(`http://${IP}:54351/__all`, r => { const p = []; r.on("data", d => p.push(d)); r.on("end", () => ok(JSON.parse(Buffer.concat(p).toString()))); }));
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }
const dir = path.join(out, "hubdata");
// bookings: made the same way the booking form saves them
const book = (pg, L, time, name) => pg.evaluate(([L, time, name]) => window.__ev(`state.bookings[${L}]={time:"${time}",notes:"",guests:[{name:"${name}",phone:""}],email:"",status:"confirmed",size:2,walkin:false};render();save()`), [L, time, name]);
const sees = (pg, L) => pg.evaluate(L => window.__ev(`!!state.bookings[${L}]`), L);
const dayOf = pg => pg.evaluate(() => window.__ev("dateKey"));
// a day is saved as one record, with each table's booking under "b:<table>"
const onlineBk = async (day, L) => !!(((await mockAll())["plan23/" + day] || {}).data || {})["b:" + L];
const tillBk = (hub, day) => { const d = (hub.store.get("plan23", day) || { data: {} }).data; return L => !!d["b:" + L]; };
const newHub = () => new Hub({ dir, site: "http://127.0.0.1:54352/", onLog: t => console.log("   till: " + t) });
function crash(h) { for (const c of h.online.timer ? [h.online.timer] : []) clearTimeout(c); h.online.creds = null; h.online.kick = () => {};
  for (const c of h.clients) { try { c.destroy(); } catch (e) {} } h.server.close(); if (h.server.closeAllConnections) h.server.closeAllConnections(); }


const ev = (pg, s) => pg.evaluate(s => window.__ev(s), s);
(async () => {
  await wait(700);
  const hub = newHub(); await hub.start(); hub.online.setCreds({ email: "test@t57.local", pass: "pw" });
  check("till ready", await until(() => hub.store.meta.imported));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } }), pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => { errs.push(e.message); console.log("   page error: " + e.message); });
  await pg.goto(`http://${IP}:57582/`);
  await until(() => pg.isVisible("text=Link this tablet to the till"));
  await pg.fill("#lgEmail", "test@t57.local"); await pg.fill("#lgPass", "pw"); await pg.click("#loginOv button[type=submit]");
  check("working from the till", await until(async () => (await pg.evaluate(() => document.body.dataset.hub)) === "till"));
  const base = "(db.base||db)";
  // two app cards: a brand-new one, and one scanned before points were switched on
  await ev(pg, `${base}.doc("loyalty/NEWCARD2").set({code:"NEWCARD2",name:"Maria Rossi",uses:0})`);
  await ev(pg, `${base}.doc("loyalty/OLDCARD3").set({code:"OLDCARD3",name:"Old Regular",uses:4})`);
  await ev(pg, `db.doc("settings/main").set({loyPct:5,tkPct:15})`);
  // switched off: the card is 5% every time, like before
  check("points start off", await ev(pg, "ptsCfg.on===false"));
  await ev(pg, `ptsSave({on:true})`);
  check("switch on reaches the till", await until(() => ev(pg, "ptsCfg.on===true&&ptsCfg.rw.length===2")));
  const bill = async (id, table, items) => {
    await ev(pg, `db.collection("tickets").doc("${id}").set({station:"kitchen",date:dateKey,createdAt:Date.now(),tables:[${table}],label:"Table ${table}",no:${table},items:${JSON.stringify(items)}})`);
    await until(() => ev(pg, `tickets.some(t=>t.id==="${id}")`));
    await ev(pg, `openOrder(${table},"bill")`); await wait(300);
  };
  const scan = async code => { await ev(pg, `openLoyScan();$("lScan").value="T57${code}";checkLoy("lScan","lScanMsg",loyClose)`); await wait(1500); };
  const pay = async () => { await ev(pg, `finishBill("cash")`); await wait(4000); };
  const ptsOf = async code => { const r = hub.store.get("loypts", code); return r ? r.data : null; };
  // 1. first scan: welcome 5%, then points on what's paid
  await bill("L1", 5, [{ n: "Lasagna", q: 2, p: 12 }, { n: "Tiramisù", q: 1, p: 7.5 }]);
  check("bill shows Scan loyalty card", await ev(pg, `document.querySelector('#oBody [data-f="loy"]')?.textContent.includes("Scan loyalty card")`));
  await scan("NEWCARD2");
  check("first scan: 5% welcome offer on the bill", await ev(pg, `(b=>b.disc&&b.disc.value===5&&b.disc.note.includes("Welcome"))(billOf(ordTickets()))`));
  check("points sheet opens with the name", await ev(pg, `xKind==="pts"&&$("xTitle").textContent.includes("Maria Rossi")`));
  await pg.screenshot({ path: path.join(out, "1-welcome.png") });
  const total1 = await ev(pg, "billOf(ordTickets()).total");
  await ev(pg, "closeX()"); await pay();
  const p1 = await ptsOf("NEWCARD2");
  check("paid: points added (£1 = 10)", p1 && p1.bal === Math.floor(total1 * 10) && p1.wel > 0, JSON.stringify(p1) + " total " + total1);
  // 2. second visit: no discount, points again
  await bill("L2", 6, [{ n: "Lasagna", q: 1, p: 12 }, { n: "Pizza all'Aglio", q: 1, p: 7.5 }, { n: "Tiramisù", q: 1, p: 7.5 }]);
  await scan("NEWCARD2");
  check("second scan: no discount", await ev(pg, "!billOf(ordTickets()).disc"));
  check("second scan: shows balance", await ev(pg, `$("xBody").textContent.includes("${p1.bal} points")`));
  await pg.screenshot({ path: path.join(out, "2-points.png") });
  // give enough points for both rewards, then use the garlic pizza
  await ev(pg, `ptsPut("NEWCARD2",{...ptsCache.NEWCARD2,bal:1600})`); await ev(pg, "renderPts()");
  await ev(pg, `ptsRedeem(0)`); await wait(700); await ev(pg, `$("confYes").click()`); await wait(1500);
  const B2 = await ev(pg, `(b=>({total:b.total,item:b.itemDisc,lines:b.lines.filter(l=>l.d).map(l=>l.n)}))(billOf(ordTickets()))`);
  check("reward: garlic pizza free", B2.item === 7.5 && B2.lines.includes("Pizza all'Aglio"), JSON.stringify(B2));
  check("reward: 500 points off", (await ptsOf("NEWCARD2")).bal === 1100);
  await pg.screenshot({ path: path.join(out, "3-reward.png") });
  await ev(pg, "closeX()"); await pay();
  check("paid: points on what was paid", (await ptsOf("NEWCARD2")).bal === 1100 + Math.floor(B2.total * 10), JSON.stringify(await ptsOf("NEWCARD2")));
  // paying twice can't add twice
  const before = (await ptsOf("NEWCARD2")).bal;
  await ev(pg, `ptsEarn("L2",{code:"NEWCARD2",name:"Maria Rossi"},50,"x")`); await wait(1500);
  check("points for a bill only once", (await ptsOf("NEWCARD2")).bal === before);
  // 3. a card used before points: no welcome again
  await bill("L3", 7, [{ n: "Lasagna", q: 1, p: 12 }]);
  await scan("OLDCARD3");
  check("card used before: no welcome offer, points only", await ev(pg, "!billOf(ordTickets()).disc&&xKind===\"pts\""));
  check("bill panel shows the card", await ev(pg, `document.querySelector('#oBody [data-f="loy"]').textContent.includes("Old Regular")`));
  await ev(pg, "closeX()");
  // the record
  const log = Object.values(hub.store.colls.get("loylog") ? Object.fromEntries(hub.store.colls.get("loylog")) : {}).map(r => r.data.k);
  check("record: welcome, scans, earns and reward", ["welcome", "scan", "earn", "redeem"].every(k => log.includes(k)), log.join(","));
  check("card not stored on the ticket (guests' QR pages read tickets)", !JSON.stringify(hub.store.get("tickets", "L1").data).includes("NEWCARD2"));
  // manager page
  await ev(pg, "openPtsMgr()"); await wait(300); await ev(pg, `ptsFind("NEWCARD2")`); await wait(1200); await ev(pg, "ptsRecent()"); await wait(1200);
  check("manager page: card look-up", await ev(pg, `$("xBody").textContent.includes("Maria Rossi")&&$("xBody").textContent.includes("Reward used")`));
  await pg.screenshot({ path: path.join(out, "4-manager.png"), fullPage: true });
  await ev(pg, "closeX();openAppMgr()"); await wait(500);
  check("App manager has the switch", await ev(pg, `!!$("aPtsOn")&&$("aPtsOn").checked`));
  await pg.screenshot({ path: path.join(out, "5-appmgr.png") });
  // 🎓 training: behaves like the real thing on this tablet, saves nothing
  await ev(pg, `${base}.doc("loyalty/TRAINCD4").set({code:"TRAINCD4",name:"Test Card",uses:0})`);
  await ev(pg, `localStorage.setItem("t57-train","1")`); await pg.reload();
  check("training: back on the till", await until(async () => (await pg.evaluate(() => document.body.dataset.hub)) === "till" && await ev(pg, "TRAIN===true&&ptsCfg.on===true")));
  await bill("T1", 8, [{ n: "Lasagna", q: 1, p: 12 }]); await scan("TRAINCD4");
  check("training: first scan welcome", await ev(pg, "!!billOf(ordTickets()).disc"));
  await ev(pg, "closeX()"); await pay();
  await bill("T2", 9, [{ n: "Lasagna", q: 1, p: 12 }]); await scan("TRAINCD4");
  check("training: second scan points, no welcome again", await ev(pg, `!billOf(ordTickets()).disc&&ptsCache.TRAINCD4.bal===114`), await ev(pg, "JSON.stringify(ptsCache.TRAINCD4)"));
  check("training: nothing saved", !hub.store.get("loypts", "TRAINCD4"));
  await ev(pg, `closeX();localStorage.removeItem("t57-train")`); await pg.reload();
  await until(async () => (await pg.evaluate(() => document.body.dataset.hub)) === "till" && await ev(pg, "TRAIN===false"));
  await ev(pg, "openAppMgr()"); await wait(800);
  // switch off: back to % every time
  await ev(pg, `$("aPtsOn").checked=false;saveApp(appForm())`);
  check("switching off from App manager works", await until(() => ev(pg, "ptsCfg.on===false")));
  check("…and keeps the rewards", await ev(pg, "ptsCfg.rw.length===2"));
  check("no page errors", !errs.length, errs.join(" | "));
  await browser.close(); mock.kill(); console.log(fails ? fails + " FAILED" : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("CRASH", e); mock.kill(); process.exit(1); });
