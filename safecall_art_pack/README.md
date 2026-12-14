# Safe Call — Art & UI handoff

A compact, transparent-PNG asset pack for the Phaser factory scene and React HUD. Art is intentionally simple, readable at small sizes, and consistent with the Safe Call pitch logo and page 4 factory concept.

## Visual direction
- **Safe Call red:** `#E50046` — primary action, selected state, important feedback.
- **Slate:** `#40515A` — structural surfaces, text, machinery, secondary controls.
- **Deep slate:** `#29363D` — outlines, shadows, strong contrast.
- **Safety yellow:** `#F5B900` — hard hat, hazard cues, caution markings.
- **Warm floor:** `#F3F0E8` — factory floor and neutral panels.
- Supporting colours: spill blue `#6BA6B8`; success green `#299B63` (reserve green for positive feedback).

The red/yellow/slate palette follows the logo and slides. The light warm floor and blue spill are functional supporting colours so hazards remain identifiable.

## Character and world assets
- `assets/characters/player.png` — worker with yellow hard hat, red high-visibility vest, reflective strips and slate workwear.
- `assets/hazards/hazard_unsafe_storage.png` — unstable, leaning boxes.
- `assets/hazards/hazard_missing_guard.png` — exposed machine mechanism / missing guard.
- `assets/hazards/hazard_spill.png` — liquid on walkway with warning sign.
- `assets/hazards/hazard_damaged_cable.png` — split cable with exposed spark.
- `assets/hazards/hazard_blocked_exit.png` — exit obstructed by stacked crates.
- `assets/tiles/tile_floor.png`, `tile_walkway.png`, `tile_wall.png`, `tile_caution.png` — repeatable 64×64 tiles.
- `assets/ui/` — 64×64 icons: safety, score, warning, inspect, success, retry, close, XP.

## UI design tokens for Adenike
| Role | Recommendation |
|---|---|
| Display / section headings | **Barlow Condensed SemiBold** (or Oswald) |
| Body / buttons / labels | **Barlow Condensed Medium**; fallback `Arial Narrow`, then `sans-serif` |
| HUD background | `#29363D` or `#40515A` |
| Main text on dark | `#FFFFFF` |
| Primary button | `#E50046` with white text |
| Secondary button | `#40515A` with white text |
| Warning / hazard marker | `#F5B900` with deep-slate text/outline |
| Neutral panel | `#F3F0E8` with slate text |
| Positive feedback | `#299B63` with white text |
| Border / divider | `#D7DDE0` |

### Screen guidance
- **HUD:** compact slate top bar; mission name on the left; score and XP as clearly separated counters; use `icon_score.png` and `icon_xp.png`. Keep red for the active objective or a primary call to action, not every element.
- **Inspect prompt:** small slate pill with `icon_inspect.png` and the instruction `Press E to inspect`.
- **Decision dialog:** warm off-white panel, slate heading/body, three large answer rows. Use red for the selected/primary response; yellow only for hazard context. Keep answer wording readable and do not rely on colour alone.
- **Feedback:** show outcome first, then the learning point. Use `icon_success.png` for safe response and `icon_warning.png` for unsafe/attention states. Avoid implying that an unsafe decision is a game-over.
- **Results / debrief:** slate metric cards for hazards identified, appropriate first responses, score and XP; red accent for missed hazards or the key takeaway; include a prominent retry action with `icon_retry.png`. Reward safe decisions and improvement, never speed alone (pitch page 6).
- **Dialogs:** close icon at upper right (`icon_close.png`); minimum 44px interactive hit target even if icon artwork is 64px.

## Sizing and Phaser notes
- Player and hazard PNGs are 128×128, transparent, and designed to be scaled to a 48–64px game-world footprint.
- Tiles are 64×64. Use nearest-neighbour scaling for a crisp, game-like result; avoid non-integer scaling where possible.
- UI icons are 64×64 transparent PNGs; render at 20–28px in the HUD and 28–36px in dialogs.
- Keep the player sprite origin centred near the feet for tile collision alignment. Add collision bodies in Phaser separately; the PNG artwork itself has transparent padding.
- Hazard artwork is a visual marker, not a substitute for the scenario's inspect interaction or written hazard description.

## Repository fit
The repository README describes a Phaser + Next.js + TypeScript game: Phaser owns the tilemap/player/hazards and React owns the HUD/dialog/mission log. The PNGs are therefore split into `characters`, `hazards`, `tiles`, and `ui` so the game scene and React UI can consume them independently. No application source files have been modified by this asset handoff.

## Font note
Use Barlow Condensed if the team can bundle it (Google Fonts / local font file); it closely matches the narrow, readable typography in the pitch slides. If the project should avoid external font loading, use `Arial Narrow` with a sans-serif fallback.
