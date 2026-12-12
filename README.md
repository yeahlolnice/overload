# Overload

An arcade chain-reaction game: one HTML page and one script, no dependencies. Tap or hold to fire glowing orbs into a field of pegs. Splitters spawn more orbs, bombs set off chain explosions, gold is worth a lot. Beat each round's score target, pick one of three upgrades, and keep going until it melts.

## Play

Serve this folder with any static file server and open it (opening `index.html` straight from disk also works). It has no build step and no dependencies; the Rubik font loads from Google Fonts and falls back to the system font without network.

- Tap or hold on the board to fire (Space also fires)
- P or Esc pauses
- 1, 2 or 3 picks an upgrade
- Calm mode cuts screen shake, flashes and vibration

Best score and settings are saved in the browser (`localStorage`).

## How it works

- Each round lasts 30 seconds; when time runs out the orbs still in play finish falling and still score.
- Popping 80% of a board triggers a **sweep**: the rest detonate. A fully cleared board adds +0.25 to that round's board multiplier.
- Points = peg value × combo multiplier (grows with the square root of the combo) × Greed × board multiplier × 1.4^(round − 1).
- Round target = 12,000 × 2.3^(round − 1).
- Orbs are capped at 520; spawns over the cap turn into points.

## Balancing

From the browser console, `__ov.sim(45)` plays 45 seconds of the current round instantly with random aim, and `__ov.pick(i)` picks upgrade card `i`. With random aim and random upgrades, test runs end between rounds 5 and 14.

## Deploying

The site is static and runs on the Pi as an nginx site on **localhost:8084** (`/var/www/overload.yeahlolnice.com`), reached through the Cloudflare tunnel at https://stim-max.yeahlolnice.com/. To deploy or update, run this from the repo folder in Git Bash:

```bash
bash deploy/deploy.sh
```

It copies the four site files over SSH, installs `deploy/nginx.conf` as the site config, reloads nginx and checks that the site answers. The game script lives in `game.js` rather than inline, so the CSP can forbid inline scripts.

`analytics.js` loads the shared yeahlolnice GTM container (GTM-W5SZSFFV). Add Overload's own container id to its list if it gets one.
