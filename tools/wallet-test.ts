// Test of the Apple Wallet card (supabase/functions/t57-takeway/wallet.ts) with a made-up database and a made-up certificate.
// Needs openssl. Run: deno run -A tools/wallet-test.ts [folder to leave the test card in]
import { unzipSync } from "npm:fflate@0.8.2";
import { type CardNow, walletCsr, walletPass, walletReady, walletService, walletSync, type WalletDeps } from "../supabase/functions/t57-takeway/wallet.ts";

const out = Deno.args[0] || Deno.makeTempDirSync(), f = (x: string) => out + "/" + x;
let bad = 0;
const ok = (name: string, v: unknown) => { console.log(v ? "ok  " : "FAIL", name); if (!v) bad++; };
const ssl = (...a: string[]) => { const r = new Deno.Command("openssl", { args: a, stdout: "piped", stderr: "piped" }).outputSync(); return { ok: r.success, out: new TextDecoder().decode(r.stdout) + new TextDecoder().decode(r.stderr) }; };

// ---------- a tiny stand-in for the t57_docs table ----------
type Row = { coll: string; id: string; data: any; updated_at: string };
const rows = new Map<string, Row>();
const put = (coll: string, id: string, data: any, at = Date.now()) => { rows.set(coll + "/" + id, { coll, id, data, updated_at: new Date(at).toISOString() }); };
class Q {
  fs: ((r: Row) => boolean)[] = []; del = false; max = 1e9;
  col(k: string) { return (r: any) => k.startsWith("data->>") ? r.data?.[k.slice(7)] : r[k]; }
  select() { return this; } delete() { this.del = true; return this; } order() { return this; }
  eq(k: string, v: unknown) { const c = this.col(k); this.fs.push((r) => c(r) === v); return this; }
  filter(k: string, _o: string, v: unknown) { return this.eq(k, v); }
  in(k: string, v: unknown[]) { const c = this.col(k); this.fs.push((r) => v.includes(c(r))); return this; }
  gt(k: string, v: string) { const c = this.col(k); this.fs.push((r) => c(r) > v); return this; }
  limit(n: number) { this.max = n; return this; }
  then(res: (x: unknown) => void) { const l = [...rows.values()].filter((r) => this.fs.every((x) => x(r))).slice(0, this.max); if (this.del) l.forEach((r) => rows.delete(r.coll + "/" + r.id)); res({ data: l, error: null }); }
}
let pts = { on: true, pct: 5 };
const told: string[][] = [];
const cardNow = async (code: string): Promise<CardNow | null> => {
  const c = rows.get("loyalty/" + code)?.data, p = rows.get("loypts/" + code)?.data;
  return c ? { code, name: c.off ? "" : c.name, off: !!c.off, pct: pts.pct, on: pts.on, per: 10, rw: [{ pts: 500, t: "Free garlic pizza" }, { pts: 1000, t: "Free dessert (any one)" }], bal: p?.bal || 0, wel: !!p?.wel } : null;
};
const d: WalletDeps = {
  sb: { from: () => new Q() }, secret: "test-secret", base: "https://x.test/functions/v1/t57-takeway", site: "https://trattoria57.co.uk",
  getDoc: async (c, i) => rows.get(c + "/" + i)?.data ?? null, putDoc: async (c, i, v) => put(c, i, v),
  claim: async (c, i, v) => rows.has(c + "/" + i) ? false : (put(c, i, v), true), cardNow, rules: async () => pts, cer: "",
  push: async (t) => { told.push(t); return []; },
};
const CODE = "K7QM4X2P", TYPE = "pass.uk.co.trattoria57.loyalty", DEVICE = "abcdef0123456789abcdef0123456789", PUSH = "ab".repeat(32);
put("loyalty", CODE, { code: CODE, name: "Zoë Rossi" }, Date.now() - 1e6);
put("loypts", CODE, { bal: 735, wel: 1 }, Date.now() - 1e6);

// ---------- before the certificate ----------
ok("switched off without a certificate", !(await walletReady(d)) && (await walletPass(d, CODE)).status === 404);
const csrs = await Promise.all([walletCsr(d), walletCsr(d)]), csr = await csrs[0].text();
Deno.writeTextFileSync(f("t.csr"), csr);
const vr = ssl("req", "-in", f("t.csr"), "-verify", "-noout", "-subject", "-text");
ok("signing request is valid, 2048 bit, SHA-256", vr.ok && vr.out.includes("2048 bit") && vr.out.includes("sha256With"));
const pub = (x: string) => { Deno.writeTextFileSync(f("p.csr"), x); return ssl("req", "-in", f("p.csr"), "-noout", "-pubkey").out; };
ok("two downloads at once give the same key", pub(csr) === pub(await csrs[1].text()) && pub(csr) === pub(await (await walletCsr(d)).text()));
ok("the saved key is not readable", !JSON.stringify(rows.get("walletkey/main")).includes("PRIVATE") && !atob(rows.get("walletkey/main")!.data.box).includes("\x2a\x86\x48\x86\xf7"));

// ---------- a made-up "Apple" signs it ----------
ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", f("ca.key"), "-out", f("ca.pem"), "-subj", "/CN=Test CA", "-days", "30");
Deno.writeTextFileSync(f("t.pub"), pub(csr));
const mk = ssl("x509", "-new", "-force_pubkey", f("t.pub"), "-CA", f("ca.pem"), "-CAkey", f("ca.key"), "-set_serial", "57", "-days", "30", "-out", f("pass.pem"), "-subj", `/UID=${TYPE}/CN=Pass Type ID: ${TYPE}/OU=TEAM123456/O=Test/C=GB`);
if (!mk.ok) console.log(mk.out);
ssl("x509", "-in", f("pass.pem"), "-outform", "der", "-out", f("pass.cer"));
const cer = btoa(String.fromCharCode(...Deno.readFileSync(f("pass.cer"))));
ok("another key's certificate is refused", !(await walletReady({ ...d, cer: btoa(String.fromCharCode(...(ssl("x509", "-in", f("ca.pem"), "-outform", "der", "-out", f("ca.cer")), Deno.readFileSync(f("ca.cer"))))) })));
d.cer = cer;
ok("switched on with the certificate", await walletReady(d));

// ---------- the card ----------
const r = await walletPass(d, CODE.toLowerCase()), zip = new Uint8Array(await r.arrayBuffer());
Deno.writeFileSync(f("trattoria57.pkpass"), zip);
ok("served as a Wallet card", r.status === 200 && r.headers.get("content-type") === "application/vnd.apple.pkpass");
const un = unzipSync(zip), txt = (k: string) => new TextDecoder().decode(un[k]), pass = JSON.parse(txt("pass.json")), man = JSON.parse(txt("manifest.json"));
for (const [k, v] of Object.entries(un)) Deno.writeFileSync(f(k), v);
let sums = Object.keys(man).length === Object.keys(un).length - 2;
for (const [k, v] of Object.entries(man)) if ([...new Uint8Array(await crypto.subtle.digest("SHA-1", un[k] as BufferSource))].map((x) => x.toString(16).padStart(2, "0")).join("") !== v) sums = false;
ok("manifest lists every file with the right checksum", sums);
const sv = ssl("cms", "-verify", "-binary", "-inform", "DER", "-in", f("signature"), "-content", f("manifest.json"), "-CAfile", f("ca.pem"), "-purpose", "any", "-out", f("x"));
ok("signature checks out", sv.ok); if (!sv.ok) console.log(sv.out);
ok("Apple's G4 certificate is inside", ssl("pkcs7", "-inform", "DER", "-in", f("signature"), "-print_certs", "-noout").out.includes("OU = G4") || ssl("pkcs7", "-inform", "DER", "-in", f("signature"), "-print_certs", "-noout").out.includes("OU=G4"));
ok("till barcode", pass.barcodes[0].message === "T57" + CODE && pass.barcodes[0].format === "PKBarcodeFormatCode128");
ok("type and team come from the certificate", pass.passTypeIdentifier === TYPE && pass.teamIdentifier === "TEAM123456");
ok("points, next reward, ready reward, accents", pass.storeCard.primaryFields[0].value === 735 && pass.storeCard.headerFields[0].value === "265 to go" && pass.storeCard.secondaryFields[1].value === "Free garlic pizza" && pass.storeCard.secondaryFields[0].value === "Zoë Rossi");
ok("unknown card", (await walletPass(d, "AAAAAAAA")).status === 404 && (await walletPass(d, "../../x")).status === 404);

// ---------- Apple's web service ----------
const auth = { authorization: "ApplePass " + pass.authenticationToken }, base = pass.webServiceURL;
const call = (method: string, path: string, h: Record<string, string> = {}, body?: string) => { const u = new URL(base + path); return walletService(d, new Request(u, { method, headers: h, body }), u.pathname.slice(u.pathname.indexOf("/wallet/") + 8)); };
const reg = `v1/devices/${DEVICE}/registrations/${TYPE}`;
await walletSync(d);   // the first check only notes the time
ok("sign-up needs the card's own key", (await call("POST", `${reg}/${CODE}`, { authorization: "ApplePass nope" }, JSON.stringify({ pushToken: PUSH }))).status === 401);
ok("sign-up: 201, then 200", (await call("POST", `${reg}/${CODE}`, auth, JSON.stringify({ pushToken: PUSH }))).status === 201 && (await call("POST", `${reg}/${CODE}`, auth, JSON.stringify({ pushToken: PUSH }))).status === 200);
const l1 = await (await call("GET", reg)).json();
ok("list of cards", l1.serialNumbers[0] === CODE);
ok("nothing new since then: 204", (await call("GET", `${reg}?passesUpdatedSince=${l1.lastUpdated}`)).status === 204);
ok("no changes, nobody told", (await walletSync(d)) === 0 && told.length === 0);
await new Promise((s) => setTimeout(s, 1100));
put("loypts", CODE, { bal: 1040, wel: 1 });
ok("points changed: the phone is told", (await walletSync(d)) === 1 && told.at(-1)![0] === PUSH);
ok("and asks for the card: changed", (await (await call("GET", `${reg}?passesUpdatedSince=${l1.lastUpdated}`)).json()).serialNumbers[0] === CODE);
const np = await call("GET", `v1/passes/${TYPE}/${CODE}`, auth), nj = JSON.parse(new TextDecoder().decode(unzipSync(new Uint8Array(await np.arrayBuffer()))["pass.json"]));
ok("new card has the new points", nj.storeCard.primaryFields[0].value === 1040 && nj.storeCard.headerFields[0].value === "Ready");
ok("not changed since: 304", (await call("GET", `v1/passes/${TYPE}/${CODE}`, { ...auth, "if-modified-since": np.headers.get("last-modified")! })).status === 304);
ok("the card needs its own key", (await call("GET", `v1/passes/${TYPE}/${CODE}`)).status === 401);
pts = { on: false, pct: 5 };
const before = told.length; await walletSync(d);
ok("points switched off: every phone is told, the card says 5% off", told.length === before + 1 && JSON.parse(new TextDecoder().decode(unzipSync(new Uint8Array(await (await call("GET", `v1/passes/${TYPE}/${CODE}`, auth)).arrayBuffer()))["pass.json"])).storeCard.primaryFields[0].value === "5% off");
put("loyalty", CODE, { code: CODE, off: true });
const off = JSON.parse(new TextDecoder().decode(unzipSync(new Uint8Array(await (await call("GET", `v1/passes/${TYPE}/${CODE}`, auth)).arrayBuffer()))["pass.json"]));
ok("deleted card: cancelled, no name, can't be added again", off.voided === true && !JSON.stringify(off).includes("Zo") && (await walletPass(d, CODE)).status === 404);
ok("phone removes the card", (await call("DELETE", `${reg}/${CODE}`, auth)).status === 200 && !rows.has(`walletreg/${DEVICE}.${CODE}`));
console.log(bad ? `\n${bad} FAILED` : "\nall passed"); Deno.exit(bad ? 1 : 0);
