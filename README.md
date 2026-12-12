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

## Analytics events

`game.js` pushes these events to the dataLayer. Each push sets every key below, unused ones as `undefined`, so values never carry over from an earlier event.

| Event | Parameters |
|---|---|
| `game_start` | none |
| `round_complete` | `round`, `score` (round score), `target`, `board_clears`, `peak_combo` (this round) |
| `upgrade_pick` | `round`, `upgrade_id`, `upgrade_level` |
| `game_over` | `round`, `score` (total), `target`, `board_clears` (last round), `peak_combo` (whole game), `new_best`, `duration_sec` |
| `game_quit` | `round`, `score`, `peak_combo`, `duration_sec` |
| `combo_milestone` | `combo` (25, 50, 100, 200, 400, 800; each only the first time it is reached in a game), `round` |
| `setting_change` | `setting` (`sound` or `calm_mode`), `setting_value` (`on` or `off`) |

`deploy/gtm-stim-max-events.json` is a GTM container import that sends them to GA4. In GTM go to Admin → Import container, choose that file, pick a workspace and **Merge** (rename conflicting). After importing, open the `const - GA4 measurement ID` variable and set it to the Stim-Max GA4 web stream ID, then preview and publish. It adds:

- **Google tag - Stim-Max GA4** on all pages
- **GA4 - Stim-Max game events**, which sends the event name plus all parameters, fired by the **CE - Stim-Max game events** trigger
- a data layer variable for each parameter, and the measurement ID constant

To report on the parameters in GA4, register them under Admin → Custom definitions. Make `upgrade_id`, `setting`, `setting_value` and `new_best` event-scoped custom dimensions, and `round`, `score`, `target`, `board_clears`, `peak_combo`, `upgrade_level`, `duration_sec` and `combo` custom metrics.

Running `__ov.sim()` in the console of the live site also sends these events, so use it on a local copy.

`analytics.js` loads Stim-Max's own GTM container (GTM-WNJMNCJV) and then the shared yeahlolnice container (GTM-W5SZSFFV); both read the same dataLayer.
