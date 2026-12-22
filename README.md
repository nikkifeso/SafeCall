# SafeCall

Workplace-safety training game (Phaser + Next.js + TypeScript). A character walks through a tilemap factory,
collides with walls and machines, inspects hazards with E, and decides in a React dialog.
Decisions are scored by a deterministic rules module (see the Scoring and XP Design). Leaving the spill
unsafe arms a consequence chain: a near-miss happens later in the mission. A rule-based coach turns the
mission summary into a debrief on the results screen.

Based on the MIT-licensed official template https://github.com/phaserjs/template-nextjs
(telemetry script `log.js` removed).

Needs Node 20.9 or newer (`.nvmrc` pins 24.11.0; run `nvm use` first).

    npm install
    npm run dev        # http://localhost:8080
    npm run build      # static export to dist/

Controls: WASD or arrow keys to move, E to inspect a hazard. In dialogs: arrow keys + Enter, or A/B/C.
An unsafe choice can be retried once by coming back to the hazard.

Structure:
- src/game/data/hazards.ts   scenario content: Shivani's texts and sources
- src/game/rules.ts          hazard states, scoring, XP and the consequence chain; no Phaser or React
- src/game/coach.ts          rule-based coach debrief and reflection question
- src/game/progress.ts       saved progress in localStorage: mission in progress and best results
- src/game/scenes/Factory.ts tilemap, player, hazards, near-miss scene, EventBus events
- src/App.tsx                HUD, decision dialog, near-miss, exit and results screens
- src/theme.ts               UI themes (Night shift arcade, Daylight, Hi-vis industrial, Synthwave); colours in src/styles/globals.css
- src/game/art.ts            hazard and player art paths, shared by the scene and the UI
- public/ui/                 UI icons from Afreen's art pack (safecall_art_pack/)
- public/assets/             player, hazard and tile art from the art pack, loaded by the Factory scene

Still to do:
- Tests: no test setup yet. Unit tests for rules.ts (scoring, XP, consequence chain), coach.ts and
  progress.ts (rejecting broken or outdated saves, best-result updates).
- More consequence chains: only the spill has one; the damaged cable or blocked exit could follow.
- Inspect prompt: the "Press E to inspect" pill covers the hazard when approached from below.
- HUD on the briefing: with a saved mission it shows 0 / 150 until Continue is pressed.
- Near-miss worker: reuses the tinted player sprite; needs its own art (worker.png from the art pack).
- High-DPI screens: the game can look slightly soft on Retina displays (render at device pixel ratio).
