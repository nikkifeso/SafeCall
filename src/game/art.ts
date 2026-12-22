// Art pack file names for each hazard id (public/assets/hazards/hazard_<file>.png).
// Shared by the Phaser scene (map sprites) and the React UI (HUD, dialogs, results).
export const HAZARD_FILES: Record<string, string> = {
    storage: 'unsafe_storage',
    guard: 'missing_guard',
    spill: 'spill',
    cable: 'damaged_cable',
    'blocked-exit': 'blocked_exit',
};

export const hazardArt = (id: string) => `/assets/hazards/hazard_${HAZARD_FILES[id]}.png`;

export const PLAYER_ART = '/assets/characters/player.png';
