import * as Phaser from 'phaser';
import { EventBus } from '../EventBus';
import { HAZARDS } from '../data/hazards';
import { CHAIN_HAZARD, CHAIN_RADIUS_TILES, canInspect, type MissionState } from '../rules';
import type { Point } from '../progress';
import { GAME_FONT } from '../fonts';
import { HAZARD_FILES } from '../art';
import { currentTheme, getTheme, type Theme } from '../../theme';

// 64px tiles = the art pack's native size, so the canvas renders sharp instead of being upscaled.
// The pixel values below were tuned at 32px tiles; PX scales them.
const TILE = 64;
const PX = TILE / 32;
const FLOOR = 0, WALL = 1, MACHINE = 2, EXIT = 3, WALKWAY = 4, START = 5;

// '#' wall, 'M' machine, '.' floor, 'w' marked walkway, 'S' start, 'E' mission exit
const MAP = [
    '########################',
    '#......................#',
    '#.MMMM..........MMMM...#',
    '#.MMMM..........MMMM...#',
    '#......................#',
    '#.wwwwwwwwwwwwwwwwwwww.#',
    '#........w.MM........w.#',
    '#........w.MM........w.#',
    '#........w...........w.#',
    '#........wwwwwwwwwwwww.#',
    '#.MMMMMM.w.............#',
    '#........w.............#',
    '#.Swwwwwwwwwwwwwwwwwww.#',
    '#....................wE#',
    '########################',
];

// Only a thin strip of the outer wall is shown; the rest is cropped by the camera
const WALL_VISIBLE = 8 * PX;
const CROP = TILE - WALL_VISIBLE;
export const VIEW_WIDTH = MAP[0].length * TILE - 2 * CROP;
export const VIEW_HEIGHT = MAP.length * TILE - 2 * CROP;

const CODE: Record<string, number> = { '.': FLOOR, '#': WALL, M: MACHINE, E: EXIT, w: WALKWAY, S: START };

export class Factory extends Phaser.Scene
{
    private player!: Phaser.Physics.Arcade.Sprite;
    private keys!: Record<string, Phaser.Input.Keyboard.Key>;
    private prompt!: Phaser.GameObjects.Container;
    private map!: Phaser.Tilemaps.Tilemap;
    private layer!: Phaser.Tilemaps.TilemapLayer;
    private edgeLines!: Phaser.GameObjects.Graphics;   // walkway edges, redrawn in the theme accent
    private startLabel!: Phaser.GameObjects.Text;
    private theme: Theme = currentTheme();
    private locked = true;                // frozen until the intro is dismissed
    private closed = new Set<string>();   // no further inspection possible
    private markers = new Map<string, Phaser.GameObjects.Image>();
    private nearHazard: string | null = null;
    private onExit = false;               // exit fires on entering the tile, not while standing on it
    private chainArmed = false;           // spill left unsafe: coming back near it triggers the near-miss
    private nearSpill = false;            // player was within the chain radius last frame

    constructor () { super('Factory'); }

    // Art pack PNGs (public/assets, copied from safecall_art_pack/assets).
    // Keys match the code-drawn fallbacks in makeTextures(), which are skipped once these load.
    preload ()
    {
        this.load.image('icon-inspect', '/ui/icon_inspect.png'); // before setPath, which prefixes later files
        this.load.setPath('/assets');
        this.load.image('player', 'characters/player.png');

        for (const [id, file] of Object.entries(HAZARD_FILES)) {
            this.load.image(`hazard-${id}`, `hazards/hazard_${file}.png`);
        }

        for (const t of ['floor', 'walkway', 'wall', 'caution']) {
            this.load.image(`tile-${t}`, `tiles/tile_${t}.png`);
        }
    }

    create ()
    {
        // Fields survive scene.restart(), so reset them for a fresh mission
        this.locked = true;
        this.closed.clear();
        this.markers.clear();
        this.nearHazard = null;
        this.onExit = false;
        this.chainArmed = false;
        this.nearSpill = false;
        this.theme = currentTheme();

        this.makeTextures();


        // Tilemap from a plain array: no Tiled file needed for the spike
        const data = MAP.map((row) => row.split('').map((ch) => CODE[ch]));
        const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
        const tileset = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0)!;
        const layer = map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer; // not the GPU layer: it has setTint
        layer.setCollision([WALL, MACHINE]);
        this.map = map;
        this.layer = layer;
        this.cameras.main.setScroll(CROP, CROP);
        this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

        // Edge lines wherever the walkway meets ordinary floor (drawn in applyTheme)
        this.edgeLines = this.add.graphics().setDepth(1);

        // Label the mission exit so it is not confused with the emergency-exit hazard
        map.forEachTile((t) => {
            if (t.index !== EXIT) return;
            // Right-aligned to the tile so the label stays inside the view next to the right wall
            this.add.text(t.getRight(), t.pixelY - 2 * PX, 'MISSION EXIT', {
                fontFamily: GAME_FONT, fontSize: `${13 * PX}px`, fontStyle: '600', color: '#ffffff',
                backgroundColor: '#2e9e5bcc', padding: { x: 4 * PX, y: 2 * PX },
            }).setOrigin(1, 1).setDepth(5);
        });

        // Start label above the tile: on the tile itself the stripes and the spawned player hide it.
        // Left-aligned so it stays inside the view next to the left wall.
        map.forEachTile((t) => {
            if (t.index !== START) return;
            this.startLabel = this.add.text(t.pixelX, t.pixelY - 2 * PX, 'START', {
                fontFamily: GAME_FONT, fontSize: `${13 * PX}px`, fontStyle: '600',
                padding: { x: 4 * PX, y: 2 * PX },
            }).setOrigin(0, 1).setDepth(5);
        });

        // Hazards: sprite + bobbing "!" marker for each entry in the data file
        HAZARDS.forEach((h) => {
            const x = (h.col + 0.5) * TILE;
            const y = (h.row + 0.5) * TILE;
            this.add.image(x, y, `hazard-${h.id}`).setDisplaySize(36 * PX, 36 * PX);
            // Hazards against the top wall get their marker below, so the crop does not hide it
            const dir = h.row <= 1 ? 1 : -1;
            const marker = this.add.image(x, y + dir * 26 * PX, 'marker');
            this.tweens.add({ targets: marker, y: y + dir * 32 * PX, duration: 500, yoyo: true, repeat: -1 });
            marker.setData('state', 'open'); // open (theme accent), retry (orange) or closed (check)
            this.markers.set(h.id, marker);
        });

        // Player spawns on the start tile
        const start = map.findByIndex(START)!;
        this.player = this.physics.add.sprite(start.getCenterX(), start.getCenterY(), 'player');
        this.player.setDisplaySize(28 * PX, 28 * PX);
        // Body in texture pixels (128x128, scaled with the sprite): a small box at the feet
        // (~15x11 px at 32px tiles), so the player fits the 1-tile-wide walkways
        this.player.body!.setSize(70, 50).setOffset(29, 74);
        this.player.setCollideWorldBounds(true);
        this.physics.add.collider(this.player, layer);

        // No key capture: capturing would block typing W, A, S, D in the landing page's name field
        this.keys = this.input.keyboard!.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT', false) as Record<string, Phaser.Input.Keyboard.Key>;

        this.prompt = this.makeInspectPrompt();
        this.applyTheme(this.theme);

        this.input.keyboard!.on('keydown-E', this.tryInspect, this);

        // React -> Phaser
        EventBus.on('hazard:decided', this.onDecided, this);
        EventBus.on('mission:start', this.unlock, this);   // intro dismissed
        EventBus.on('mission:resume', this.unlock, this);  // "keep looking" at the exit
        EventBus.on('mission:restart', this.restart, this);
        EventBus.on('chain:state', this.onChainState, this);
        EventBus.on('chain:play', this.playNearMiss, this);
        EventBus.on('mission:restore', this.restore, this);            // continue a saved mission
        EventBus.on('player:get-position', this.reportPosition, this); // React saves progress
        EventBus.on('theme:changed', this.onThemeChanged, this);
        this.events.once('shutdown', () => {
            EventBus.off('theme:changed', this.onThemeChanged, this);
            EventBus.off('chain:state', this.onChainState, this);
            EventBus.off('chain:play', this.playNearMiss, this);
            EventBus.off('mission:restore', this.restore, this);
            EventBus.off('player:get-position', this.reportPosition, this);
            EventBus.off('hazard:decided', this.onDecided, this);
            EventBus.off('mission:start', this.unlock, this);
            EventBus.off('mission:resume', this.unlock, this);
            EventBus.off('mission:restart', this.restart, this);
            this.input.keyboard?.off('keydown-E', this.tryInspect, this);
        });

        EventBus.emit('current-scene-ready', this);
        EventBus.emit('mission:ready');
    }

    update ()
    {
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        if (this.locked) { body.setVelocity(0, 0); return; }

        const speed = 140 * PX;
        const k = this.keys;
        const vx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
        const vy = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
        body.setVelocity(vx * speed, vy * speed);
        body.velocity.normalize().scale(vx || vy ? speed : 0);

        // Nearest hazard within reach that can still be inspected
        this.nearHazard = null;
        for (const h of HAZARDS) {
            if (this.closed.has(h.id)) continue;
            const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, (h.col + 0.5) * TILE, (h.row + 0.5) * TILE);
            if (d < 44 * PX) { this.nearHazard = h.id; break; }
        }
        this.prompt.setVisible(this.nearHazard !== null);
        this.prompt.setPosition(this.player.x, this.player.y - 22 * PX);

        // Mission exit: fire once when the player steps onto the tile
        const onExitNow = this.map.getTileAtWorldXY(this.player.x, this.player.y)?.index === EXIT;
        if (onExitNow && !this.onExit) {
            this.locked = true;
            this.prompt.setVisible(false);
            body.setVelocity(0, 0);
            EventBus.emit('mission:exit-reached');
        }
        this.onExit = onExitNow;

        // Consequence chain: first time the player comes back within reach of an unsafe spill
        if (this.chainArmed) {
            const spill = HAZARDS.find((h) => h.id === CHAIN_HAZARD)!;
            const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, (spill.col + 0.5) * TILE, (spill.row + 0.5) * TILE);
            const inside = d <= CHAIN_RADIUS_TILES * TILE;
            if (inside && !this.nearSpill) EventBus.emit('chain:proximity');
            this.nearSpill = inside;
        }
    }

    // Event-based, so a quick tap is never missed between frames
    private tryInspect ()
    {
        if (this.locked || !this.nearHazard || this.closed.has(this.nearHazard)) return;
        this.locked = true;
        this.prompt.setVisible(false);
        EventBus.emit('hazard:inspect', this.nearHazard); // Phaser -> React
    }

    private unlock () { this.locked = false; }

    // React tells the scene whether the near-miss is pending
    private onChainState (armed: boolean)
    {
        // Armed while the player stands at the spill: they must walk away and come back
        if (armed && !this.chainArmed) this.nearSpill = true;
        this.chainArmed = armed;
    }

    // Near-miss scene: a worker walks along the walkway, slips at the spill, recovers (not hurt)
    private playNearMiss ()
    {
        this.locked = true;
        this.chainArmed = false;
        this.prompt.setVisible(false);
        (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);

        const spill = HAZARDS.find((h) => h.id === CHAIN_HAZARD)!;
        const sx = (spill.col + 0.5) * TILE;
        const sy = (spill.row + 0.5) * TILE;
        // No second character in the art pack: reuse the player art, tinted
        const worker = this.add.image(sx + 4 * TILE, sy, 'player').setDisplaySize(28 * PX, 28 * PX).setTint(0xffc9a0).setDepth(6);

        this.tweens.chain({
            targets: worker,
            tweens: [
                { x: sx + 6 * PX, duration: 1400, ease: 'Linear' },                  // walks up to the spill
                { angle: -70, x: sx - 4 * PX, duration: 180, ease: 'Quad.easeOut',  // slips
                  onStart: () => {
                      this.cameras.main.shake(220, 0.006);
                      const shout = this.add.text(sx, sy - 30 * PX, 'Whoa!', {
                          fontFamily: GAME_FONT, fontSize: `${16 * PX}px`, fontStyle: '600', color: '#E50046',
                          backgroundColor: '#ffffffdd', padding: { x: 5, y: 2 },
                      }).setOrigin(0.5, 1).setDepth(11);
                      this.tweens.add({ targets: shout, alpha: 0, delay: 1200, duration: 400, onComplete: () => shout.destroy() });
                  } },
                { angle: 0, duration: 450, ease: 'Back.easeOut', delay: 250 },  // regains balance
                { alpha: 0, duration: 600, delay: 900,                         // steps away
                  onStart: () => EventBus.emit('chain:scene-done'),
                  onComplete: () => worker.destroy() },
            ],
        });
    }

    private restart () { this.scene.restart(); }

    // Inspect prompt: a pill in the theme's colours with an accent "E" keycap and an accent border.
    // Origin is the pill's bottom centre.
    private makeInspectPrompt (): Phaser.GameObjects.Container
    {
        const g = this.theme.game;
        const h = 24 * PX, pad = 3 * PX, key = h - 2 * pad;
        const text = this.add.text(0, 0, 'Inspect', {
            fontFamily: GAME_FONT, fontSize: `${14 * PX}px`, fontStyle: '600', color: g.pillText,
        }).setOrigin(0, 0.5);
        const w = pad + key + 6 * PX + text.width + 12 * PX;
        const left = -w / 2, mid = -h / 2;

        const bg = this.add.graphics()
            .fillStyle(g.pill, 0.95).fillRoundedRect(left, -h, w, h, h / 2)
            .lineStyle(PX, g.accent, 1).strokeRoundedRect(left, -h, w, h, h / 2)
            .fillStyle(g.accent, 1).fillRoundedRect(left + pad, -h + pad, key, key, 5 * PX);
        const keyText = this.add.text(left + pad + key / 2, mid, 'E', {
            fontFamily: GAME_FONT, fontSize: `${13 * PX}px`, fontStyle: '700', color: g.onAccent,
        }).setOrigin(0.5, 0.5);
        text.setPosition(left + pad + key + 6 * PX, mid);

        return this.add.container(0, 0, [bg, keyText, text]).setDepth(10).setVisible(false);
    }

    private onThemeChanged (id: string) { this.applyTheme(getTheme(id)); }

    // Recolour the map for a UI theme: tile tint, walkway edges, open markers, labels and prompt
    private applyTheme (theme: Theme)
    {
        this.theme = theme;
        const g = theme.game;
        this.layer.setTint(g.floorTint);

        const map = this.map;
        // Start and mission exit keep their own colours, so they stand out on any theme
        map.forEachTile((t) => {
            if (t.index === START || t.index === EXIT) this.layer.setTint(0xffffff, t.x, t.y, 1, 1);
        });
        const isPath = (x: number, y: number) => [WALKWAY, START, EXIT].includes(map.getTileAt(x, y)?.index ?? -1);
        const lines = this.edgeLines.clear().lineStyle(2 * PX, g.accent, 1);
        map.forEachTile((t) => {
            if (t.index !== WALKWAY) return;
            const { pixelX: x, pixelY: y } = t;
            if (!isPath(t.x, t.y - 1)) lines.lineBetween(x, y + PX, x + TILE, y + PX);
            if (!isPath(t.x, t.y + 1)) lines.lineBetween(x, y + TILE - PX, x + TILE, y + TILE - PX);
            if (!isPath(t.x - 1, t.y)) lines.lineBetween(x + PX, y, x + PX, y + TILE);
            if (!isPath(t.x + 1, t.y)) lines.lineBetween(x + TILE - PX, y, x + TILE - PX, y + TILE);
        });

        for (const marker of this.markers.values()) {
            if (marker.getData('state') === 'open') marker.setTint(g.accent);
        }

        const hex = '#' + g.pill.toString(16).padStart(6, '0');
        this.startLabel?.setColor(g.pillText).setBackgroundColor(hex + 'dd');

        const visible = this.prompt.visible;
        this.prompt.destroy();
        this.prompt = this.makeInspectPrompt().setVisible(visible);
    }

    // canRetry: the choice was unsafe and the one retry is still available
    private onDecided (hazardId: string, safe: boolean, canRetry: boolean)
    {
        this.markHazard(hazardId, safe, canRetry);
        this.locked = false;
    }

    // Marker after a decision: orange "!" while a retry is open, otherwise a green or red check
    private markHazard (hazardId: string, safe: boolean, canRetry: boolean)
    {
        const marker = this.markers.get(hazardId);
        if (canRetry) {
            marker?.setTint(0xff8800).setData('state', 'retry'); // still open: orange "!"
        } else {
            this.closed.add(hazardId);
            if (marker) {
                marker.setData('state', 'closed');
                this.tweens.killTweensOf(marker);
                marker.setTexture('check').setTint(safe ? 0x33cc66 : 0xff4444);
            }
        }
    }

    // Continue a saved mission: markers, player position and the pending near-miss.
    // Called on a fresh scene, before the mission starts.
    private restore (mission: MissionState, player: Point | null)
    {
        for (const h of HAZARDS) {
            const saved = mission.hazards[h.id];
            if (saved.attempts > 0) this.markHazard(h.id, saved.state === 'resolved', canInspect(mission, h.id));
        }

        // Only restore a position on walkable ground inside the map (the map may have changed)
        const tile = player && this.map.getTileAtWorldXY(player.x, player.y);
        if (player && tile && ![WALL, MACHINE].includes(tile.index)) this.player.setPosition(player.x, player.y);

        this.chainArmed = mission.chain.armed && !mission.chain.fired;
        if (this.chainArmed) {
            // Resumed next to the spill: like after the choice, walk away and come back to trigger it
            const spill = HAZARDS.find((h) => h.id === CHAIN_HAZARD)!;
            const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, (spill.col + 0.5) * TILE, (spill.row + 0.5) * TILE);
            this.nearSpill = d <= CHAIN_RADIUS_TILES * TILE;
        }
    }

    // Synchronous reply: EventBus handlers run immediately, so React gets the position in the same call
    private reportPosition ()
    {
        EventBus.emit('player:position', { x: this.player.x, y: this.player.y } satisfies Point);
    }

    // Tileset strip composed from the art pack tiles, plus small textures the pack does not include.
    // Player and hazard PNGs come from preload(); the code-drawn versions below are only fallbacks
    // (canvas() skips any key that already exists).
    private makeTextures ()
    {
        const canvas = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
            if (this.textures.exists(key)) return; // loaded from the art pack, or drawn before a restart
            const t = this.textures.createCanvas(key, w * PX, h * PX)!;
            const ctx = t.getContext();
            ctx.scale(PX, PX); // draw code below in 32px-tile units
            draw(ctx);
            t.refresh();
        };

        // Slot order = tile indices: floor, wall, machine, exit, walkway, start (64px art at native size)
        const T = 32; // canvas() draws in 32px units and scales by PX
        canvas('tiles', T * 6, T, (c) => {
            const slot = (i: number, key: string) =>
                c.drawImage(this.textures.get(key).getSourceImage() as HTMLImageElement, T * i, 0, T, T);
            slot(0, 'tile-floor');
            slot(1, 'tile-wall');
            slot(2, 'tile-wall');                                                    // machine: wall + yellow stripe
            c.fillStyle = '#F5B900'; c.fillRect(T * 2 + 4, 4, T - 8, 6);
            c.fillStyle = '#299B63'; c.fillRect(T * 3, 0, T, T);            // exit
            slot(4, 'tile-walkway');
            slot(5, 'tile-caution');                                                 // start
        });
        canvas('player', 24, 24, (c) => {
            c.fillStyle = '#2f6fdb'; c.beginPath(); c.arc(12, 12, 10, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#f2c230'; c.beginPath(); c.arc(12, 9, 7, Math.PI, 0); c.fill();   // hard hat
        });
        canvas('hazard-spill', 36, 24, (c) => {
            c.fillStyle = 'rgba(40,120,220,0.75)'; c.beginPath(); c.ellipse(18, 12, 16, 9, 0, 0, Math.PI * 2); c.fill();
        });
        canvas('hazard-cable', 40, 24, (c) => {
            c.strokeStyle = '#222'; c.lineWidth = 4; c.beginPath();
            c.moveTo(2, 18); c.lineTo(12, 6); c.lineTo(22, 18); c.lineTo(32, 6); c.lineTo(38, 12); c.stroke();
            c.strokeStyle = '#ffd400'; c.lineWidth = 2; c.beginPath(); c.moveTo(12, 6); c.lineTo(16, 10); c.stroke();
        });
        canvas('hazard-storage', 28, 32, (c) => {   // leaning stack of boxes
            c.fillStyle = '#8a5a2b'; c.fillRect(2, 22, 24, 10);
            c.fillStyle = '#a8713a'; c.fillRect(3, 23, 22, 8);
            c.save(); c.translate(14, 22); c.rotate(0.18);
            c.fillStyle = '#a8713a'; c.fillRect(-10, -10, 20, 10);
            c.fillRect(-6, -20, 16, 10);
            c.strokeStyle = '#6b4420'; c.strokeRect(-10, -10, 20, 10); c.strokeRect(-6, -20, 16, 10);
            c.restore();
        });
        canvas('hazard-guard', 30, 30, (c) => {     // open guard, exposed gear
            c.fillStyle = '#c0392b'; c.beginPath(); c.arc(15, 16, 9, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#5a6578'; c.beginPath(); c.arc(15, 16, 4, 0, Math.PI * 2); c.fill();
            c.strokeStyle = '#c0392b'; c.lineWidth = 3;
            for (let i = 0; i < 8; i++) {
                const a = (i * Math.PI) / 4;
                c.beginPath(); c.moveTo(15 + Math.cos(a) * 8, 16 + Math.sin(a) * 8);
                c.lineTo(15 + Math.cos(a) * 12, 16 + Math.sin(a) * 12); c.stroke();
            }
            c.fillStyle = '#f2c230'; c.fillRect(22, 2, 7, 12);   // guard panel swung open
        });
        canvas('hazard-blocked-exit', 32, 32, (c) => { // exit sign + pallets in front of the door
            c.fillStyle = '#2e9e5b'; c.fillRect(6, 0, 20, 8);
            c.fillStyle = '#fff'; c.font = 'bold 7px Arial'; c.textAlign = 'center'; c.fillText('EXIT', 16, 7);
            c.fillStyle = '#b8894f';
            for (const y of [14, 20, 26]) c.fillRect(2, y, 28, 4);
            c.fillStyle = '#8a5a2b'; c.fillRect(2, 14, 3, 16); c.fillRect(14, 14, 3, 16); c.fillRect(27, 14, 3, 16);
        });
        canvas('marker', 20, 24, (c) => {
            // White, so the theme accent can be applied as a tint
            c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(10, 2); c.lineTo(19, 22); c.lineTo(1, 22); c.closePath(); c.fill();
            c.fillStyle = '#000'; c.font = 'bold 14px Arial'; c.textAlign = 'center'; c.fillText('!', 10, 20);
        });
        canvas('check', 24, 24, (c) => {
            c.fillStyle = '#fff'; c.beginPath(); c.arc(12, 12, 10, 0, Math.PI * 2); c.fill();
            c.strokeStyle = '#000'; c.lineWidth = 3; c.beginPath(); c.moveTo(7, 12); c.lineTo(11, 16); c.lineTo(18, 7); c.stroke();
        });
    }
}
