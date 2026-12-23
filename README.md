# Hotfix Hero: Infinite Dash

A one-round booth minigame. Patch 14.25 shipped the Assassin with a 0.1s dash cooldown; change one
number, deploy, and watch the same 1v3 fight play out differently.

React, Vite and Tailwind CSS. The arena is HTML5 Canvas and the sound is Web Audio. There are no
images, fonts, audio files or API calls, so it runs offline once loaded.

```bash
npm install
npm run dev       # local development
npm test          # checks the outcome of every slider value
npm run build     # type-check and build to dist/
```

Every push to `main` builds and deploys to GitHub Pages (`.github/workflows/deploy.yml`). The repository
needs Settings > Pages > Source set to "GitHub Actions" once.

`base` in `vite.config.ts` is `/hotfix-hero/` to match the Pages URL. To host at a domain root instead,
such as on Vercel, build with `npm run build -- --base=/`.

## How it works

| File | Role |
| --- | --- |
| `src/game/sim.ts` | The fight: movement, aim lag, projectiles, collisions. Fixed 120 Hz steps, no DOM. |
| `src/game/render.ts` | Draws the fight. Cosmetic state only. |
| `src/game/audio.ts` | Synthesised sound effects. |
| `src/components/` | Title, arena, code editor, combat log and result banner. |

`dashCooldown` only sets how soon the Assassin may dash again. The verdict is read from who is left
standing. Replays are deterministic: the same value gives the same fight in every browser.

| Cooldown | Outcome |
| --- | --- |
| 0.1 – 1.0s | Broken: the Assassin wipes all three |
| 1.1 – 2.3s | Balanced: the Defenders win but lose at least one |
| 2.4 – 5.0s | Over-nerfed: the Defenders lose nobody |

To rebalance, edit `TUNING` in `sim.ts` and run `npm test`. Any change there gives a different fight,
so `REPLAY_SEED` may need changing too.
