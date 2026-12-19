# Currency Pilot in a browser

Use your phone, tablet or computer alongside Path of Exile 2. The calculator runs separately from the game. Pick your character's league, enter your currency budget and choose **Scan exchange**. Check **Trades through** before entering an order. The public exchange reports cover completed hours. They cannot tell you the current bid, ask or how fast an order will fill.

## On a phone

1. **Orders** opens the highest-ranked qualifying rotation and shows the stake, reserve, expected return, gold charge and each order. Verify the last order first in the game.
2. **Rotations** lets you search or sort the qualifying alternatives. Tap any result to open its orders. **Filters** changes the budget, minimum return, gold limit and other constraints.
3. **Check quotes** lets you use prices from the game. **Check a pair** compares a direct buy and resale. The calculator never places an order.

To save the site as an app, use **Add to device**. On iPhone or iPad, open it in Safari and use **Share → Add to Home Screen**. On Android, use the browser menu to add or install the app. If a chat app's embedded browser hides these controls, open the link in your main browser.

The first online visit saves the interface and a labeled recorded example on browsers with service workers and available storage. Private browsing or clearing site data can remove that copy. Fresh scans require internet access. Fully close previously opened tabs and reopen the site to pick up a pending update.

## Run from source

Use Node 24 LTS with npm. From the repository root, run the following commands. On Windows PowerShell, use `npm.cmd` and `npx.cmd` if script execution is restricted.

```sh
npm ci
npm run dev
```

Open the localhost address printed by Wrangler. This serves both the interface and the read-only market route. The recorded example works without a game account or a Cloudflare login. An online scan contacts [GGG's public archive](https://www.pathofexile.com/developer/docs/reference#currencyexchange) from the local Worker runtime.

## Deploy to Cloudflare Workers

Use a Cloudflare account on the Free plan. The Worker serves the site on the included `workers.dev` subdomain. A custom domain, DNS change, separate hosting plan and database are all optional. The name in [wrangler.jsonc](../wrangler.jsonc) is `currency-pilot`. Choose another available name there before your first deployment if that name is already used in your account.

[Deploy your own copy on Cloudflare](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2FNocturnxl%2Fcurrency-pilot) or use the following commands from a local checkout. With a repository connection, use the repository root and the deploy command `npx wrangler deploy`. Wrangler runs the web build automatically.

```sh
npm ci
npx wrangler deploy --dry-run
npx wrangler login
npm run deploy
```

Wrangler runs the build defined in the configuration. It packages [the Worker](../web/worker.js) and only the files in `release/web/`. Keep credentials and private claim links outside the repository and the web bundle. For a new deployment, follow the account prompts to register your Workers subdomain if needed. Open the HTTPS address printed after deployment. Verify the recorded example, then run a fresh scan and check the league, timestamp and number of reports.

[Cloudflare's static assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) do not consume the dynamic Worker request allowance. [Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) currently includes 100,000 dynamic requests per day for the account. A fresh uncached scan normally requests 24 reports, and can request 25 during publication lag. Four thousand full scans is an approximate daily planning figure if there are no other dynamic requests. Repeat visits can reuse cached responses. Inspect the account's usage before a larger rollout.

## How data flows

- The browser requests a UTC hour from the same site. The Worker accepts only GET requests for aligned timestamps in the last 25 closed hours and fetches only the fixed PoE 2 archive path. It never forwards the player's request headers or query parameters.
- Each location can cache the newest report for up to a minute and older reports for six hours. The Worker streams each public report to the client. A browser worker checks the timestamp and volume data, excludes private leagues, maps the known currencies, and sends the selected league's trades to the calculator.
- Both editions use the [same ranking engine](../ui/market.js), [catalogue](../ui/catalog.json), order arithmetic and margin projection. The first four reports are enough to start ranking. Remaining history fills the outlook. Incomplete history, failed refreshes and old data carry warnings.
- The offline service worker caches only the app and its recorded demonstration. It never substitutes an example for a failed exchange response. Budget, gold, league choice and manually checked orders stay on the device. There is no sign-in or client analytics. The host processes normal connection information such as IP addresses.

## Verification

```sh
npm test
npm run test:web
npx playwright install webkit
node tests/web.mjs --webkit
npm run ui
```

The default browser tests use an installed Microsoft Edge. WebKit uses the same tests with Playwright's WebKit runtime. The fixtures reconstruct 24 hours from the bundled public recording. Tests cover the price and gold calculations, phone and tablet breakpoints, desktop layout, cancelled scans, unsuccessful refreshes, offline reopening and manual quotes. These are browser simulations, independent of a physical console or phone.

The [Windows build](Engineering.md) remains independent of the website. It uses the original Rust loader and requires no Cloudflare service.
