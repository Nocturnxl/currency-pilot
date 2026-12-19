"""Build a static, name-checked fee table and an optional read-only market example.
The desktop app ships the resulting JSON. Refresh only at release time.
"""

import argparse
import gzip
import html
import itertools
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local"
UI = ROOT / "ui"
LEAGUE = "Conquerors of Wraeclast"


def write(name, obj):
    (UI / name).write_text(
        json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )


def catalog():
    source = json.loads((CACHE / "pairs.json").read_bytes())
    fee_list = (CACHE / "fees").read_text("utf8")
    fees = {
        html.unescape(k): int(n)
        for k, n in re.findall(r">([^<>]+)</a><span>([0-9]+)</span>", fee_list)
    }
    currencies = {
        c["BaseItemTypeId"]: c
        for row in source
        for c in (row["CurrencyOne"], row["CurrencyTwo"])
    }
    result = {}
    for base, c in sorted(currencies.items()):
        name = c["Text"]
        if "\xc3" in name:
            name = name.encode("latin1").decode("utf8")
        if name not in fees or not c["ApiId"]:
            continue
        key = c["ApiId"]
        if key in result:
            raise ValueError(f"Duplicate ID {key}")
        result[key] = {
            "name": name,
            "category": c["CategoryApiId"],
            "metadata": base,
            "gold": fees[name],
        }
    if (
        len(result) < 560
        or sum(r["category"] == "currency" for r in result.values()) < 38
    ):
        raise ValueError("Incomplete catalogue")
    if [result[k]["gold"] for k in ("divine", "exalted", "chaos", "annul")] != [
        800,
        120,
        160,
        1000,
    ]:
        raise ValueError("Re-check the new gold schedule.")
    write("catalog.json", result)
    print("Identified", len(result), "items")
    return result


def sample(rows, count):
    # The offline exercise uses the same pair volumes as the public feed.
    # It cannot be presented as the active market.
    keys = {r["metadata"]: k for k, r in rows.items()}
    frames = []
    for file in sorted((CACHE / "hours").glob("*.json.gz"), reverse=True)[:count]:
        doc = json.loads(gzip.decompress(file.read_bytes()))
        start = doc["next_change_id"] - 3600
        pairs = []
        omitted = 0
        for pair in doc["markets"]:
            if pair["league"] != LEAGUE:
                continue
            x, y = pair["market_pair"]
            a, b = (pair["volume_traded"][k] for k in (x, y))
            if min(a, b) <= 0:
                continue
            if x not in keys or y not in keys:
                omitted += 1
                continue
            pairs.append(
                [
                    keys[x],
                    keys[y],
                    a,
                    b,
                    pair["highest_stock"].get(x, 0),
                    pair["highest_stock"].get(y, 0),
                ]
            )
        frames.append(
            {"start": start, "league": LEAGUE, "pairs": pairs, "omitted": omitted}
        )
    if not frames or any(
        x["start"] - y["start"] != 3600 for x, y in itertools.pairwise(frames)
    ):
        raise ValueError("Use consecutive hours")
    write("sample.json", frames)
    print("Sample", len(frames), "hours", len(frames[0]["pairs"]), "pairs")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--rebuild-fees", action="store_true")
    p.add_argument("--hours", type=int, default=24)
    o = p.parse_args()
    table = (
        catalog()
        if o.rebuild_fees
        else json.loads((UI / "catalog.json").read_text("utf8"))
    )
    sample(table, o.hours)
