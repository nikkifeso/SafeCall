// Scenario content lives in data, not in scene code.
// The game engine and the coach read from here.
//
// Texts: Shivani's final report (11 Dec 2026), sections 2 (research) and 3 (A/B/C options).
// Options are listed in A, B, C order; the dialog derives the letter from the position.

export interface Choice {
    id: string;
    label: string;     // "Player choice"
    safe: boolean;
    feedback: string;  // "Immediate feedback"
    outcome: string;   // "Outcome"
}

export interface Hazard {
    id: string;
    title: string;
    description: string;   // "Situation"
    col: number;           // tile column
    row: number;           // tile row
    learningPoint: string; // condensed from "Recommended safe response"
    source: string;        // official guidance the content is based on
    choices: Choice[];
}

// Order = results-screen order in the wireframe: storage, machine guard, spill, cable, blocked exit.
export const HAZARDS: Hazard[] = [
    {
        id: 'storage',
        title: 'Unsafe storage',
        description: 'You notice materials stacked unsafely beside a factory walkway.',
        col: 20,
        row: 8,
        learningPoint: 'Use designated storage areas, respect load limits, keep traffic routes clear, and report unstable or damaged storage.',
        source: 'DGUV Rule 109-605; DGUV Information 208-061',
        choices: [
            { id: 'ignore', label: 'Ignore the unstable materials.', safe: false,
              feedback: 'The unsafe storage has not been reported.',
              outcome: 'The storage hazard remains unresolved.' },
            { id: 'report', label: 'Keep clear and report the unsafe storage to the responsible person.', safe: true,
              feedback: 'Good decision. You recognised and reported the hazard.',
              outcome: 'The responsible person can arrange for the materials to be stored safely.' },
            { id: 'keep-working', label: 'Continue working close to the unstable materials.', safe: false,
              feedback: 'You continued working near a known storage problem.',
              outcome: 'The risk remains unresolved.' },
        ],
    },
    {
        id: 'guard',
        title: 'Missing machine guard',
        description: "You notice that a machine's protective guard is missing or damaged.",
        col: 18,
        row: 3,
        learningPoint: 'Do not operate a machine with a missing or damaged guard. Keep clear, report it, and let authorised personnel repair it. Never bypass guards.',
        source: 'DGUV Information 209-092, Measures against the defeating of safeguards',
        choices: [
            { id: 'keep-using', label: 'Continue using the machine.', safe: false,
              feedback: 'The machine protection problem has been ignored.',
              outcome: 'The machine hazard remains unresolved.' },
            { id: 'report', label: 'Stay clear and report the damaged guard to the supervisor.', safe: true,
              feedback: 'Correct. You recognised the machine safety problem.',
              outcome: 'The machine can be checked by authorised personnel before it is used again.' },
            { id: 'work-around', label: 'Try to work around the missing protection.', safe: false,
              feedback: 'You continued despite the safety problem.',
              outcome: 'The machine remains unsafe to operate.' },
        ],
    },
    {
        id: 'spill',
        title: 'Spill on the walkway',
        description: 'You notice liquid spilled across the factory walkway. You do not know what the substance is.',
        col: 12,
        row: 9,
        learningPoint: 'Warn others and keep them away, report the spill, and leave clean-up to an appropriate person using the correct procedure for the substance.',
        source: 'EU-OSHA OSHwiki, Slips, trips and falls; EU-OSHA advice on marking spills and wet areas',
        // Spill: A is safe, B and C are unsafe (consequence-chain spec). B and C arm the near-miss.
        choices: [
            { id: 'warn-report', label: 'Warn others, keep people away and report the spill so the correct clean-up procedure can be followed.', safe: true,
              feedback: 'Good decision. You protected others and reported the hazard.',
              outcome: 'The area can be secured and the spill handled by an appropriate person.' },
            { id: 'ignore', label: 'Ignore the spill and continue walking.', safe: false,
              feedback: 'You left the slippery area unreported.',
              outcome: 'The spill remains unsafe.' },
            { id: 'clean-unknown', label: 'Attempt to clean the unknown substance without checking the workplace procedure.', safe: false,
              feedback: 'You tried to handle an unidentified substance without checking the correct procedure.',
              outcome: 'The spill remains unresolved.' },
        ],
    },
    {
        id: 'cable',
        title: 'Cable across the walking route',
        description: 'You see a cable lying across a walking route.',
        col: 6,
        row: 5,
        learningPoint: 'Keep cables out of walkways, use proper routing or cable covers, and report damaged cables instead of handling them.',
        source: 'EU-OSHA OSHwiki, Slips, trips and falls',
        choices: [
            { id: 'ignore', label: 'Ignore the cable and continue.', safe: false,
              feedback: 'You left an obstacle on the walking route.',
              outcome: 'The trip hazard remains unresolved.' },
            { id: 'report', label: 'Report the cable and ensure the route is made safe by the responsible person.', safe: true,
              feedback: 'Good job. You recognised the trip hazard.',
              outcome: 'The cable can be routed or secured appropriately.' },
            { id: 'step-over', label: 'Step over the cable and leave it where it is.', safe: false,
              feedback: 'You avoided the obstacle but did not address it.',
              outcome: 'Other workers may still encounter the cable.' },
        ],
    },
    {
        id: 'blocked-exit',
        title: 'Blocked emergency exit',
        description: 'You notice materials blocking an emergency exit.',
        col: 8,
        row: 1,
        learningPoint: 'Emergency routes and exits must stay unobstructed. Report an obstruction promptly so the responsible person can restore access.',
        source: 'EU-OSHA, Directive 89/654/EEC (workplace requirements)',
        choices: [
            { id: 'ignore', label: 'Ignore the blocked exit.', safe: false,
              feedback: 'You left an important safety issue unresolved.',
              outcome: 'The emergency route remains obstructed.' },
            { id: 'report', label: 'Report the blocked exit immediately so access can be restored.', safe: true,
              feedback: 'Correct. Emergency routes must remain accessible.',
              outcome: 'The responsible person can arrange removal of the obstruction.' },
            { id: 'other-route', label: 'Use another route and leave the obstruction in place.', safe: false,
              feedback: 'You found another route but did not report the blocked exit.',
              outcome: 'The emergency access problem remains.' },
        ],
    },
];
