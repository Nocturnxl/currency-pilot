"""Download a bounded, resumable sample of the public completed-hour feed for tests.
No credentials or private data. The GUI fetches new hours independently.
"""

import datetime as dt
import gzip
import json
import time
import urllib.error
import urllib.request
from argparse import ArgumentParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local" / "hours"
HOST = "https://web.poecdn.com/api/currency-exchange/poe2/"


def load(epoch):
    dest = CACHE / f"{epoch}.json.gz"
    if dest.exists():
        return json.loads(gzip.decompress(dest.read_bytes()))
    req = urllib.request.Request(
        HOST + str(epoch),
        headers={
            "User-Agent": "CurrencyPilot/1.1.0 (desktop calculator, public PoE2 hourly digests)",
            "Accept-Encoding": "gzip",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        body = r.read(24_000_001)
        if len(body) > 24_000_000:
            raise ValueError("Payload too large")
        if r.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
        data = json.loads(body)
        if data["next_change_id"] != epoch + 3600:
            print("Not published", epoch, flush=True)
            return None
        dest.write_bytes(gzip.compress(body, compresslevel=2))
        time.sleep(1.4)
        return data


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--hours", type=int, default=24, choices=range(1, 49))
    parser.add_argument("--end", type=int, default=(int(time.time()) // 3600) * 3600)
    args = parser.parse_args()
    if args.end % 3600 or args.end > time.time():
        raise ValueError("Use a completed UTC hour boundary")
    CACHE.mkdir(exist_ok=True, parents=True)
    for n in range(1, args.hours + 1):
        t = args.end - n * 3600
        try:
            data = load(t)
            if data:
                print(
                    dt.datetime.fromtimestamp(t, dt.UTC).isoformat(),
                    len(data["markets"]),
                    flush=True,
                )
        except urllib.error.HTTPError as err:
            print(
                "HTTP",
                err.code,
                "Retry-After",
                err.headers.get("Retry-After"),
                flush=True,
            )
            if err.code == 404 and n <= 2:
                continue
            raise
