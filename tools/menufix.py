import json, os, sys, urllib.request
BASE = "https://uzrkewizkqdnqpovwune.supabase.co"; KEY = "sb_publishable_Hix2EgA_xpjxMYFvmarVIQ_Hj0qx3YM"
cfg = json.load(open(sys.argv[1], encoding="utf8"))
def call(url, data=None, method="GET", headers={}):
    req = urllib.request.Request(BASE + url, data=json.dumps(data).encode() if data is not None else None, method=method,
                                 headers={"apikey": KEY, "Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=60) as r:
        b = r.read(); return json.loads(b) if b else None
tok = call("/auth/v1/token?grant_type=password", {"email": os.environ["T57_EMAIL"], "password": os.environ["T57_PASSWORD"]}, "POST")["access_token"]
A = {"Authorization": "Bearer " + tok}
rows = call("/rest/v1/t57_docs?coll=eq.settings&id=eq.menu&select=id,data,updated_at", headers=A) or []
if not rows: sys.exit("no settings/menu doc")
data = rows[0]["data"]; print("updated_at", rows[0]["updated_at"])
if cfg.get("dump"):
    print(json.dumps(data, ensure_ascii=False, indent=1))
# 1) exact whole-string replacements of text values (never keys), anywhere in the doc
subs = dict(cfg.get("subs", {}))
changes = []
def walk(x, path):
    if isinstance(x, dict):
        for k in list(x):
            v = x[k]
            if isinstance(v, str) and v in subs: changes.append((path + "/" + k, v, subs[v])); x[k] = subs[v]
            else: walk(v, path + "/" + k)
    elif isinstance(x, list):
        for i, v in enumerate(x):
            if isinstance(v, str) and v in subs and cfg.get("inLists", True): changes.append((path + f"[{i}]", v, subs[v])); x[i] = subs[v]
            else: walk(v, path + f"[{i}]")
walk(data, "")
# 2) renames of the till's own dishes (Specials etc. in "add"): the name, and every edit keyed by it
for old, new in (cfg.get("rename") or {}).items():
    hit = [x for x in data.get("add", []) if x.get("n") == old]
    if not hit: print("SKIP rename, not found:", old); continue
    if any(x.get("n") == new for x in data.get("add", [])): print("SKIP rename, name taken:", new); continue
    for x in hit: x["n"] = new
    changes.append(("/add/n", old, new))
    data["hide"] = [new if h == old else h for h in data.get("hide", [])]
    for k in ("desc", "price", "xl"):
        if isinstance(data.get(k), dict) and old in data[k]: data[k][new] = data[k].pop(old); changes.append(("/" + k + " key", old, new))
# 2b) descriptions of the till's own added dishes, by (new) name
for n, d in (cfg.get("addDesc") or {}).items():
    for x in data.get("add", []):
        if x.get("n") == n and x.get("d") != d: changes.append(("/add/" + n + "/d", x.get("d"), d)); x["d"] = d
# 3) description overrides set by dish name
desc = data.setdefault("desc", {}) if cfg.get("desc") else data.get("desc", {})
for n, d in (cfg.get("desc") or {}).items():
    if desc.get(n) != d: changes.append(("/desc/" + n, desc.get(n), d)); desc[n] = d
for c in changes: print("CHANGE", c[0], "|", json.dumps(c[1], ensure_ascii=False), "->", json.dumps(c[2], ensure_ascii=False))
print(len(changes), "changes")
if cfg.get("apply") and changes:
    call("/rest/v1/t57_docs?coll=eq.settings&id=eq.menu", {"data": data}, "PATCH", {**A, "Prefer": "return=minimal"})
    print("SAVED")
    back = call("/rest/v1/t57_docs?coll=eq.settings&id=eq.menu&select=data,updated_at", headers=A)[0]
    print("re-read updated_at", back["updated_at"], "matches:", back["data"] == data)
# 4) the copy the website reads (settings/webmenu): a till tablet rebuilds it from the menu above when it next runs;
#    patch it now with the same fixes so the website shows them straight away
wm = call("/rest/v1/t57_docs?coll=eq.settings&id=eq.webmenu&select=data", headers=A)[0]["data"]
ren = cfg.get("rename") or {}; dd = {**(cfg.get("addDesc") or {}), **(cfg.get("desc") or {})}; wch = 0
for x in wm.get("items", []):
    if x.get("n") in ren: print("WEB rename", x["n"], "->", ren[x["n"]]); x["n"] = ren[x["n"]]; wch += 1
    if x.get("n") in dd and x.get("d") != dd[x["n"]]: print("WEB desc", x["n"], "|", x.get("d"), "->", dd[x["n"]]); x["d"] = dd[x["n"]]; wch += 1
    if x.get("en") in subs: x["en"] = subs[x["en"]]; wch += 1
for D in wm.get("deals", []):
    if D.get("n") in subs: print("WEB deal", D["n"], "->", subs[D["n"]]); D["n"] = subs[D["n"]]; wch += 1
for c, l in (wm.get("halves") or {}).items():
    wm["halves"][c] = [ren.get(n, n) for n in l]
st = call("/rest/v1/t57_docs?coll=eq.stock&id=eq.main&select=data", headers=A)
print("sold-out list mentions old names:", [n for n in ((st[0]["data"] or {}).get("out", []) if st else []) if n in ren])
print(wch, "website changes")
if cfg.get("apply") and wch:
    call("/rest/v1/t57_docs?coll=eq.settings&id=eq.webmenu", {"data": wm}, "PATCH", {**A, "Prefer": "return=minimal"})
    print("WEB SAVED")
