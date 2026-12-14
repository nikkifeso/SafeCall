// Deterministic rules engine: no Phaser, no React. Easy to unit-test.
// The coach never decides what is safe; this module does.
// Follows "Safe Call: Scoring and XP Design" (Yasila).

import { HAZARDS, Hazard } from './data/hazards';

// ---- Tunable values (section 2 and 3 of the design) ----
export const POINTS = {
    found: 10,          // hazard inspected with E
    safeFirstTry: 20,
    safeAfterRetry: 10,
    unsafe: 0,
} as const;

export const XP_BONUS = {
    allFound: 25,
    noUnsafeChoices: 15,
    nearMissPenalty: 10,
} as const;

export const MAX_ATTEMPTS = 2; // first try + one retry

// ---- Consequence chain (Wireframes doc, part 2) ----
export const CHAIN_HAZARD = 'spill';
export const CHAIN_AFTER_HAZARDS = 2; // near-miss after this many more hazards...
export const CHAIN_RADIUS_TILES = 2;  // ...or on first coming back within this many tiles of the spill

// ---- State ----
export type HazardState = 'untouched' | 'unsafe' | 'resolved';

export interface DecisionRecord {
    hazardId: string;
    choiceId: string;
    safe: boolean;
    attempt: number; // 1 = first try, 2 = retry
}

export interface ChainState {
    armed: boolean;              // spill left unsafe, near-miss pending
    fired: boolean;              // near-miss happened (once only, cannot be cancelled)
    choiceId: string | null;     // the first unsafe spill choice that armed it
    letter: string | null;       // its option letter, B or C
    hazardsSince: string[];      // other hazards inspected since arming
}

export interface MissionState {
    hazards: Record<string, { state: HazardState; attempts: number }>;
    decisions: DecisionRecord[];
    nearMiss: boolean;
    chain: ChainState;
}

export function createMission(): MissionState {
    const hazards: MissionState['hazards'] = {};
    for (const h of HAZARDS) hazards[h.id] = { state: 'untouched', attempts: 0 };
    return {
        hazards, decisions: [], nearMiss: false,
        chain: { armed: false, fired: false, choiceId: null, letter: null, hazardsSince: [] },
    };
}

export const optionLetter = (index: number) => String.fromCharCode(65 + index);

export function getHazard(id: string): Hazard {
    const hazard = HAZARDS.find((h) => h.id === id);
    if (!hazard) throw new Error(`Unknown hazard: ${id}`);
    return hazard;
}

// Untouched hazards can be inspected; unsafe ones once more (one retry).
export function canInspect(mission: MissionState, hazardId: string): boolean {
    const h = mission.hazards[hazardId];
    if (!h) return false;
    return h.state === 'untouched' || (h.state === 'unsafe' && h.attempts < MAX_ATTEMPTS);
}

export interface ChoiceResult {
    mission: MissionState;
    safe: boolean;
    feedback: string;
    outcome: string;
    state: HazardState;
    canRetry: boolean;
}

// Applies one choice. Returns a new mission state; the input is not modified.
export function choose(mission: MissionState, hazardId: string, choiceId: string): ChoiceResult {
    if (!canInspect(mission, hazardId)) throw new Error(`Hazard ${hazardId} cannot be inspected again`);
    const choices = getHazard(hazardId).choices;
    const index = choices.findIndex((c) => c.id === choiceId);
    if (index < 0) throw new Error(`Unknown choice: ${choiceId}`);
    const choice = choices[index];

    const prev = mission.hazards[hazardId];
    const attempt = prev.attempts + 1;
    const state: HazardState = choice.safe ? 'resolved' : 'unsafe';

    const next: MissionState = {
        ...mission,
        hazards: { ...mission.hazards, [hazardId]: { state, attempts: attempt } },
        decisions: [...mission.decisions, { hazardId, choiceId, safe: choice.safe, attempt }],
        chain: updateChain(mission.chain, hazardId, choiceId, optionLetter(index), choice.safe),
    };
    return { mission: next, safe: choice.safe, feedback: choice.feedback, outcome: choice.outcome, state, canRetry: canInspect(next, hazardId) };
}

function updateChain(chain: ChainState, hazardId: string, choiceId: string, letter: string, safe: boolean): ChainState {
    if (chain.fired) return chain; // once fired, nothing changes it
    if (hazardId === CHAIN_HAZARD) {
        if (!safe && !chain.armed) return { ...chain, armed: true, choiceId, letter, hazardsSince: [] };
        if (safe && chain.armed) return { ...chain, armed: false, choiceId: null, letter: null, hazardsSince: [] }; // retry cancels
        return chain; // unsafe again: keep the first choice
    }
    if (chain.armed && !chain.hazardsSince.includes(hazardId)) {
        return { ...chain, hazardsSince: [...chain.hazardsSince, hazardId] };
    }
    return chain;
}

// True when the "two more hazards" rule says the near-miss should happen now.
export function nearMissDue(mission: MissionState): boolean {
    const c = mission.chain;
    return c.armed && !c.fired && c.hazardsSince.length >= CHAIN_AFTER_HAZARDS;
}

// Call when the near-miss happens (either trigger). Fires once only.
export function recordNearMiss(mission: MissionState): MissionState {
    if (!mission.chain.armed || mission.chain.fired) return mission;
    return { ...mission, nearMiss: true, chain: { ...mission.chain, armed: false, fired: true } };
}

// Points for one hazard, derived from its final state (max 30).
function hazardPoints(h: { state: HazardState; attempts: number }): number {
    if (h.attempts === 0) return 0; // never inspected: missed
    if (h.state !== 'resolved') return POINTS.found + POINTS.unsafe;
    return POINTS.found + (h.attempts === 1 ? POINTS.safeFirstTry : POINTS.safeAfterRetry);
}

// Everything the HUD, results screen and coach need.
export function summarise(mission: MissionState) {
    const ids = HAZARDS.map((h) => h.id);
    const found = ids.filter((id) => mission.hazards[id].attempts > 0);
    const safeChoices = mission.decisions.filter((d) => d.safe).length;
    const unsafeChoices = mission.decisions.length - safeChoices;

    const score = Math.max(0, ids.reduce((sum, id) => sum + hazardPoints(mission.hazards[id]), 0));
    const maxScore = ids.length * (POINTS.found + POINTS.safeFirstTry);

    const bonuses = {
        allFound: found.length === ids.length ? XP_BONUS.allFound : 0,
        // Only counts once the player has made at least one choice
        noUnsafeChoices: mission.decisions.length > 0 && unsafeChoices === 0 ? XP_BONUS.noUnsafeChoices : 0,
        nearMiss: mission.nearMiss ? -XP_BONUS.nearMissPenalty : 0,
    };
    const xp = Math.max(0, score + bonuses.allFound + bonuses.noUnsafeChoices + bonuses.nearMiss);

    const chainChoice = mission.chain.choiceId
        ? getHazard(CHAIN_HAZARD).choices.find((c) => c.id === mission.chain.choiceId)
        : undefined;

    return {
        score,
        maxScore,
        xp,
        bonuses,
        hazardsTotal: ids.length,
        hazardsFound: found.length,
        safeChoices,
        unsafeChoices,
        missed: ids.filter((id) => mission.hazards[id].attempts === 0),
        unsafeAtEnd: ids.filter((id) => mission.hazards[id].state === 'unsafe'),
        nearMiss: mission.nearMiss,
        // Results screen: spill choice -> near-miss link
        chainLink: mission.nearMiss && chainChoice
            ? { hazardId: CHAIN_HAZARD, letter: mission.chain.letter!, label: chainChoice.label }
            : null,
        // Results screen: each hazard with its status, in map/data order
        hazardStatus: HAZARDS.map((h) => ({
            id: h.id,
            title: h.title,
            status: mission.hazards[h.id].attempts === 0 ? 'missed'
                : mission.hazards[h.id].state === 'resolved' ? 'resolved' : 'unsafe',
        })) as { id: string; title: string; status: 'resolved' | 'unsafe' | 'missed' }[],
        decisions: mission.decisions,
    };
}

export type MissionSummary = ReturnType<typeof summarise>;
