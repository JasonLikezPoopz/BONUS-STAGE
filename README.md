# Fare Quest

An 8-bit travel deal hunter. The whole screen is the game console. Walk a pixel traveler around the world map, press **A** at a town to set your start and **B** to set your destination. Tap **TRIP** to open trip options (dates or trip length, date flexibility, travelers, cabin, stops, budget, preferred airlines, ground travel), then press **START**. Trip options, deal results and alerts open as pop-up panels.

The traveler flies to the destination and you get a results screen with:

- Pre-filled searches on Google Flights, Kayak, Skyscanner, Momondo and Expedia
- Deal hunters: Slickdeals, Secret Flying, The Flight Deal, Going
- Direct links to your preferred airlines
- Ground options (Rome2rio, Google Maps, Amtrak, Trainline, Eurostar, FlixBus, Shinkansen…) with rough door-to-door time bars when driving or rail makes sense
- A rough fare range compared with your budget, plus booking tips

Open `index.html` in a browser. No build step.

Controls: arrows/WASD to walk, Shift to run, Z = A, X = B, M = world map, Enter = search, or click/tap a town.

Note: the fare range is an estimate from distance and season, not a live price. Live prices are on each linked site.

## iPhone app + deal alerts

Fare Quest is an installable web app, laid out for screens as small as the iPhone 13 mini.

**One-time setup (about 5 minutes):**

1. **Turn on GitHub Pages:** repo Settings → Pages → *Deploy from a branch* → `claude/optimistic-maxwell-szvs0v`, folder `/ (root)`. The app will live at https://jasonlikezpoopz.github.io/BONUS-STAGE/
2. **Add secret `VAPID_PRIVATE_KEY`:** repo Settings → Secrets and variables → Actions → New repository secret. (The key is the private half of the push keys; the public half is already in `index.html` and `alerts/check.mjs`.)
3. **On your iPhone (iOS 16.4+):** open the Pages URL in Safari → Share → *Add to Home Screen* → open Fare Quest from the home screen → scroll to **Deal Alerts** → *Turn on notifications*.
4. Pick routes and tap **★ Watch this route** (budget ÷ travelers = max price per ticket).
5. Tap **Copy alert setup** and paste it into a secret named `FAREQUEST_CONFIG`. Re-paste whenever your watch list changes.
6. Test it: Actions → *Deal alerts* → *Run workflow* → tick *Send a test notification*.

The `Deal alerts` workflow runs every 3 hours, reads the Slickdeals, Secret Flying and The Flight Deal feeds, and pushes a notification for each new post matching a watched route (destination, optionally origin, and price limit). Deals already sent are remembered as hashes in `alerts/seen.json`.
