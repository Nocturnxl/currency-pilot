# Currency Pilot 1.1

A Path of Exile 2 Currency Exchange calculator for browsers and Windows x64.

On a phone or tablet, open the web app alongside the game. Use **Orders** for the selected rotation, **Rotations** to compare alternatives, and **Filters** to change your limits. **Add to device** explains how to save a home-screen icon. A fresh scan needs a connection. The recorded example can work offline once the browser has saved the app.

## Start a scan

1. Open Currency Pilot in your browser, or extract the Windows ZIP and open **Currency Pilot.exe**. The Windows app is unsigned and uses the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Neither version needs a game account.
2. Enter a whole number of Divine, Chaos or Exalted Orbs. Select the league, enter your available gold if known, and set a minimum return. A blank gold field removes the spending limit. Zero means zero.
3. Choose **Scan exchange**. Check the league and **Trades through** time. The app shows its first results after four hourly reports and continues to load up to 24 hours. **Explore a recorded market** opens a separate example without an internet connection.
4. Start with **Most profit**. Each result shows how much to commit, what stays in reserve, what comes back and what you keep. Compare **Best return** or **Profit per gold** when your limiting resource changes.
5. **Check the last order first** at the in-game exchange. Work backwards and confirm the stock, rate and total gold for every step. Use **Try a smaller lot** to inspect the smallest qualifying amount at the latest hourly prices. You can switch straight back to the ranked lot.

## Check the actual prices

[GGG's public Currency Exchange feed](https://www.pathofexile.com/developer/docs/reference#currencyexchange) reports completed hourly trades. It cannot show separate current bids, asks, queue positions or available quantities at a price. A route can disappear before your first order fills.

- **Check quotes** opens all the orders for the selected route. Replace the proposed numbers with the full **I have** and **I want** totals from the exchange. Check every row, including unchanged amounts. The result updates as you type. A shortfall tells you which order needs more currency.
- **Check a pair** compares a direct purchase and resale. Pick the item and enter both quotes. The resale quantity follows your purchase until you edit it separately. There's no historical bid/ask spread to forecast for that trade.
- **Keep check** saves the amounts you entered. The comparison bar ranks the checks that clear your minimum return, principal and gold requirements, and shows the time of the best one. **Copy checked orders** uses that entry. **Copy model** uses the hourly proposal. Review the amounts again before acting. A saved check records your inputs and cannot confirm them with the game.
- Manual checks use the entered totals directly. The hourly volume limit and buffer apply to the modeled scan. Confirm that the full quantity is available in game. Changing scan settings or starting a new scan clears saved checks.

The program never places orders. A partially filled order can leave you holding an intermediate currency. Treat each rotation as a separate decision and avoid committing your entire inventory based on one observation.

## Read the result

**Profit and stake.** The default ranking compares estimated profit over one complete rotation. It does not assume a fill speed. A plus sign shows the actual kind of orb retained. The equivalent value uses the first pair's hourly ratio. Return is calculated on the stake committed, excluding the reserve. Gold is shown separately. Use **More filters → Profit in → Starting currency** to require profit in the same currency you started with.

**Worked example.** In the bundled recording ending 19 December 2026 at 16:00 UTC, 20 Divine Orbs at the default settings produced this top estimate. It illustrates the arithmetic only.

| Order | I have | I want | Gold |
| --- | --- | --- | ---: |
| 1 | 12 Divine | 253 Chaos | 40,480 |
| 2 | 221 Chaos | 3,114 Exalted | 373,680 |
| 3 | 3,114 Exalted | 64 Perfect Orbs of Augmentation | 11,520 |
| 4 | 64 Perfect Orbs of Augmentation | 12 Divine | 9,600 |

Eight Divine stay in reserve. Order 2 spends 221 of the 253 Chaos, leaving **32 Chaos**. The final balance would be 20 Divine plus 32 Chaos after paying 435,280 gold. The 32 Chaos were worth approximately 1.486 Divine at that hourly ratio, for a modeled 12.38% on the 12 Divine committed. There is no extra 1.486 Divine payment.

**Market and filters.** The scanner evaluates simple routes of three or four orders. It starts with core currencies. **All priced items** also includes other exchange items with known fees. The default scan reduces each conversion rate by 2%, limits each order to 1% of the traded volume in both directions, and requires a qualifying result at the same stake in two of the preceding three hours. The budget is a ceiling. A smaller trade can fit more constraints. If nothing qualifies, check gold first, then review the minimum return and history requirement. An empty result is valid.

## Read the estimated window

The window asks how long this stake might keep meeting the chosen minimum return. A falling price trend or a history of short-lived opportunities can shorten it. It is a rough scenario capped at six hours. A forecast is neither an order expiry nor a prediction of fill time.

- The chart replays the same stake against earlier ratios. Hollow markers flag a volume constraint. The dotted line projects the recent slope and the shaded area shows variation in recent slopes. It is not a confidence interval.
- **Size uncertain** means fewer than five usable follow-up hours. In the example, prices cleared the target in 24 of 24 hours, but only four passed at full size. Try a smaller amount.
- **Too volatile** or **Too little history** means that a timed estimate would be unreliable. **Refresh needed** means the last report is stale. The forecast always uses hourly observations, even while entering quotes.
- Select **Scan again** after a new hour is published. No unattended scanning runs in the background. If a refresh fails, a warning identifies previously loaded data. The recorded example always stays labeled.

## Data and privacy

The web edition uses a shared cache on Cloudflare. The Windows edition reads the [GGG public exchange archive](https://www.pathofexile.com/developer/docs/reference#currencyexchange) directly and keeps up to 72 public hourly summaries locally. Requests specify the hour. Budgets and quote checks remain in the current session. The calculator has no access to a game account, game memory or game controls.

The included mapping uses [PoE2 Scout item identities](https://api.poe2scout.com/swagger/index.html) and the [PoE2DB exchange fee table](https://poe2db.tw/us/Currency_Exchange). Game changes can introduce missing items or outdated fees. **How it works** shows current coverage. Confirm costs in game before committing an order.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way. See NOTICES.txt in the distribution for dependency notices.
