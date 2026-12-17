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
# 2) description overrides set by dish name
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
