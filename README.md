<p align="center"><img src="icons/128.png" width="96" alt=""></p>
<h1 align="center">Tally</h1>
<p align="center">A free trading companion for Roblox limiteds.<br>Values on every trade, profit tracking, trade ideas, market signals and alerts.<br>No account, no server, no tracking.</p>

<p align="center">
<a href="#install">Install</a> · <a href="#features">Features</a> · <a href="#privacy-and-safety">Privacy and safety</a> · <a href="#for-developers">For developers</a>
</p>

![Values, totals and win or loss on Roblox's trades page](docs/trades-page.webp)

## Main features

| | |
| :---: | :---: |
| **[Trade panel](#trade-panel)**<br>Every trade, checked against your own rules<br><br>![Trade panel](docs/trade-panel.webp) | **[Trade ideas](#trade-ideas)**<br>Trades that fit your rules, and who to send them to<br><br>![Trade ideas](docs/suggest.webp) |
| **[Profit](#profit)**<br>What you really made, using values from the day of each trade<br><br>![Profit](docs/profit.webp) | **[Market signals](#market)**<br>Projected, lowering, may rise and more<br><br>![Market signals](docs/market.webp) |
| **[Builder](#builder)**<br>Build an offer, or let it find the best combination<br><br>![Builder](docs/builder.webp) | **[Past trades and owners](#past-trades-and-owners)**<br>What an item was traded for before, and who has it<br><br>![Past trades](docs/past-trades.webp) |
| **[Inventory](#inventory)**<br>Your worth, a health score and holds<br><br>![Inventory](docs/inventory.webp) | **[Themes](#themes)**<br>Seven looks, most with moving 3D scenes<br><br>![Themes](docs/themes.webp) |

**Tally only reads.** It never sends, accepts, declines or cancels a trade. You always press those buttons yourself on Roblox.

<sub>The pictures were taken on a test copy of Roblox's trades page. The players and trades are made up.</sub>

## Install

Works in Chrome, Edge, Brave and Opera, version 120 or newer.

### 1. Download it

Open the **[latest release](https://github.com/PRAJWALKECYY/Tally/releases/latest)**, scroll to **Assets** and click the **Tally** zip, not the "Source code" ones.

![An arrow pointing at the Tally zip in the release's Assets list](docs/install/1-download.webp)

### 2. Unzip it

Right-click the zip and press **Extract All**. Keep the folder somewhere safe: if you delete or move it, Tally stops working.

![An arrow pointing at Extract All in the zip's right-click menu](docs/install/2-unzip.webp)

### 3. Turn on Developer mode

Type `chrome://extensions` in the address bar and press Enter. In Edge it's `edge://extensions`, where the switch is in a different spot. Turn on **Developer mode**.

![An arrow pointing at the Developer mode switch at the top right](docs/install/3-developer-mode.webp)

### 4. Press Load unpacked

![An arrow pointing at the Load unpacked button at the top left](docs/install/4-load-unpacked.webp)

### 5. Choose the Tally folder

Open the folder you unzipped, click the **Tally** folder inside it, then press **Select Folder**.

![Arrows pointing at the Tally folder, then at Select Folder](docs/install/5-choose-folder.webp)

If it says the manifest file is missing, you picked the outer folder. Choose the **Tally** folder inside it, the one with `manifest.json` in it.

### 6. Check that it's on

Tally now shows in your extensions, with its switch on.

![An arrow pointing at Tally's switch, turned on](docs/install/6-installed.webp)

### 7. Open it on Roblox

Go to [roblox.com/trades](https://www.roblox.com/trades) and refresh the page if it was already open. Press **Trade panel**, or **Alt+T** on any Roblox page.

![An arrow pointing at the Trade panel button on Roblox's trades page](docs/install/7-trade-panel.webp)

<sub>Steps 2 and 5 are drawings, so your windows will look a little different.</sub>

### Updating

Replace the files, press reload on the extensions page, then refresh Roblox. Your settings and history stay.

## Features

- [On Roblox's pages](#on-robloxs-pages)
- [Trade panel](#trade-panel)
- [Offer checker and results](#offer-checker-and-results)
- [Trade ideas](#trade-ideas)
- [Builder](#builder)
- [Profit](#profit)
- [What to improve](#what-to-improve)
- [Market](#market)
- [Past trades and owners](#past-trades-and-owners)
- [Inventory](#inventory)
- [Display case](#display-case)
- [Proofs](#proofs)
- [Alerts and sounds](#alerts-and-sounds)
- [Toolbar popup](#toolbar-popup)
- [Themes](#themes)

### On Roblox's pages

Hover any item to see its value, RAP, demand, recent prices and what it usually sells for.

![Item card on hover](docs/item-card.webp)

- **Value under each item's RAP**, with value and demand totals for both sides.
- **RAP and Value difference** between the sides, in numbers and percent.
- **A give and get box on every trade in your list**, green or red, so you can see good offers without opening them.
- **Projected and rare marks** on items.
- **Quick links:** the trader on Rolimons, past owners of that exact copy, and past trades.
- **Blur serials:** the eye button hides serial numbers for screenshots. Off by default.
- **Other pages:** value and demand on item pages, RAP and value on profiles.

Each one can be turned off in Settings. It works next to RoValk: where RoValk already shows a box or value, Tally doesn't add a second one.

### Trade panel

All your trades in one window: inbound, outbound, completed and inactive.

![Trade panel with checks](docs/trade-panel.webp)

- **Checks before you answer:** up to five plain lines on each open trade. They cover whether the gain fits your own rules, projected items, items without a set value, slow sellers, low demand, and your not-for-trade and want lists. Tally shows them; you decide.
- **Better counters:** up to three better trades from that trader's own items, for the same things you'd give. Press one to open it in the Builder.
- **About this trader:** what their inventory is worth, how earlier trades with you ended, how far off their open offers usually are, and a private note only you can see.
- **Sort and filter:** by best % or gain, wins, losses, upgrades or projecteds. Search by player or item. J and K move through the list.
- **Refreshes itself** about once a minute, so answered trades leave on their own.

![More about the trade and the trader](docs/trader.webp)

### Offer checker and results

In **Trades, Outbound**:

- **Offer checker:** checks that each player still has the items, and points out offers sent twice, values that moved against you, and offers with no answer after 3 days. It never cancels anything.
- **Offer results:** how many of your offers from the last 90 days were accepted, by how much you offered, so you can see whether paying more helps you.
- **Sent today:** how many trades you sent in the last 24 hours. Traders report a limit of about 100 a day; Roblox hasn't published a number.

### Trade ideas

The **Suggest** tab finds trades that fit your own rules and names someone who has the items.

![Trade ideas](docs/suggest.webp)

- **Your rules:** how much to overpay or ask for by value, never-give and never-take lists, the fewest sales a day, and the biggest RAP drop you accept.
- **Smart order:** getting rising items and giving away lowering ones comes first. Items of yours that may rise are kept, and nothing selling under once a day is taken.
- **Partners who may say yes:** people asking for your item in trade ads, people online, and people who got the item recently.
- **Checked when you open it:** Tally looks at that person's inventory, so you don't chase items they no longer have.
- **Open on Roblox:** opens Roblox's trade window and selects both sides for you. You check it and press send yourself. Robux amounts are listed for you to type.

### Builder

![Builder](docs/builder.webp)

- **Load anyone's items** by name, or pick from every limited.
- **Best combination:** one item given is treated as a downgrade, several as an upgrade. It picks the most profitable return inside your rules. Press again for the next best.
- **Find offers:** finds combinations of your items inside an overpay range you choose.
- **Already sent?** It tells you if that person already has an open offer from you.
- **Open on Roblox** and **Proof** work here too.

### Profit

What your completed trades gained or lost, using item values from the day of each trade.

![Profit graph](docs/profit.webp)

- **Graph over 7 days to all time**, in value or RAP, with your best and worst trades marked. Click it to see what you owned that day.
- **Trades won, average, best and worst trade**, profit by month, and a goal you can set.
- **What cost you most:** overpaying, or items that dropped.
- **What each item has done** since you got it.
- **Search every old trade** by item, player or serial.

The first setup reads your history in the background and takes a few minutes. After that it opens at once. Until every old price is in, totals are marked as an estimate.

### What to improve

At the bottom of Profit. It compares any two months and splits the whole difference into causes that add up.

![What to improve](docs/improve.webp)

- **Where the difference came from:** what you made per trade, trade size, number of trades, and items that went up or down.
- **What cost you**, against your own trade rules, with the trades behind each one.
- **The market too:** how items of each size moved for everyone, so you can tell a bad month from a bad market.

### Market

![Market signals](docs/market.webp)

- **Signals for every limited**, each with its reason: May rise, May drop, Lowering, Semi-proj, Warnings, Silent proj, Selling low, New, Projected and Nuked. Yours and wanted items come first.
- **Search** by name, acronym or ID.
- **Busiest:** the 25 most traded items over 24 hours or 7 days.
- **Live trades:** the latest completed trades on Roblox, by size, or only ones with your items.
- **Ads and changes:** Rolimons trade ads that match what you own or want, and the latest value changes.

![Live trades](docs/live-trades.webp)

<details>
<summary>How the signals are worked out</summary>

- Solid **Rising** and **Lowering** are Rolimons' own labels. **May rise** and **May drop** are Tally's reading of recent prices, only for items with a set value.
- **May rise** needs all of these: RAP at or above value, RAP up over 5% in 30 days and still up this week, and a usual cheapest price (middle of the last three days) over 5% above value. **May drop** needs the opposite.
- Checked on two years of history for 39 valued items: 79% of "may rise" moments were followed by a higher value within 30 days (36% normally), and 61% of "may drop" by a lower one (37% normally). A hint, not a promise.
- **Selling low** means the cheapest copy is 15% or more under value. **New** means first seen in the last 7 days.
- Climbs and crashes are read from the prices Tally saves once a day, so Silent proj and Nuked fill in over the first week.
- These words have no official definition, so the cutoffs are Tally's and are shown on screen.

</details>

### Past trades and owners

![Past trades of an item](docs/past-trades.webp)

- **Past trades of any item or player**, for every copy or just that one, over 7 days, 30 days or all time.
- **What it usually brings back** when it goes alone for several items.
- **Owners:** who holds the item, sorted by who was online last, newest owner or serial. **Build offer** opens the Builder with that person and item.
- **Where to find it:** the clock button on items, and the Past trades buttons in the panel, on Roblox's trade, profile and item pages, and in the toolbar popup.

This data comes from [RoUtility](https://routility.io)'s free public API and is credited in the window. It's only asked for when you open one of these views. RoUtility works trades out from items changing hands, so some are missing.

### Inventory

![Inventory](docs/inventory.webp)

- **Total value and RAP**, with a daily history.
- **Inventory health:** a score out of 100 and what pulls it down: projected, lowering, low demand, slow selling, no set value, or too much in one item. Click a line to see those items. The score is Tally's own yardstick.
- **Hold countdown:** the longest an item on hold should still take. Roblox doesn't say when a hold ends, so it counts from when Tally first saw the item.
- **Not for trade** and **want** lists that the other tabs follow.
- **Filters** for rising, lowering, projected, on hold and want list.

### Display case

Your avatar on a throne, with up to four of your limiteds floating beside it. Press **Display case** in Inventory. Only you see it, and your Roblox profile doesn't change. **Take picture** saves the whole scene as a large picture you can share.

![Display case](docs/display-case.webp)

- **Six throne rooms:** Ascendant, Dominion, Inferno, Frost, Void and Storm, each with its own light, fire, fog or weather.
- **Four poses:** Throne, Stand, Wave and Float. Your avatar breathes, looks around and follows your pointer.
- Drag your avatar or an item to turn it. Anything Roblox has no 3D model for is shown as its normal picture.

| Dominion | Inferno |
| :---: | :---: |
| ![Dominion room](docs/display-dominion.webp) | ![Inferno room](docs/display-inferno.webp) |
| **Frost** | **Void** |
| ![Frost room](docs/display-frost.webp) | ![Void room](docs/display-void.webp) |

### Proofs

A picture of any trade and matching text to paste, with values from the day of the trade when Tally has them. Choose whether to show value, RAP, the trader's name and serials.

![Trade proof](docs/proof.webp)

**Proof collection:** Market > Proofs lists finished trades from everyone, newest first, written the way traders post them, with the OP or LB worked out. Search any item to see only its proofs, keep to items you own or want, or show just the big ones. "Your trades" does the same for your own. Other people's trades come from [RoUtility](https://routility.io), so some are missing.

![Proof collection](docs/proof-collection.webp)

### Alerts and sounds

![Alert settings](docs/alerts.webp)

- **New trades** are checked every 15 seconds and **completed trades** every 30, with or without a Roblox tab open. Alerts name the items and warn about projecteds.
- **Only alert me above:** skip offers under a percent you choose.
- **Value changes** on items you own or want.
- **Item off hold** and **item alerts:** hear when an item can be traded again, or when its value or RAP reaches a number. Both are off by default.
- **Sounds:** six built in, Chrome's own, none, or your own MP3, WAV or OGG. Pick a different one for each kind of alert.
- **Alerts with Chrome closed:** turn it on in the toolbar popup. Chrome then stays in the system tray and starts with your PC.

### Toolbar popup

Click Tally in the toolbar to see your total, your profit over time, your goal and best items, and your latest inbound trades, without opening Roblox.

- **Quick view:** click an inbound trade to open it right there, with every item, its value, RAP and demand, and what you win or lose. The arrows go through all your inbound trades.
- **Item details:** click an item for its cheapest price, its Rolimons and Roblox pages, and its past trades.
- **Search** any item or player.

<p align="center"><img src="docs/popup.webp" width="270" alt="Total, profit and latest trades in the toolbar popup"> &nbsp; <img src="docs/popup-quick-view.webp" width="270" alt="Quick view of an inbound trade in the toolbar popup"> &nbsp; <img src="docs/popup-search.webp" width="270" alt="Item search in the toolbar popup"></p>

### Themes

Normal, Old school, Christmas, Halloween, Midnight, Sakura and Gold. Normal is the default. Themes only change Tally's own window; Roblox keeps its normal look.

![Six themes](docs/themes.webp)

Every theme except Old school has a moving 3D scene. Effects can be Full, Calm or Off. They only run while the panel is open, and thin out or stop by themselves on a slow computer.

The panel fits any screen, from small phones to 4K and ultrawide monitors.

## Privacy and safety

- **Tally only reads.** It can't send, accept, decline or cancel a trade.
- **It never asks for or reads your password or session cookie.** It uses the sign-in your browser already has to load your trades, and keeps them in this browser.
- **What other sites see:** Rolimons sees which items' pages are looked up, not who you are on Roblox. RoUtility is only contacted when you open past trades, owners, Busiest or Live trades, and sees which player or item you looked up.
- **Private inventories stay private.** If Roblox refuses, Tally stops.
- **It adds to Roblox's pages but never hides, replaces or restyles them** (one exception, off by default: blurring serials on trade pages). It doesn't block ads or tracking.
- **Not approved by Roblox.** Tally was checked against Roblox's [reminder about third-party extensions](https://devforum.roblox.com/t/a-reminder-about-third-party-apps-launchers-and-extensions/5027773) of 11 December 2026, but Roblox has not reviewed or approved it. Roblox says only OAuth and Open Cloud are officially supported ways to access user data, and Tally uses neither. Using it is your own risk.

### Easy on Rolimons

Every Rolimons request goes through one gate in `src/sync.js`:

| What | Limit |
| --- | --- |
| Item pages | 6 a minute and 250 a day at most, 100 of those in the background |
| Value list | every 10 minutes at most |
| Trade ads | every 2 minutes at most |
| Catalog | every 2 hours at most |

If Rolimons says stop, all of it stops for 30 minutes, then 2 hours, 8 hours and a day if it happens again.

### Where the numbers come from

Values come from Rolimons: its public list, plus its catalog page for the limiteds that list leaves out. Old values come from its value changes page, and old RAP from its item pages. Prices and sales come from Roblox. They are a guide, not a guarantee.

If Roblox redesigns the trades page, the values on it may pause. Tally tells you, and the trade panel keeps working.

## For developers

Plain JavaScript and CSS (Manifest V3), with no build step and no dependencies. Load the folder, edit, reload.

| Files | What they do |
| --- | --- |
| `src/logic.js`, `ideas.js`, `signals.js`, `offers.js`, `coach.js` | The maths, with no page access |
| `src/background.js`, `sync.js`, `net.js` | Requests, limits, saved data and alerts |
| `src/page.js` | What Tally adds to Roblox's pages |
| `src/desk.js` and the files named after each view | The trade panel |
| `src/themes.css`, `fx.js`, `decor.js`, `art/` | Themes, effects and backdrops |

If you change it, please keep the request limits in `src/sync.js` and the RoUtility credit. Both keep those services usable for everyone.

Found a bug or have an idea? Open an issue. Please hide usernames in screenshots.

## Credits and license

[MIT](LICENSE). The idea for proofs came from [RoUtility](https://github.com/insane/routility-extension) (MIT); Tally's version is its own code.

Not affiliated with Roblox, Rolimons, RoValk or RoUtility.
