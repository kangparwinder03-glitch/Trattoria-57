// Tests the restaurant hub on its own (no window): first copy from online, tablets saving and reading,
// live updates, copying changes up, picking up QR orders saved online, restart keeps everything.
//   node test/hub-test.js
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http");
const out = path.join(__dirname, "out-hub"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
process.env.T57_SUPA_BASE = "http://127.0.0.1:54331";
process.env.T57_IPIFY = "http://127.0.0.1:54331/ipify";
process.env.T57_HUB_PORT = "57571";
const { Hub, Store } = require("../src/hub");
const mock = spawn(process.execPath, [path.join(__dirname, "mock.js"), out, "54331"], { stdio: "inherit" });
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (info ? "  — " + info : "")); if (!ok) fails++; };
function call(method, p, body, tok) {
  return new Promise((ok, bad) => {
    const req = http.request({ agent: false, host: "127.0.0.1", port: 57571, path: p, method, headers: Object.assign({ "Content-Type": "application/json" }, tok ? { Authorization: "Bearer " + tok } : {}) }, res => {
      const parts = []; res.on("data", d => parts.push(d)); res.on("end", () => { const t = Buffer.concat(parts).toString(); let j = null; try { j = JSON.parse(t); } catch (e) {} ok({ status: res.statusCode, j, t }); });
    });
    req.on("error", bad); if (body) req.write(JSON.stringify(body)); req.end();
  });
}
const mockCall = (method, p, body) => new Promise((ok, bad) => {
  const req = http.request({ agent: false, host: "127.0.0.1", port: 54331, path: p, method, headers: { "Content-Type": "application/json" } }, res => {
    const parts = []; res.on("data", d => parts.push(d)); res.on("end", () => ok(JSON.parse(Buffer.concat(parts).toString() || "null")));
  });
  req.on("error", bad); if (body) req.write(JSON.stringify(body)); req.end();
});

(async () => {
  await wait(600);
  const dir = path.join(out, "hubdata");
  let hub = new Hub({ dir, site: "http://127.0.0.1:9/", onLog: t => console.log("   hub: " + t) });
  check("hub starts", await hub.start());
  let r = await call("GET", "/hub/ping");
  check("not ready before the first copy", r.j && r.j.ready === false);
  // nothing can be saved before the first copy (it used to overwrite that day's bookings online)
  let early = null; try { hub.op({ op: "set", coll: "plan23", id: "2031-01-02", data: { bookings: {} } }); } catch (e) { early = e; }
  check("saving before the first copy is refused", early && early.status === 503);
  // an older version could still have saved one before the first copy: online data is kept, local changes laid over it
  hub.store.put("tickets", "t3", { note: "here" });
  hub.online.setCreds({ email: "test@t57.local", pass: "pw" });
  for (let i = 0; i < 40 && !hub.store.meta.imported; i++) await wait(250);
  check("first copy from online", hub.store.meta.imported && hub.store.size >= 9, hub.store.size + " records");
  r = await call("GET", "/hub/ping"); check("ready after the first copy", r.j && r.j.ready === true);
  const pre = hub.store.get("tickets", "t3");
  check("a change saved before the first copy keeps the online data", pre && pre.data && pre.data.note === "here" && pre.data.station === "bar" && pre.data.label === "Table 4", JSON.stringify(pre && pre.data));

  // the app page, with the hub marker
  r = await call("GET", "/");
  check("serves the restaurant app (copy from the installer when offline)", r.status === 200 && r.t.includes("window.T57_HUB") && r.t.includes("makeHubDb"));
  check("the till's own screen gets its key, only on this computer", r.t.includes('"token"'));

  // linking a tablet
  r = await call("POST", "/hub/api", { op: "list", coll: "tickets" });
  check("refuses tablets that aren't linked", r.status === 401);
  r = await call("POST", "/hub/pair", { email: "test@t57.local", password: "nope" });
  check("wrong password refused", r.status === 401);
  r = await call("POST", "/hub/pair", { email: "Test@t57.local", password: "pw" });
  const tok = r.j && r.j.token; check("tablet linked with the restaurant login", !!tok);

  // live updates
  const evs = [];
  const es = http.get({ host: "127.0.0.1", port: 57571, path: "/hub/events?t=" + tok }, res => { res.on("data", d => evs.push(String(d))); });
  await wait(300);
  r = await call("POST", "/hub/api", { op: "set", coll: "tickets", id: "new1", data: { station: "kitchen", date: "2031-01-01", label: "Table 7", items: [{ n: "Pizza", q: 1 }] } }, tok);
  check("tablet saves an order", r.status === 200 && r.j.t);
  r = await call("POST", "/hub/api", { op: "merge", coll: "tickets", id: "new1", patch: { paid: true } }, tok);
  r = await call("POST", "/hub/api", { op: "list", coll: "tickets", where: [["date", "==", "2031-01-01"]] }, tok);
  check("tablet reads it back, with the change", r.j && r.j.length === 1 && r.j[0].data.paid === true && r.j[0].data.label === "Table 7");
  r = await call("POST", "/hub/api", { op: "claim", coll: "claims", id: "pno-1", data: {} }, tok);
  const r2 = await call("POST", "/hub/api", { op: "claim", coll: "claims", id: "pno-1", data: {} }, tok);
  check("takeaway numbers can't be taken twice", r.j.ok === true && r2.j.ok === false);
  await wait(300);
  check("other tablets hear about it at once", evs.join("").includes('"id":"new1"') && evs.join("").includes('"paid":true'));

  // copied up
  await wait(4500);
  let online = await mockCall("GET", "/__all");
  check("the change went online within seconds", online["tickets/new1"] && online["tickets/new1"].data.paid === true);
  check("the tablets can find this computer (heartbeat online)", online["hub/main"] && online["hub/main"].data.pub === "203.0.113.7" && online["hub/main"].data.at > 0);

  // a customer's QR order saved online gets picked up
  await mockCall("POST", "/__put", { coll: "tickets", id: "qr1", data: { qr: true, hold: true, station: "kitchen", date: "2031-01-01", label: "Table 3" } });
  for (let i = 0; i < 80 && !hub.store.get("tickets", "qr1"); i++) await wait(250);
  check("customer's QR order picked up from online", !!hub.store.get("tickets", "qr1"));
  await wait(300);
  check("and tablets hear about it", evs.join("").includes('"id":"qr1"'));

  // deleting
  await call("POST", "/hub/api", { op: "del", coll: "tickets", id: "new1" }, tok);
  await wait(4500);
  online = await mockCall("GET", "/__all");
  check("deletes go online too", !online["tickets/new1"]);

  // the printers on this computer
  const pl = hub.printList("tickets", [["station", "kitchen"]], { unprinted: true, since: 1 });
  check("printers see what still needs printing", pl.some(([i]) => i === "t1") && !pl.some(([i]) => i === "t5"), pl.map(x => x[0]).join(","));

  // the same day changed on the till and online within seconds (a table paid here while a customer books on the website): both are kept
  const plan = async i => ((await mockCall("GET", "/__all"))["plan23/" + i] || { data: {} }).data;
  for (const [n, first] of [["2031-02-01", "till"], ["2031-02-02", "website"]]) {
    await mockCall("POST", "/__put", { coll: "plan23", id: n, data: { "b:13": { time: "19:00", walkin: true }, "b:2": { time: "20:00" } } });
    await hub.online.cycle(); for (let k = 0; k < 20 && !hub.store.get("plan23", n); k++) { await wait(200); await hub.online.cycle(); }
    const paid = () => call("POST", "/hub/api", { op: "merge", coll: "plan23", id: n, patch: { "b:13": null, "d:x": { paidAt: 1 } } }, tok);
    const web = async () => { const d = await plan(n); d["b:7"] = { time: "18:30", web: true }; return mockCall("POST", "/__put", { coll: "plan23", id: n, data: d }); };
    if (first === "till") { await paid(); await wait(30); await web(); } else { await web(); await wait(30); await paid(); }
    for (let k = 0; k < 40 && hub.store.dirty.size; k++) { await wait(250); await hub.online.cycle(); }
    await hub.online.cycle();
    const good = d => d["b:13"] === null && !!d["d:x"] && !!(d["b:7"] || {}).web && !!d["b:2"];
    const on = await plan(n), here = hub.store.get("plan23", n).data;
    check(`table paid on the till + website booking in the same moment (${first} first): both kept online and here`, good(on) && good(here), good(on) && good(here) ? "" : JSON.stringify({ on, here }));
  }

  // no internet: changes wait, then go up
  hub.online.setCreds(null);
  await call("POST", "/hub/api", { op: "set", coll: "tickets", id: "off1", data: { label: "while offline" } }, tok);
  await call("POST", "/hub/api", { op: "merge", coll: "plan23", id: "2031-02-01", patch: { "b:2": null } }, tok);
  { const d = await plan("2031-02-01"); d["b:9"] = { time: "21:00", web: true }; await mockCall("POST", "/__put", { coll: "plan23", id: "2031-02-01", data: d }); }
  await wait(3500);
  check("change waits on this computer while offline", hub.store.dirty.has("tickets/off1"));

  // the disk is full: an order is only called saved once it really is (online), and refused if that fails too
  hub.online.setCreds({ email: "test@t57.local", pass: "pw" });
  for (let k = 0; k < 40 && (hub.store.dirty.size || !hub.online.ok); k++) await wait(250);
  { const real = { a: fs.appendFileSync, w: fs.writeFileSync }, full = () => { throw Object.assign(new Error("no space left"), { code: "ENOSPC" }); };
    fs.appendFileSync = (f, ...x) => /journal/.test(f) ? full() : real.a(f, ...x); const op = fs.openSync; fs.openSync = (f, ...x) => /data\.json\.gz/.test(f) ? full() : op(f, ...x);
    r = await call("POST", "/hub/api", { op: "set", coll: "tickets", id: "full1", data: { label: "disk full" } }, tok);
    online = await mockCall("GET", "/__all");
    check("disk full: the order is online before the tablet hears 'saved'", r.status === 200 && r.j.t && !!online["tickets/full1"] && !!hub.store.get("tickets", "full1"));
    r = await call("POST", "/hub/api", { op: "merge", coll: "tickets", id: "full1", patch: { paid: true } }, tok);
    online = await mockCall("GET", "/__all");
    check("disk full: a payment too, the rest of the order kept", r.status === 200 && online["tickets/full1"].data.paid === true && online["tickets/full1"].data.label === "disk full");
    r = await call("GET", "/hub/ping"); check("disk full: the tablets are told", r.j.disk === false && r.j.ready === true);
    const c = hub.online.creds; hub.online.creds = null; hub.online.token = null;
    r = await call("POST", "/hub/api", { op: "set", coll: "tickets", id: "full2", data: { label: "disk full, no internet" } }, tok);
    check("disk full and no internet: never called saved", r.status === 503 && !hub.store.get("tickets", "full2"), "HTTP " + r.status);
    hub.online.creds = c; fs.appendFileSync = real.a; fs.openSync = op;
    r = await call("POST", "/hub/api", { op: "set", coll: "tickets", id: "full3", data: { label: "space again" } }, tok);
    const again = new Store(dir + "/data-copy-" + (fs.cpSync(path.join(dir, "data"), dir + "/data-copy-1", { recursive: true }), 1));
    check("space again: saved here as before, with what came in meanwhile", r.status === 200 && !!again.get("tickets", "full1") && !!again.get("tickets", "full3") && !hub.store.diskBad);
  }
  hub.online.setCreds(null);
  await call("POST", "/hub/api", { op: "set", coll: "tickets", id: "off1", data: { label: "while offline" } }, tok);

  // restart: everything still there, waiting changes still go up
  es.destroy();
  await hub.stop();
  hub = new Hub({ dir, site: "http://127.0.0.1:9/", onLog: t => console.log("   hub: " + t) });
  check("hub starts again", await hub.start());
  check("everything kept after a restart", !!hub.store.get("tickets", "qr1") && !hub.store.get("tickets", "new1") && hub.store.dirty.has("tickets/off1"));
  r = await call("POST", "/hub/api", { op: "get", coll: "tickets", id: "off1" }, tok);
  check("linked tablets stay linked", r.status === 200 && r.j && r.j.data.label === "while offline");
  hub.online.setCreds({ email: "test@t57.local", pass: "pw" });
  await wait(3000);
  online = await mockCall("GET", "/__all");
  check("waiting change sent once back online", online["tickets/off1"] && hub.store.dirty.size === 0, "waiting " + hub.store.dirty.size);
  { const d = await plan("2031-02-01"), h = hub.store.get("plan23", "2031-02-01").data;
    check("table cleared here with no internet, restart, website booking meanwhile: both kept", d["b:2"] === null && h["b:2"] === null && !!d["b:9"] && !!h["b:9"], JSON.stringify(Object.keys(d))); }
  await hub.stop();
  online = await mockCall("GET", "/__all");
  check("closing the app tells the tablets to carry on online", online["hub/main"].data.at === 0);
  mock.kill("SIGTERM");
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("CRASH", e); mock.kill(); process.exit(1); });
