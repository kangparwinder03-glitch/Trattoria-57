// The loyalty card in Apple Wallet: the same card and barcode as the app's (coll "loyalty"), as a .pkpass file.
//   GET ?a=pass&code=XXXXXXXX → the card, to add to Wallet       GET ?a=walletcsr → the signing request to upload to Apple
//   /wallet/v1/…              → Apple's own web service for cards: phones sign up for changes and fetch the new card
//
// Nothing shows anywhere until the restaurant's certificate is in wallet-cert.ts and matches the key made here.
// The private key is made by this function the first time the signing request is downloaded, and is kept in the database
// (coll "walletkey") encrypted with a key that only this function has. Nobody ever has to copy or paste it.
//
// Updates: the till only changes points in the database. walletSync (part of the regular check, about once a minute while
// anyone is on the website or a tablet is on, every 5 minutes otherwise) finds the cards that changed and tells Apple,
// and the phone then asks for the new card. A customer can also pull down on the back of the card to refresh it.
import forge from "npm:node-forge@1.7.0";
import { zipSync } from "npm:fflate@0.8.2";
import { PASS_CER } from "./wallet-cert.ts";
import { WALLET_PICS, WWDR_G4 } from "./wallet-pics.ts";

// deno-lint-ignore no-explicit-any
type Doc = Record<string, any>;
export type Reward = { pts: number; t: string };
export type CardNow = { code: string; name: string; off: boolean; pct: number; on: boolean; per: number; rw: Reward[]; bal: number; wel: boolean };
export type WalletDeps = {
  // deno-lint-ignore no-explicit-any
  sb: any; secret: string; base: string; site: string;
  getDoc(coll: string, id: string): Promise<Doc | null>;
  putDoc(coll: string, id: string, data: Doc): Promise<void>;
  claim(coll: string, id: string, data: Doc): Promise<boolean>;
  cardNow(code: string): Promise<CardNow | null>;
  rules(): Promise<unknown>;                         // today's loyalty % and points settings: a change here changes every card
  cer?: string;                                      // tests only
  push?: (tokens: string[], topic: string, cert: string, key: string) => Promise<string[]>;
};

const enc = new TextEncoder();
const un64 = (x: string) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
const to64 = (b: Uint8Array) => { let o = ""; for (const x of b) o += String.fromCharCode(x); return btoa(o); };
const bin = (b: Uint8Array) => { let o = ""; for (const x of b) o += String.fromCharCode(x); return o; };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const CODE = /^[A-Z0-9]{8}$/;

async function hmac(secret: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// ---------- the private key ----------
const boxKey = async (d: WalletDeps) => crypto.subtle.importKey("raw", await hmac(d.secret, "wallet-key"), "AES-GCM", false, ["encrypt", "decrypt"]);
async function readKey(d: WalletDeps): Promise<string> {
  const row = await d.getDoc("walletkey", "main");
  if (!row?.iv || !row?.box) return "";
  const der = await crypto.subtle.decrypt({ name: "AES-GCM", iv: un64(row.iv) }, await boxKey(d), un64(row.box));
  return `-----BEGIN PRIVATE KEY-----\n${to64(new Uint8Array(der)).replace(/(.{64})/g, "$1\n").trim()}\n-----END PRIVATE KEY-----\n`;
}
async function makeKey(d: WalletDeps): Promise<string> {
  const had = await readKey(d);
  if (had) return had;
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)), iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await boxKey(d), der));
  await d.claim("walletkey", "main", { iv: to64(iv), box: to64(box), at: Date.now() });   // two at once: the first one saved is the one used
  return readKey(d);
}
async function signingRequest(d: WalletDeps) {
  const pem = await makeKey(d);
  if (!pem) throw new Error("wallet key could not be saved");
  const key = forge.pki.privateKeyFromPem(pem), csr = forge.pki.createCertificationRequest();
  csr.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  csr.setSubject([{ name: "commonName", value: "Trattoria 57 Wallet card" }, { name: "countryName", value: "GB" }]);
  csr.sign(key, forge.md.sha256.create());
  return forge.pki.certificationRequestToPem(csr);
}

// ---------- the certificate ----------
// deno-lint-ignore no-explicit-any
type Signer = { cert: any; key: any; certPem: string; keyPem: string; passType: string; team: string };
let signer: { cer: string; at: number; v: Signer | null } | null = null;
async function getSigner(d: WalletDeps): Promise<Signer | null> {
  const cer = d.cer ?? PASS_CER;
  if (!cer) return null;
  if (signer && signer.cer === cer && Date.now() - signer.at < (signer.v ? 3600e3 : 60e3)) return signer.v;
  let v: Signer | null = null;
  try {
    const cert = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(cer))), keyPem = await readKey(d);
    const sub = (t: string) => String(cert.subject.attributes.find((a: Doc) => a.type === t)?.value || "");
    const passType = sub("0.9.2342.19200300.100.1.1"), team = sub("2.5.4.11");
    if (!keyPem) console.error("wallet: no key yet");
    else {
      const key = forge.pki.privateKeyFromPem(keyPem);
      if (cert.publicKey.n.compareTo(key.n) !== 0) console.error("wallet: the certificate doesn't belong to this key");
      else if (+cert.validity.notAfter < Date.now()) console.error("wallet: the certificate has run out");
      else if (!passType.startsWith("pass.") || !team) console.error("wallet: this isn't a Pass Type ID certificate");
      else v = { cert, key, certPem: forge.pki.certificateToPem(cert), keyPem, passType, team };
    }
  } catch (e) { console.error("wallet signer", e); }
  signer = { cer, at: Date.now(), v };
  return v;
}
/** can cards be added to Apple Wallet right now? (the website and the app only show the button when they can) */
export const walletReady = async (d: WalletDeps) => !!(await getSigner(d));

// ---------- the card ----------
const n = (x: number) => x.toLocaleString("en-GB");
export function passJson(c: CardNow, x: { passType: string; team: string; token: string; url: string; site: string }): Doc {
  const ready = [...c.rw].reverse().find((r) => r.pts <= c.bal), next = c.rw.find((r) => r.pts > c.bal), welcome = c.on && !c.wel && c.pct > 0;
  const header = !c.on ? { key: "head", label: "LOYALTY CARD", value: "Eat in" }
    : welcome ? { key: "head", label: "FIRST VISIT", value: `${c.pct}% off` }
    : next ? { key: "head", label: "NEXT REWARD", value: `${n(next.pts - c.bal)} to go` }
    : { key: "head", label: "REWARDS", value: ready ? "Ready" : "Soon" };
  const primary = c.on ? { key: "points", label: "points", value: c.bal, changeMessage: "You now have %@ points at Trattoria 57" }
    : c.pct ? { key: "offer", label: "every time you eat in", value: `${c.pct}% off` }
    : { key: "offer", label: "Trattoria 57", value: "Loyalty" };
  const side = !c.on ? { key: "side", label: "SHOW THIS", value: "When you pay" }
    : ready ? { key: "side", label: "READY TO USE", value: ready.t }
    : next && c.bal === 0 ? { key: "side", label: "FIRST REWARD", value: `${n(next.pts)} points` }
    : next ? { key: "side", label: "COLLECTING FOR", value: next.t }
    : { key: "side", label: "SHOW THIS", value: "When you pay" };
  const how = c.on
    ? `${c.pct ? `Your first bill with this card is ${c.pct}% off. After that you` : "You"} collect ${c.per} points for every £1 you spend. Show this card every time you pay.`
    : c.pct ? `Show this card when you pay at the restaurant and we take ${c.pct}% off your bill.` : "Show this card when you pay at the restaurant.";
  return {
    formatVersion: 1, passTypeIdentifier: x.passType, teamIdentifier: x.team, serialNumber: c.code,
    organizationName: "Trattoria 57", description: "Trattoria 57 loyalty card",
    webServiceURL: x.url, authenticationToken: x.token, sharingProhibited: true,
    backgroundColor: "rgb(247,240,225)", foregroundColor: "rgb(140,47,38)", labelColor: "rgb(131,101,43)",
    ...(c.off ? { voided: true } : {}),
    // exactly what the till reads from the app's card
    barcodes: [{ format: "PKBarcodeFormatCode128", message: "T57" + c.code, messageEncoding: "iso-8859-1", altText: c.code.slice(0, 4) + " " + c.code.slice(4) }],
    storeCard: {
      headerFields: [header], primaryFields: [primary],
      secondaryFields: [{ key: "name", label: "NAME", value: c.name || "Guest" }, { ...side, textAlignment: "PKTextAlignmentRight" }],
      backFields: [
        ...(c.off ? [{ key: "off", label: "This card is switched off", value: "You asked us to delete your details. You can remove this card from Wallet." }] : []),
        { key: "how", label: "How it works", value: how },
        ...(c.on && c.rw.length ? [{ key: "rw", label: "Rewards", value: c.rw.map((r) => `${n(r.pts)} points: ${r.t}`).join("\n") + "\n\nAsk when you order, and staff take the points off your card." }] : []),
        { key: "addr", label: "Find us", value: "Trattoria 57, 55/57 Gisburn Road, Barnoldswick BB18 5HB" },
        { key: "tel", label: "Call us", value: "01282 816554" },
        { key: "web", label: "Website", value: x.site },
      ],
    },
  };
}
const tokenFor = async (d: WalletDeps, code: string) => hex((await hmac(d.secret, "wallet-pass|" + code)).buffer as ArrayBuffer).slice(0, 40);

async function buildPass(d: WalletDeps, sg: Signer, c: CardNow): Promise<Uint8Array> {
  const json = passJson(c, { passType: sg.passType, team: sg.team, token: await tokenFor(d, c.code), url: d.base + "/wallet/", site: d.site });
  const files: Record<string, Uint8Array> = { "pass.json": enc.encode(JSON.stringify(json)) };
  for (const [k, v] of Object.entries(WALLET_PICS)) files[k] = un64(v);
  const man: Record<string, string> = {};
  for (const [k, v] of Object.entries(files)) man[k] = hex(await crypto.subtle.digest("SHA-1", v as BufferSource));
  files["manifest.json"] = enc.encode(JSON.stringify(man));
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bin(files["manifest.json"]));
  p7.addCertificate(sg.cert);
  p7.addCertificate(forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(WWDR_G4))));
  p7.addSigner({ key: sg.key, certificate: sg.cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [{ type: forge.pki.oids.contentType, value: forge.pki.oids.data }, { type: forge.pki.oids.messageDigest }, { type: forge.pki.oids.signingTime, value: new Date() }] });
  p7.sign({ detached: true });
  files["signature"] = Uint8Array.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), (ch: string) => ch.charCodeAt(0));
  return zipSync(files, { level: 0 });
}

const HEAD = { "Access-Control-Allow-Origin": "*", "cache-control": "no-store" };
const plain = (t: string, status: number) => new Response(t, { status, headers: { ...HEAD, "content-type": "text/plain; charset=utf-8" } });
const passFile = (b: Uint8Array, at: number) => new Response(b as BodyInit, { headers: { ...HEAD, "content-type": "application/vnd.apple.pkpass",
  "content-disposition": 'attachment; filename="trattoria57.pkpass"', "last-modified": new Date(at).toUTCString() } });

/** GET ?a=pass&code=… */
export async function walletPass(d: WalletDeps, code: string) {
  code = code.toUpperCase();
  const sg = await getSigner(d);
  if (!sg) return plain("Apple Wallet cards aren't available yet.", 404);
  const c = CODE.test(code) ? await d.cardNow(code) : null;
  if (!c || c.off) return plain("We couldn't find your card.", 404);
  return passFile(await buildPass(d, sg, c), Date.now());
}
/** GET ?a=walletcsr */
export async function walletCsr(d: WalletDeps) {
  return new Response(await signingRequest(d), { headers: { ...HEAD, "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="Trattoria57Wallet.certSigningRequest"' } });
}

// ---------- changes ----------
const ms = (x: unknown) => { const t = Date.parse(String(x || "")); return Number.isFinite(t) ? t : 0; };
/** when each of these cards last changed: the points, the card itself, or the loyalty settings */
async function changedAt(d: WalletDeps, codes: string[]): Promise<Record<string, number>> {
  const all = +(await d.getDoc("walletsync", "main"))?.rulesAt || 1, out: Record<string, number> = Object.fromEntries(codes.map((c) => [c, all]));
  for (const coll of ["loypts", "loyalty"]) {
    const { data, error } = await d.sb.from("t57_docs").select("id,updated_at").eq("coll", coll).in("id", codes);
    if (error) throw new Error(error.message);
    for (const r of data || []) out[r.id] = Math.max(out[r.id] || 0, ms(r.updated_at));
  }
  return out;
}
const DEV = /^[A-Za-z0-9_-]{8,100}$/, TOK = /^[A-Fa-f0-9]{32,200}$/;

/** Apple's web service for cards. `path` is what comes after /wallet/ */
export async function walletService(d: WalletDeps, req: Request, path: string): Promise<Response> {
  const sg = await getSigner(d), p = path.split("/").filter(Boolean).map(decodeURIComponent);
  if (p[0] !== "v1") return plain("", 404);
  if (p[1] === "log" && req.method === "POST") { console.log("wallet log", (await req.text()).slice(0, 1000)); return plain("", 200); }
  if (!sg) return plain("", 503);
  const authed = async (code: string) => CODE.test(code) && same(req.headers.get("authorization") || "", "ApplePass " + await tokenFor(d, code));
  const has = (type: string) => type === sg.passType;

  if (p[1] === "devices" && p[3] === "registrations" && DEV.test(p[2] || "") && has(p[4])) {
    const dev = p[2], code = p[5] || "";
    if (!code && req.method === "GET") {
      const { data, error } = await d.sb.from("t57_docs").select("data").eq("coll", "walletreg").filter("data->>dev", "eq", dev).limit(50);
      if (error) throw new Error(error.message);
      // deno-lint-ignore no-explicit-any
      const codes = (data || []).map((r: any) => String(r.data?.code || "")).filter((c: string) => CODE.test(c));
      if (!codes.length) return plain("", 404);
      const since = +(new URL(req.url).searchParams.get("passesUpdatedSince") || 0) || 0, at = await changedAt(d, codes);
      const list = codes.filter((c: string) => at[c] > since);
      if (!list.length) return new Response(null, { status: 204 });
      return new Response(JSON.stringify({ serialNumbers: list, lastUpdated: String(Math.max(...list.map((c: string) => at[c]))) }), { headers: { ...HEAD, "content-type": "application/json" } });
    }
    if (!(await authed(code))) return plain("", 401);
    const id = dev + "." + code;
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({})), push = String(b?.pushToken || "");
      if (!TOK.test(push)) return plain("", 400);
      const had = await d.getDoc("walletreg", id);
      if (had?.push === push) return plain("", 200);
      await d.putDoc("walletreg", id, { dev, code, push, at: Date.now() });
      return plain("", had ? 200 : 201);
    }
    if (req.method === "DELETE") { await d.sb.from("t57_docs").delete().eq("coll", "walletreg").eq("id", id); return plain("", 200); }
  }
  if (p[1] === "passes" && req.method === "GET" && has(p[2])) {
    const code = p[3] || "";
    if (!(await authed(code))) return plain("", 401);
    const c = await d.cardNow(code);
    if (!c) return plain("", 404);
    const at = (await changedAt(d, [code]))[code], since = ms(req.headers.get("if-modified-since"));
    if (since && Math.floor(at / 1000) * 1000 <= since) return new Response(null, { status: 304 });
    return passFile(await buildPass(d, sg, c), at);
  }
  return plain("", 404);
}

/** Tell Apple which cards changed since the last check. Returns how many phones were told. */
export async function walletSync(d: WalletDeps): Promise<number> {
  const sg = await getSigner(d);
  if (!sg) return 0;
  const now = Date.now(), st = (await d.getDoc("walletsync", "main")) || {}, rules = JSON.stringify(await d.rules());
  if (!st.at) { await d.putDoc("walletsync", "main", { at: now, rules, rulesAt: now }); return 0; }
  const all = rules !== st.rules, codes = new Set<string>();
  const from = new Date(+st.at - 5000).toISOString();                  // a little overlap: telling a phone twice is harmless
  if (!all) {
    for (const coll of ["loypts", "loyalty"]) {
      const { data, error } = await d.sb.from("t57_docs").select("id").eq("coll", coll).gt("updated_at", from).limit(500);
      if (error) throw new Error(error.message);
      for (const r of data || []) codes.add(r.id);
    }
  }
  // saved first, so a phone that asks straight away already sees the change
  await d.putDoc("walletsync", "main", { at: now, rules, rulesAt: all ? now : +st.rulesAt || now });
  if (!all && !codes.size) return 0;
  const tokens = new Set<string>();
  const add = async (q: any) => { const { data, error } = await q.limit(1000); if (error) throw new Error(error.message); for (const r of data || []) if (TOK.test(r.data?.push || "")) tokens.add(r.data.push); };   // deno-lint-ignore-line no-explicit-any
  const regs = () => d.sb.from("t57_docs").select("data").eq("coll", "walletreg");
  if (all) await add(regs());
  else for (let i = 0, l = [...codes]; i < l.length; i += 50) await add(regs().in("data->>code", l.slice(i, i + 50)));
  if (!tokens.size) return 0;
  const gone = await (d.push || applePush)([...tokens], sg.passType, sg.certPem, sg.keyPem);
  for (const t of gone) await d.sb.from("t57_docs").delete().eq("coll", "walletreg").filter("data->>push", "eq", t);
  return tokens.size - gone.length;
}
/** An empty message to each phone, signed in with the Wallet certificate (that's how Apple wants it). Returns the phones that removed the card. */
async function applePush(tokens: string[], topic: string, cert: string, key: string): Promise<string[]> {
  const gone: string[] = [];
  // deno-lint-ignore no-explicit-any
  const D = Deno as any;
  const client = D.createHttpClient({ cert, key, http2: true, http1: false });
  try {
    for (let i = 0; i < tokens.length; i += 20) {
      await Promise.all(tokens.slice(i, i + 20).map(async (t) => {
        try {
          const r = await fetch("https://api.push.apple.com/3/device/" + t, { method: "POST", body: "{}", headers: { "apns-topic": topic }, client } as RequestInit);
          const txt = await r.text();
          if (r.status === 410 || (r.status === 400 && txt.includes("BadDeviceToken"))) gone.push(t);
          else if (!r.ok) console.error("wallet push", r.status, txt.slice(0, 200));
        } catch (e) { console.error("wallet push", e); }
      }));
    }
  } finally { client.close(); }
  return gone;
}
