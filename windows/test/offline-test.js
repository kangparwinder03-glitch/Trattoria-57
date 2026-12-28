// A tablet with no connection for a long time: no order, payment or change may ever be thrown away.
//   node test/offline-test.js [index.html]      (needs Playwright + Chromium)
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const out = path.join(__dirname, "out-offline"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const DB = 54351, WEB = 54352;
const mock = spawn(process.execPath, [path.join(__dirname, "mock.js"), out, String(DB)], { stdio: "inherit" });
const docs = path.join(__dirname, "..", "..", "docs");
let html = fs.readFileSync(process.argv[2] || path.join(docs, "index.html"), "utf8"); const i = html.indexOf("\n", html.indexOf('"use strict";', html.indexOf("<script>\n(function(){"))) + 1;
html = html.slice(0, i) + "window.__ev=s=>eval(s);\n" + html.slice(i);
http.createServer((q, s) => { const p = new URL(q.url, "http://x").pathname;
  if (p === "/") { s.writeHead(200, { "Content-Type": "text/html" }); return s.end(html); }
  fs.readFile(path.join(docs, p), (e, b) => { s.writeHead(e ? 404 : 200); s.end(b); }); }).listen(WEB, "127.0.0.1");
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  — " + info : "")); if (!ok) fails++; };
const all = () => new Promise(ok => http.get(`http://127.0.0.1:${DB}/__all`, r => { const p = []; r.on("data", d => p.push(d)); r.on("end", () => ok(JSON.parse(Buffer.concat(p).toString()))); }));
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(200); } return false; }

(async () => {
  await wait(500);
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } }), pg = await ctx.newPage();
  pg.on("pageerror", e => check("no page errors", false, e.message));
  let mode = "ok"; const seen = [];
  await ctx.route("https://cdn.jsdelivr.net/**", r => r.fulfill({ contentType: "application/javascript", body: fs.readFileSync(path.join(__dirname, "mocklib.js"), "utf8") }));
  await ctx.route(`http://127.0.0.1:${DB}/**`, async r => { const b = r.request().postData() || "", m = r.request().method();
    if (m === "POST") seen.push(b);
    if (mode === "off") return r.abort("internetdisconnected");
    if (mode === "refuse" && b.includes('"bad1"')) return r.fulfill({ status: 400, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: '{"message":"refused"}' });
    if (mode === "lostanswer" && m === "POST" && b.includes('"late1"')) { await r.fetch(); return r.abort("connectionreset"); }
    return r.continue(); });
  await ctx.route(/supabase\.co|ipify/, r => r.abort());
  await pg.clock.install();
  await pg.addInitScript(() => { window.__MOCK_BASE = "http://127.0.0.1:54351"; });
  await pg.goto(`http://127.0.0.1:${WEB}/`);
  const ev = s => pg.evaluate(s => window.__ev(s), s);
  const pass = async sec => { for (let t = 0; t < sec; t += 5) { await pg.clock.runFor(5000); await wait(25); } };
  await until(async () => { await pg.clock.runFor(500); return pg.isVisible("#lgEmail"); });
  await pg.fill("#lgEmail", "test@t57.local"); await pg.fill("#lgPass", "pw"); await pg.click("#loginOv button[type=submit]");
  check("tablet signed in", await until(async () => { await pg.clock.runFor(500); return ev("!!db&&tickets.length>0"); }));
  const order = (id, label) => ev(`(()=>{const t={id:"${id}",date:dateKey,tables:[1],station:"kitchen",label:"${label}",items:[{n:"Pizza Margherita",q:1,p:11.5,c:"m"}],note:"",status:"new",createdAt:Date.now(),updatedAt:Date.now(),closed:false,no:90,covers:2};tickets.push(t);return putTicket(t)})()`);
  const banner = () => pg.evaluate(() => (document.getElementById("obx") || {}).textContent || "");

  // half an hour with no connection
  mode = "off";
  await order("o1", "Table 1"); await order("o2", "Table 2"); await order("o3", "Table 3");
  await ev(`patchTicket(tickets.find(t=>t.id==="t1"),{note:"paid while offline"})`); await pass(5);
  await pass(1800);
  const w = await ev("outbox.map(q=>q.id).sort().join()");
  check("30 minutes offline: every order and change still waiting", w === "o1,o2,o3,t1", w || "nothing left");
  const b = await banner(); check("a warning stays up and names the tables", /NOT SENT for (29|30|31) min/.test(b) && b.includes("Table 1"), b);
  await pg.screenshot({ path: path.join(out, "not-sent.png") });
  await pg.reload(); await until(async () => { await pg.clock.runFor(500); return ev("!!db"); });
  check("still there after the tablet is restarted", (await ev("outbox.length")) === 4);
  mode = "ok"; await pass(30);
  let d = await all();
  check("connection back: all sent, nothing missing", ["o1", "o2", "o3"].every(x => d["tickets/" + x]) && d["tickets/t1"].data.note === "paid while offline" && (await ev("outbox.length")) === 0, "waiting " + await ev("outbox.length"));
  check("the warning goes away", (await banner()) === "");

  // one change the database keeps refusing: the others go as normal
  mode = "refuse"; await order("bad1", "Table 8"); await pass(200); await order("ok1", "Table 9"); await pass(10);
  d = await all();
  check("one refused order: the next ones still go straight away", !!d["tickets/ok1"] && (await ev("outbox.map(q=>q.id).join()")) === "bad1");
  mode = "ok"; await pass(10); d = await all();
  check("and the refused one goes once it's accepted", !!d["tickets/bad1"]);

  // the order arrived but the answer got lost: never sent (and printed) a second time
  mode = "lostanswer"; await order("late1", "Table 5"); mode = "ok2"; seen.length = 0;
  await pg.evaluate(() => 0); await until(async () => !!(await all())["tickets/late1"]);
  await new Promise(ok => { const r = http.request({ host: "127.0.0.1", port: DB, path: "/rest/v1/rpc/t57_merge", method: "POST", headers: { Authorization: "Bearer tok-1" } }, x => { x.resume(); x.on("end", ok); }); r.end(JSON.stringify({ c: "tickets", i: "late1", patch: { printed: 5 } })); });
  await ev("flushOutbox()"); await pass(20); d = await all();
  check("answer lost on the way: not sent twice, so not printed twice", d["tickets/late1"].data.printed === 5 && (await ev("outbox.length")) === 0);

  // paid while the order itself is on its way: both arrive
  await ev(`(()=>{const t={id:"p1",date:dateKey,tables:[1],station:"kitchen",label:"Table 6",items:[{n:"Pizza Margherita",q:1,p:11.5,c:"m"}],note:"",status:"new",createdAt:Date.now(),updatedAt:Date.now(),closed:false,no:91,covers:2};tickets.push(t);queueWrite("set","p1",t);flushOutbox();queueWrite("update","p1",{closed:true,updatedAt:Date.now()})})()`);
  await pass(20); d = await all();
  check("a change made while the order is being sent isn't lost", d["tickets/p1"] && d["tickets/p1"].data.closed === true);

  // the tablet's own storage is full
  mode = "off"; await pg.evaluate(() => { const p = Storage.prototype, o = p.setItem; p.setItem = function (k, v) { if (/outbox/.test(k)) throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
  await order("s1", "Table 7"); await pass(10);
  check("tablet storage full: it says so and doesn't refresh itself", /storage is full/.test(await banner()) && await ev(`(()=>{const h=location.href;newVersion("99999999999999");return h===location.href&&!document.getElementById("updBtn")})()`));
  mode = "ok"; await pass(10); check("and it's sent when the connection is back", !!(await all())["tickets/s1"]);

  await browser.close(); mock.kill("SIGTERM");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("CRASH", e); mock.kill(); process.exit(1); });
