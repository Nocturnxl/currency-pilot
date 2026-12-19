# Building and checking Currency Pilot

See the [web build and deployment guide](Web.md) for the browser edition. Both versions use the same market calculations and catalogue.

## Windows build

The runtime has two parts. Rust uses WinHTTP to retrieve the GGG exchange archive. Tauri embeds the local HTML, scripts, styles, catalogue and example in a Windows executable. WebView2 renders them. The user does not run a server or install a build tool.

The release was built for x86_64-pc-windows-msvc with Rust 1.99.1, Node 24.19.0 and Python 3.14.7. Use the MSVC C++ build tools, Windows SDK, a current stable Rust toolchain, Python 3.11 or later, recent Node 24 and WebView2. The project's Cargo.lock and package-lock.json pin the dependencies.

From PowerShell in the extracted source directory, run the following.

```powershell
# Standalone calculation and deterministic walk-forward tests
npm.cmd test
node tools/backtest.mjs

# Compile, run the embedded example, and package the results
.\tools\build.ps1

# Optional Edge interface tests and full online self-test
npm.cmd ci --ignore-scripts
.\tools\build.ps1 -TestBrowser -CheckOnline
```

The first Rust build downloads crates. The optional browser tests require Microsoft Edge. They use Playwright with an intercepted in-memory origin and a substitute clipboard. The online self-test uses the documented public API. Pass -Offline for the Cargo cache after dependencies exist. This switch controls Cargo only. Pass -CheckOnline only if the public API is reachable.

Release outputs under **release/** include a Windows executable, a portable ZIP with its notices and guide, source, and SHA-256 hashes. The packager reads an explicit source allowlist and omits local data, compiler output and development dependencies. Run **python -B tools/package.py** to repackage an existing release build.

[Budget screen](start.png) · [Recorded results](example.png) · [Quote entry](quotes.png) · [Illustrative pair check](pair.png)

## Exchange handling

Only **hour(start)** requests market data. It accepts an aligned UNIX timestamp for one of the last 72 completed hours. The host, path prefix and PoE 2 realm are fixed. HTTPS uses Windows validation. The client disables cookies and redirects, caps response bytes and timeouts, limits the request rate and caches 72 slots in the app-local exchange-v1 directory. A rate-limit response starts a cooldown. The renderer has no URL parameter or order command. A second IPC function lets the hidden self-tests exit.

The loader requests the newest complete digest first. A not-yet-published response can step back to the prior hour. Once selected, the league never changes mid-scan. An absent league is a gap, never a substitute for a different league. Four reports allow early ranking. A full pass loads 24. Historical data affects the outlook and the fixed prior-three filter. Missing estimates stay empty. The offline demonstration is always separate.

The catalogue contains 632 mapped exchange items, 38 tagged as core currency. Unknown items or absent fees are omitted. A version update is needed for newly introduced currencies and changed gold schedules. The static catalogue and replay file are included in source, so a normal build does not need external data collection.

## Order arithmetic

Each market gives the quantities exchanged during the hour. For X paid and Y received, use the aggregate ratio Y/X. The inverse provides the reference in the reverse direction. This tells us nothing about the simultaneous bid and ask. A direct pair spread therefore uses manual buy and resale quotes.

For a percentage buffer b, each modeled order receives at most **floor(give × Y/X × (1 − b/100))**. Cap each side at its configured percentage of hourly volume. The gold cost is the whole quantity requested times the static fee for the requested item. Currency profit and gold are separate.

The engine enumerates simple triangles and four-order cycles. It prices orders backwards, rounding each required payment up to the next integer. This finds the minimum payment per order for a required final amount. The budget, both sides of the volume limit and total gold must all pass. Binary search finds the affordable ceiling. The search then works downwards until an optimistic continuous bound can no longer improve a retained result.

Each route compares two single-profit conventions when supported by the selected payout mode.

- **Starting currency** recovers more of the original orb type than it used, with no credited intermediate inventory.
- **First conversion** recovers exactly the stake and retains change in Divine, Chaos or Exalted. Its ranking value is the retained quantity divided by the first unbuffered ratio. An actual conversion back could have a different price and further fees.

The scanner does not optimize mixed payouts, split a budget across several simultaneous rotations, assume repeated trades per hour, or deliberately overpay for the same request to force a historical test. A route's representative lot maximizes modeled profit at the selected settings. Other sort options reorder these representatives. The default historical test replays the same starting stake and payout convention in the three previous hours. At least two must pass. It can drop to a smaller eligible lot. The smaller-test button deliberately sizes only to the latest hour.

Manual entries simply replay full orders against a balance ledger. No extra haircut or historical depth limit applies. Any uncovered payment stops the calculation. Passing requires sufficient gold, recovery of the starting stake, a positive gain, and the selected minimum return under the active payout mode. Surplus in a secondary, non-credited item is shown separately. Session comparisons preserve one check per route until the scan settings change.

## Trajectory and limitations

The history plot reprices the same stake and payout under historical prices and gold constraints, flagging volume failures separately. It treats missing markets as gaps. The price trajectory uses the median of all pairwise slopes over up to eight consecutive hourly returns (Theil–Sen slope). It starts at the most recent return. Slope quartiles make a sensitivity band. The line ends after six hours. For a negative slope, the intersection time is the difference between latest return and target in percentage points divided by the absolute hourly slope.

Six consecutive price observations are required. A one-hour qualifying streak, large residual moves relative to current headroom, or a material near-term sign disagreement in the slope range can suppress the forecast. An observed hourly digest is already a historical average. The GUI subtracts elapsed time since its end for current observations and flags data at least one hour old.

For the **estimated window at this stake**, each prior qualifying hour with a published successor contributes a continuation or failure. A missing pair in a published book counts as failure. A missing book is censored. Recent observations receive greater weight, halving every eight hours. At least five follow-ups are required. For weighted continuation fraction p, a constant one-hour persistence model reaches half at **log(0.5)/log(p)** hours. Zero and one are treated as immediate or no crossing. The window uses the earlier of this time and the price threshold crossing within six hours. Limited observations get a price scenario only.

This is a heuristic. Successive observations overlap, conditions change, and the continuation fraction has no external calibration. The bands describe variation in observed slopes. No estimate verifies order availability, player behavior, execution speed or profit.

## Verification

**node tools/backtest.mjs --rows** walks forward across the included Conquerors of Wraeclast recording ending 2026-12-19 16:00 UTC. At each decision time it uses only data available through that hour and selects the highest estimated profit under the stated budget. Subsequent checks hold the stake and payout convention fixed, reprice orders, and require all intervening hourly replays to pass. Eligible windows become fewer at longer horizons.

| Budget | Price after 1 h | With size and gold after 1 h | With size and gold through 3 h | With size and gold through 6 h |
| --- | ---: | ---: | ---: | ---: |
| 20 Divine, no gold cap | 15/16 | 12/16 | 9/14 | 6/11 |
| 2 Divine, no gold cap | 13/16 | 13/16 | 8/14 | 6/11 |
| 20 Divine, 80,000 gold | 8/16 | 8/16 | 1/14 | 0/11 |

This short replay tests the implementation on one historical market, with overlapping decisions. It cannot validate trade fills or establish a general success probability.

Other checks include exhaustive forward enumeration for 3,000 small seeded test markets, replay of the recommendations from the bundled archive, loader cancellation and missing markets, exact trend examples and regression tests for both manual quote modes. The Rust tests exercise normalization, duplicate detection and request boundaries. The optional native **--check-ui** and **--check-online** arguments open a hidden WebView2 window. They expect 24 hours and a working UI. The online test allows an empty ranked list.

## Updating fixtures

- **tools/history.py --hours 24** reads consecutive public digests into .local/hours. **tools/catalog.py** uses those files and the existing catalogue to regenerate the demonstration. Review the league constant and update the expected replay counts, guide and snapshots when changing the fixture.
- The optional **--rebuild-fees** on tools/catalog.py expects a PoE2 Scout SnapshotPairs JSON response at .local/pairs.json and the PoE2DB currency exchange HTML at .local/fees. Review changed item IDs, the current league and all fees before distribution. The parser fails closed when basic sanity checks fail.
- **tools/icon.ps1** builds the seven embedded Windows icon sizes from the armillary mark. **tests/ui.mjs** writes screenshots under .local/ui. Only the reviewed images under docs are distributed.

[Official Currency Exchange API](https://www.pathofexile.com/developer/docs/reference#currencyexchange) · [PoE2 Scout](https://api.poe2scout.com/swagger/index.html) · [PoE2DB gold fees](https://poe2db.tw/us/Currency_Exchange)
