# SafeCall

Workplace-safety training game (Phaser + Next.js + TypeScript). A character walks through a tilemap factory,
collides with walls and machines, inspects hazards with E, and decides in a React dialog.
Decisions are scored by a deterministic rules module (see the Scoring and XP Design) and logged as JSON
(the input for the coach debrief).

Based on the MIT-licensed official template https://github.com/phaserjs/template-nextjs
(telemetry script `log.js` removed).

Needs Node 20.9 or newer (`.nvmrc` pins 24.11.0; run `nvm use` first).

    npm install
    npm run dev        # http://localhost:8080
    npm run build      # static export to dist/

Controls: WASD or arrow keys to move, E to inspect a hazard. An unsafe choice can be retried once.

Structure:
- src/game/data/hazards.ts   scenario content (data)
- src/game/rules.ts          hazard states, scoring and XP; no Phaser or React
- src/game/scenes/Factory.ts tilemap, player, hazards, EventBus events
- src/App.tsx                HUD, decision dialog, mission log
