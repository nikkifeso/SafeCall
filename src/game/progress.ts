// Saved progress in localStorage: the mission in progress (to resume after a reload) and best results.
// No Phaser or React. Anything unreadable or out of date is ignored, never thrown.

import { HAZARDS } from './data/hazards';
import type { MissionState, MissionSummary } from './rules';

// Bump when the saved shape or the map changes in a way old saves cannot survive
const KEY = 'safecall:progress:v1';

export interface Point { x: number; y: number; }

export interface SavedMission {
    mission: MissionState;
    player: Point | null;   // world position; null = spawn at the start tile
    savedAt: string;        // ISO date
}

export interface BestResults {
    score: number;          // best final score of any completed mission
    xp: number;             // best XP of any completed mission
    runs: number;           // missions completed
}

interface SaveData {
    current: SavedMission | null;
    best: BestResults | null;
}

const EMPTY: SaveData = { current: null, best: null };

function read (): SaveData
{
    try {
        const raw = window.localStorage.getItem(KEY);
        if (!raw) return EMPTY;
        const data = JSON.parse(raw) as Partial<SaveData>;
        return {
            current: isValidMission(data.current) ? data.current : null,
            best: isValidBest(data.best) ? data.best : null,
        };
    } catch {
        return EMPTY; // storage blocked or corrupt JSON
    }
}

function write (data: SaveData): void
{
    try {
        window.localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
        // Storage full or blocked (e.g. some private modes): play on without saving
    }
}

// A save from an older version of the hazard data is dropped rather than half-restored
function isValidMission (s: unknown): s is SavedMission
{
    const m = (s as SavedMission | null)?.mission;
    if (!m || typeof m !== 'object' || !Array.isArray(m.decisions) || !m.chain || typeof m.nearMiss !== 'boolean') return false;
    const ids = HAZARDS.map((h) => h.id);
    if (Object.keys(m.hazards ?? {}).length !== ids.length) return false;
    return ids.every((id) => {
        const h = m.hazards[id];
        return h && typeof h.attempts === 'number' && ['untouched', 'unsafe', 'resolved'].includes(h.state);
    });
}

function isValidBest (b: unknown): b is BestResults
{
    const best = b as BestResults | null;
    return !!best && [best.score, best.xp, best.runs].every((n) => typeof n === 'number' && n >= 0);
}

export function loadProgress (): SaveData
{
    return read();
}

export function saveMission (mission: MissionState, player: Point | null): void
{
    write({ ...read(), current: { mission, player, savedAt: new Date().toISOString() } });
}

export function clearMission (): void
{
    write({ ...read(), current: null });
}

// Mission finished: update best results and drop the in-progress save.
// Returns the best results before and after, so the results screen can show "new best".
export function recordResult (summary: MissionSummary): { previous: BestResults | null; best: BestResults }
{
    const { best: previous } = read();
    const best: BestResults = {
        score: Math.max(previous?.score ?? 0, summary.score),
        xp: Math.max(previous?.xp ?? 0, summary.xp),
        runs: (previous?.runs ?? 0) + 1,
    };
    write({ current: null, best });
    return { previous, best };
}

// ---- Player name (personalises the landing page and results). Stored on its own key, so
// clearing or bumping the progress save never loses it.
const NAME_KEY = 'safecall:name';
export const NAME_MAX = 20;

export function loadName (): string
{
    try { return (window.localStorage.getItem(NAME_KEY) ?? '').slice(0, NAME_MAX); } catch { return ''; }
}

export function saveName (name: string): void
{
    try {
        const clean = name.trim().slice(0, NAME_MAX);
        if (clean) window.localStorage.setItem(NAME_KEY, clean); else window.localStorage.removeItem(NAME_KEY);
    } catch {
        // Storage blocked: the name still shows until reload
    }
}
