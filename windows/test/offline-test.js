// The internet goes down (the Wi-Fi stays on): a tablet on the website moves to the till computer by itself,
// bringing the order it couldn't send, and the printers get it from the till.
//   node test/offline-test.js      (needs Playwright + Chromium)
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { chromium } = require("playwright");
const out = path.join(__dirname, "out-offline"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const IP = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === "IPv4" && !a.internal).address;
const MOCK = `http://${IP}:54351`;
process.env.T57_SUPA_BASE = MOCK;
process.env.T57_IPIFY = MOCK + "/ipify";
process.env.T57_HUB_PORT = "57591";
process.env.T57_SUPA_LIB_FILE = path.join(__dirname, "mocklib.js");
const { Hub } = require("../src/hub");
const mock = spawn(process.execPath, [path.join(__dirname, "mock.js"), out, "54351"], { stdio: "inherit", env: Object.assign({}, process.env, { MOCK_HOST: "0.0.0.0" }) });

// the website (its own address, like the real one), pointed at the pretend database, with a test hook
const docs = path.join(__dirname, "..", "..", "docs"), site = path.join(out, "site"); fs.mkdirSync(site);
for (const f of fs.readdirSync(docs)) fs.copyFileSync(path.join(docs, f), path.join(site, f));
let html = fs.readFileSync(path.join(site, "index.html"), "utf8"); const i = html.indexOf("\n", html.indexOf('"use strict";', html.indexOf("<script>\n(function(){"))) + 1;
html = html.slice(0, i) + "window.__ev=s=>eval(s);\n" + html.slice(i);
fs.writeFileSync(path.join(site, "index.html"), html);   // the till serves this copy (with the hook)
const web = html.replace('const SUPA_URL="https://uzrkewizkqdnqpovwune.supabase.co"', `const SUPA_URL="${MOCK}"`)
  .replace("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js", "/mocklib.js")
  .replace("https://api.ipify.org?format=json", MOCK + "/ipify");
http.createServer((q, s) => { const p = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
  if (p === "index.html") { s.writeHead(200, { "Content-Type": "text/html" }); return s.end(web); }
  if (p === "mocklib.js") { s.writeHead(200); return s.end(fs.readFileSync(path.join(__dirname, "mocklib.js"))); }
  fs.readFile(path.join(site, p), (e, b) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200); s.end(b); }); }).listen(54352, "127.0.0.1");

const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  — " + info : "")); if (!ok) fails++; };
const get = p => new Promise(ok => http.get(MOCK + p, r => { const b = []; r.on("data", d => b.push(d)); r.on("end", () => ok(JSON.parse(Buffer.concat(b).toString() || "null"))); }));
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }

(async () => {
  await wait(700);
  const hub = new Hub({ dir: path.join(out, "hubdata"), site: "http://127.0.0.1:54352/", onLog: t => console.log("   till: " + t) });
  await hub.start(); hub.online.setCreds({ email: "test@t57.local", pass: "pw" });
  check("till ready and findable online", await until(async () => hub.store.meta.imported && ((await get("/__all"))["hub/main"] || { data: {} }).data.at > 0));

  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  // an Android tablet on the website (Android ones stay on the website normally, so this is the case that needed help)
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" });
  await ctx.addInitScript(m => { if (location.port === "54352") window.__MOCK_BASE = m; if (location.port === "54352" && !localStorage.getItem("t57-auth")) localStorage.setItem("t57-auth", JSON.stringify({ access_token: "tok-test", user: { email: "test@t57.local" } })); }, MOCK);
  const pg = await ctx.newPage();
  pg.on("pageerror", e => console.log("   tablet error: " + e.message));
  await pg.goto("http://127.0.0.1:54352/#floor");
  check("tablet works on the website", await until(() => pg.evaluate(() => !!window.__ev("db") && !document.body.dataset.hub)));
  check("tablet remembers the till computer and its linking key", await until(() => pg.evaluate(() => { const t = JSON.parse(localStorage.getItem("t57-till") || "null"); return !!(t && t.url && t.key); })));
  await pg.evaluate(() => window.__ev(`state.bookings[5]={time:"19:00",notes:"",guests:[{name:"Test Offline",phone:""}],email:"",status:"confirmed",size:2,walkin:false};render();save()`));
  await wait(1500);

  // the internet goes down
  await get("/__net?down=1");
  const day = await pg.evaluate(() => window.__ev("dateKey"));
  await pg.evaluate(() => window.__ev(`putTicket({id:"off-1",station:"kitchen",date:dateKey,createdAt:Date.now(),label:"Table 5",no:31,items:[{n:"Margherita",q:1,p:9}]})`));
  check("order waits on the tablet", await until(() => pg.evaluate(() => window.__ev("outbox.length") > 0 || location.port !== "54352"), 15000));
  check("tablet moves to the till computer by itself", await until(() => pg.evaluate(() => location.port === "57591"), 30000), await pg.evaluate(() => location.href.slice(0, 60)));
  check("links itself (no password asked)", await until(() => pg.evaluate(() => document.body.dataset.hub === "till"), 15000) && !(await pg.isVisible("text=Link this tablet to the till")));
  check("the address is tidied (nothing carried left in it)", await pg.evaluate(() => location.hash.indexOf("t57h") < 0), await pg.evaluate(() => location.hash));
  check("the order it couldn't send reaches the till", await until(() => !!hub.store.get("tickets", "off-1"), 15000));
  const pl = hub.printList("tickets", [["station", "kitchen"], ["date", day]], { unprinted: true, since: 1 });
  check("and is waiting for the kitchen printer", pl.some(([id]) => id === "off-1"));
  check("today's floor came too", await pg.evaluate(() => !!window.__ev("state.bookings[5]")));
  check("it's saved on the till", await until(() => !!((hub.store.get("plan23", day) || { data: {} }).data || {})["b:5"], 10000));
  await pg.evaluate(() => window.__ev(`putTicket({id:"off-2",station:"bar",date:dateKey,createdAt:Date.now(),label:"Table 5",no:32,items:[{n:"Peroni",q:2,p:6}]})`));
  check("new orders go straight to the till, no internet needed", await until(() => !!hub.store.get("tickets", "off-2"), 5000));
  await pg.screenshot({ path: path.join(out, "tablet-on-till-no-internet.png") });
  await pg.reload();
  check("a reload with no internet still works from the till", await until(() => pg.evaluate(() => document.body.dataset.hub === "till" && window.__ev("tickets.some(t=>t.id==='off-2')")), 15000));

  // back online: the till sends it all up
  await get("/__net?down=0");
  hub.online.kick(100);
  check("internet back: the orders go online", await until(async () => { const a = await get("/__all"); return !!a["tickets/off-1"] && !!a["tickets/off-2"]; }, 25000));
  await browser.close(); await hub.stop(); mock.kill("SIGTERM");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("CRASH", e); mock.kill(); process.exit(1); });
