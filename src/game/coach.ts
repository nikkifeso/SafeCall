// Rule-based coach: turns the mission summary into a short debrief.
// No AI, no randomness: the same mission always gives the same debrief.
// Messages: Shivani's final report, section 4.2.

import type { MissionSummary } from './rules';

export const NEAR_MISS_MESSAGE =
    'Near-miss! The spill was left unresolved. Another worker nearly slipped in this area.';

const MESSAGES = {
    found:
        'Well done! You identified the workplace hazard. Recognising unsafe conditions is an important ' +
        'first step. Keep observing your surroundings and report hazards promptly.',
    missed:
        'You missed an important workplace hazard. Take time to observe the area around you. Even a small ' +
        'obstacle or spill can create a risk for you and your colleagues.',
    chainTriggered: (letter: string) =>
        `Your earlier choice to leave the spill unsafe (Option ${letter}) armed this near-miss. The spill ` +
        'remained a hazard and another worker nearly slipped. This shows why hazards should be reported ' +
        'and the area made safe.',
};

// PLACEHOLDER: Shivani's report has no reflection questions yet. Replace these with hers.
const QUESTIONS = {
    chain: 'What would you do differently next time you notice a spill, so that nobody else is put at risk?',
    missed: 'Which hazard did you miss, and what would help you notice it next time?',
    unsafe: 'Which hazard did you leave unsafe, and who would you report it to at your own workplace?',
    perfect: 'Which of these hazards could you find in your own workplace, and how would you report it?',
};

export interface Debrief {
    messages: string[];
    question: string;
}

export function debrief(s: MissionSummary): Debrief {
    const messages: string[] = [];
    if (s.chainLink) messages.push(MESSAGES.chainTriggered(s.chainLink.letter));
    if (s.missed.length > 0) messages.push(MESSAGES.missed);
    if (s.hazardsFound > 0 && s.missed.length === 0) messages.push(MESSAGES.found);

    // One reflection question, aimed at the most important thing that went wrong
    const question = s.chainLink ? QUESTIONS.chain
        : s.missed.length > 0 ? QUESTIONS.missed
        : s.unsafeAtEnd.length > 0 ? QUESTIONS.unsafe
        : QUESTIONS.perfect;

    return { messages, question };
}
