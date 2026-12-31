# One time, 31 Dec 2026: the party booked on table 11 is sitting on 10A. Moves that booking, its open orders and bill to 10A, as "Move table"
# does on the till (it can't pick 10A itself: another booking is due there later). The later bookings keep their tables and times.
def plan_patch(d, now):
    here, due, nxt = d.get("b:22") or {}, d.get("b:20") or {}, d.get("q:mybkbasf78lf") or {}
    if here.get("ref") != "J23E" or due.get("ref") != "8JA6" or nxt.get("ref") != "R4XP" or nxt.get("tb") != [22, 23] or [22, 23] not in d["groups"] or any(20 in g for g in d["groups"]):
        raise SystemExit("STOP, plan not as expected; nothing changed")
    lid = "swap" + format(int(now), "x")
    return {"b:20": here, "q:" + lid: {**due, "table": 20, "tb": [20], "id": lid},
            "b:22": {k: v for k, v in nxt.items() if k not in ("table", "tb", "id")}, "q:mybkbasf78lf": None, "updatedAt": int(now)}
def to_move(rows): return [r["id"] for r in rows if set(r["data"].get("tables") or []) & {22, 23} and not r["data"].get("closed")]
def ticket_patch(now): return {"tables": [20], "label": "Table 10A", "updatedAt": int(now)}
