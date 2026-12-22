// UI themes. Colours for the React UI live in globals.css under [data-theme="…"];
// this module holds the list, the saved choice and the few colours Phaser needs for the map.

export type ThemeId = 'night' | 'daylight' | 'hivis' | 'synthwave';

export interface Theme
{
    id: ThemeId;
    name: string;
    swatch: [string, string];   // background, accent: drawn in the theme switcher
    game: {
        floorTint: number;      // multiplied into the art pack tiles (white = unchanged)
        accent: number;         // walkway edge lines, "!" markers, inspect prompt
        pill: number;           // inspect prompt and START label background
        pillText: string;
        onAccent: string;       // text on the accent colour
    };
}

export const THEMES: Theme[] = [
    { id: 'night', name: 'Night shift arcade', swatch: ['#0E1326', '#FFC940'],
      game: { floorTint: 0x4a5694, accent: 0xffc940, pill: 0x0e1326, pillText: '#E8ECFF', onAccent: '#0E1326' } },
    { id: 'daylight', name: 'Daylight', swatch: ['#EEF2F8', '#FFC233'],
      game: { floorTint: 0xffffff, accent: 0xffc233, pill: 0xffffff, pillText: '#172036', onAccent: '#172036' } },
    { id: 'hivis', name: 'Hi-vis industrial', swatch: ['#16171B', '#FF7A1A'],
      game: { floorTint: 0x5e6068, accent: 0xff7a1a, pill: 0x16171b, pillText: '#F4F4F1', onAccent: '#16171B' } },
    { id: 'synthwave', name: 'Synthwave', swatch: ['#160B2E', '#FF4FA3'],
      game: { floorTint: 0x5e3d9e, accent: 0xff4fa3, pill: 0x160b2e, pillText: '#F5EEFF', onAccent: '#160B2E' } },
];

const KEY = 'safecall:theme';
const DEFAULT: ThemeId = 'night';

export const getTheme = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];

export function loadThemeId (): ThemeId
{
    try {
        const saved = localStorage.getItem(KEY);
        if (saved && THEMES.some((t) => t.id === saved)) return saved as ThemeId;
    } catch {
        // Storage blocked: use the default
    }
    return DEFAULT;
}

export function saveThemeId (id: ThemeId): void
{
    try { localStorage.setItem(KEY, id); } catch { /* not saved: the theme still applies until reload */ }
}

// The theme in use, read by the Phaser scene when it is created
let current: Theme = getTheme(DEFAULT);
export const currentTheme = (): Theme => current;

export function applyTheme (id: ThemeId): Theme
{
    current = getTheme(id);
    document.documentElement.dataset.theme = current.id;
    return current;
}
