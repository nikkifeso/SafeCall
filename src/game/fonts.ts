// Barlow Condensed comes from next/font (src/pages/_app.tsx), which exposes its generated
// family name as the CSS variable --font-barlow. Phaser draws text onto a canvas, so the font
// has to be loaded before the scene creates any text, or the labels render in the fallback.

const FALLBACK = "'Arial Narrow', Arial, sans-serif";

// Live binding: updated by loadGameFonts() before the game starts
export let GAME_FONT = `'Barlow Condensed', ${FALLBACK}`;

export async function loadGameFonts (): Promise<void>
{
    const barlow = getComputedStyle(document.documentElement).getPropertyValue('--font-barlow').trim();
    if (barlow) GAME_FONT = `${barlow}, ${FALLBACK}`;
    try {
        await Promise.all(['500', '600'].map((w) => document.fonts.load(`${w} 16px ${GAME_FONT}`)));
    } catch {
        // Start with the fallback font rather than not at all
    }
}
