<div align="center">

<img src="docs/brand/logo.png" alt="Currency Pilot compass" width="92">

# Currency Pilot

**See the whole trade before you spend a single orb.**

A Path of Exile 2 currency calculator for browsers and Windows.<br>
Compare rotations, check your gold cost and see how long a margin might last.

<a href="https://github.com/Nocturnxl/currency-pilot/releases/download/v1.1.0/Currency-Pilot-1.1.0-win64.zip"><img src="docs/brand/download.svg" width="306" alt="Download Currency Pilot 1.1.0 for Windows x64"></a>

<img src="docs/brand/features.svg" alt="Web · Windows x64 · Read only · Offline demo" width="406">

[Mobile](#on-a-phone-or-tablet) · [Windows](#download) · [Quick start](#quick-start) · [20 Divine example](#a-20-divine-example) · [Privacy](#privacy) · [Docs](#documentation)

</div>

<br>

<a href="docs/start.png"><img src="docs/start.png" alt="Currency Pilot opens on a masked trader beside the currency budget, league, available gold and minimum return controls." width="100%"></a>

## On a phone or tablet

Playing on console? Keep Currency Pilot open beside your game. Enter your budget and pick the same league as your character. **Orders** shows what to give and request at the exchange. Tap **Rotations** to compare other routes or **Filters** to adjust your limits.

<p align="center">
  <a href="docs/mobile-budget.png"><img width="31%" src="docs/mobile-budget.png" alt="Enter a 20 Divine budget on a phone"></a>
  <a href="docs/mobile-orders.png"><img width="31%" src="docs/mobile-orders.png" alt="See the stake, profit, available volume and gold cost for the top rotation"></a>
  <a href="docs/mobile-rotations.png"><img width="31%" src="docs/mobile-rotations.png" alt="Compare and search ranked rotations"></a>
</p>

**Add to device** explains how to save a home-screen shortcut. After an online visit, supported browsers can reopen the recorded example offline. A new scan needs an internet connection. [Web setup and hosting](docs/Web.md)

## A 20 Divine example

You have **20 Divine Orbs**. The top route in the included recording only needs **12**. It buys 253 Chaos, spends 221 of them on the next order, then works back to 12 Divine. You would finish with your original 20 Divine and **32 Chaos** if every order filled for the amounts shown.

The catch is gold. That rotation costs **435,280 gold**. The smaller test uses **2 Divine** and costs **74,620 gold**. Its projected profit drops to **4 Chaos**.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/route.png"><img src="docs/route.png" alt="The ranked 12 Divine route keeps 32 Chaos with 8 Divine in reserve." width="100%"></a>
      <p align="center"><sub>Ranked lot · 12 Divine committed</sub></p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/test-lot.png"><img src="docs/test-lot.png" alt="The smaller 2 Divine test keeps 4 Chaos and needs less gold." width="100%"></a>
      <p align="center"><sub>Smallest test · 2 Divine committed</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/orders.png"><img src="docs/orders.png" alt="Each exchange order shows the two whole amounts and the gold required." width="100%"></a>
      <p align="center"><sub>Order totals · Check the final sale first</sub></p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/outlook.png"><img src="docs/outlook.png" alt="The price target held in 24 recorded hours but volume supported this size in only four." width="100%"></a>
      <p align="center"><sub>Margin outlook · Price and trading volume</sub></p>
    </td>
  </tr>
</table>

<sub>These are screenshots of the built-in Conquerors of Wraeclast recording ending 19 December 2026 at 16:00 UTC. Select a screenshot to enlarge it.</sub>

**Check prices in game before trading.** [GGG’s public exchange data](https://www.pathofexile.com/developer/docs/reference#currencyexchange) covers completed hours. Verify the current buy and sell quotes and available quantities in game. A profitable estimate can disappear before your first order fills.

[Full dashboard](docs/example.png) · [Edit the orders](docs/quote-entry.png) · [Check a direct buy and resale](docs/spread.png)

## Download

[**Download Currency Pilot for Windows x64**](https://github.com/Nocturnxl/currency-pilot/releases/download/v1.1.0/Currency-Pilot-1.1.0-win64.zip) · [Release notes](https://github.com/Nocturnxl/currency-pilot/releases/tag/v1.1.0) · [Checksums](https://github.com/Nocturnxl/currency-pilot/releases/download/v1.1.0/SHA256SUMS.txt) · [Windows release source](https://github.com/Nocturnxl/currency-pilot/releases/download/v1.1.0/Currency-Pilot-1.1.0-source.zip) · [Current web and Windows source](https://github.com/Nocturnxl/currency-pilot/archive/refs/heads/main.zip)

Extract **Currency-Pilot-1.1.0-win64.zip** and open **Currency Pilot.exe**. The program is unsigned. You can compare the ZIP’s SHA-256 hash with the published checksums.

Windows x64 and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) are required. There is no installer. You can explore the recorded market offline. A new market scan requires internet access.

## Quick start

1. Enter your budget in Divine, Exalted or Chaos Orbs. Choose your league and minimum return. Add your available gold to rule out unaffordable trades.
2. Choose **Scan exchange**. Confirm the league and **Trades through** timestamp. The first routes appear while the remaining history loads.
3. Start with **Most profit**. Compare **Best return** or **Profit per gold** if you prefer a smaller commitment or have limited gold.
4. Check the final order in game, then work backwards. Use **Check quotes** to put the current whole amounts into each row. **Keep check** compares those entries for this scan.
5. If the market looks thin, choose **Try a smaller lot** and verify all the quantities again. For a single-pair spread, use **Check a pair** and enter both sides.

## What the scanner checks

| Question | What you can see |
| --- | --- |
| How much do I actually spend? | The chosen stake, unused reserve, final payment and any retained change in a major currency. |
| Can I afford the orders? | Whole-orb quantities, estimated gold per order and what remains under your cap. |
| Which routes qualify? | Three- and four-order loops through covered pairs. The default settings allow 2% less received per order and limit each side to 1% of hourly volume. |
| Was it a one-hour spike? | By default, the same stake must also have cleared your target in at least two of the preceding three hours. |
| How long might it last? | A price trend over the latest consecutive hours and a separate check of how often the stake kept qualifying. The projection stops at six hours. |
| Can I use my own prices? | Manual quotes show missing currency, a principal shortfall, excess gold cost or a return below target. |

The ranking compares estimated profit for a **single rotation**. A fill time cannot be inferred from aggregate data. The app flags insufficient history and volatile prices. [How the model works](docs/Engineering.md#trajectory-and-limitations) explains the assumptions and the short historical replay.

## Privacy

Your budget, league choice and manually entered quotes stay on your device. The browser requests public reports by hour through a Cloudflare Worker. Cloudflare receives normal web request information such as your IP address. The Windows app requests reports directly from GGG and keeps up to 72 reports locally. The copy buttons write order text to the clipboard only when you select them.

No game login, game-file access, screen reading, input automation, trade placement or app analytics. Both editions include the artwork, font and demonstration market.

## Documentation

| Resource | Contents |
| --- | --- |
| [Player guide](docs/Guide.md) | Order-by-order walkthrough, filters, quote checks and forecast warnings |
| [Web edition](docs/Web.md) | Mobile setup, offline behavior, local browser testing and Cloudflare deployment |
| [Build and verification](docs/Engineering.md) | Rebuild the Windows app, inspect the calculations and run the tests |
| [Release history](CHANGELOG.md) | Changes in the interface and packaging |
| [Artwork and credits](docs/Artwork.md) | Original artwork, font license and data sources |
| [Third-party notices](NOTICES.txt) | Dependency and font notices for the Windows distribution |

If you [report a discrepancy](https://github.com/Nocturnxl/currency-pilot/issues/new), include the league, the **Trades through** time, scan settings and the order amounts. Leave out private messages and account details.

Data comes from [Grinding Gear Games](https://www.pathofexile.com/developer/docs/reference#currencyexchange), [PoE2 Scout](https://api.poe2scout.com/swagger/index.html) and [PoE2DB](https://poe2db.tw/us/Currency_Exchange). Confirm the gold charge in game, especially after a patch.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
