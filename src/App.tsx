import { useEffect, useRef, useState } from 'react';
import { PhaserGame } from './PhaserGame';
import { EventBus } from './game/EventBus';
import {
    getHazard, choose as applyChoice, createMission, summarise, canInspect, nearMissDue, recordNearMiss,
    optionLetter, MissionState,
} from './game/rules';
import { debrief, NEAR_MISS_MESSAGE } from './game/coach';
import { HAZARDS, type Hazard } from './game/data/hazards';
import {
    loadProgress, saveMission, clearMission, recordResult, type SavedMission, type BestResults, type Point,
} from './game/progress';

interface Outcome { index: number; safe: boolean; feedback: string; outcome: string; canRetry: boolean; }

// intro -> playing -> (near-miss-scene -> near-miss -> playing)? -> (confirm-exit -> playing)* -> results
type Phase = 'intro' | 'playing' | 'near-miss-scene' | 'near-miss' | 'confirm-exit' | 'results';

// Phases during which the mission in progress is saved
const inMission = (p: Phase) => p !== 'intro' && p !== 'results';

// Ask the scene where the player is. EventBus runs handlers synchronously, so the reply
// arrives before emit() returns.
function playerPosition (): Point | null
{
    let pos: Point | null = null;
    const onPosition = (p: Point) => { pos = p; };
    EventBus.on('player:position', onPosition);
    EventBus.emit('player:get-position');
    EventBus.off('player:position', onPosition);
    return pos;
}

const STATUS_LABEL = { resolved: 'Resolved', unsafe: 'Unsafe', missed: 'Missed' } as const;

// Close icon at the dialog's upper right (art pack: 44px hit target). Escape does the same.
function CloseButton({ onClick }: { onClick: () => void })
{
    return (
        <button className="close" onClick={onClick} aria-label="Close" title="Close (Esc)">
            <img src="/ui/icon_close.png" alt="" />
        </button>
    );
}

function App()
{
    const [phase, setPhase] = useState<Phase>('intro');
    const [sceneReady, setSceneReady] = useState(false);
    const [active, setActive] = useState<Hazard | null>(null);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [mission, setMission] = useState<MissionState>(createMission);
    const [selected, setSelected] = useState(-1); // option highlighted with the arrow keys; -1 = none

    // Saved progress (localStorage): a mission to continue, and best results
    const [saved, setSaved] = useState<SavedMission | null>(() => loadProgress().current);
    const [best, setBest] = useState<BestResults | null>(() => loadProgress().best);
    const [newBest, setNewBest] = useState({ score: false, xp: false });
    const resultRecorded = useRef(false);

    // Latest mission and phase for event handlers registered once
    const missionRef = useRef(mission);
    missionRef.current = mission;
    const phaseRef = useRef(phase);
    phaseRef.current = phase;

    // Consequence chain: record the near-miss and play the scene
    const startNearMiss = () => {
        setMission((m) => recordNearMiss(m));
        setPhase('near-miss-scene');
        EventBus.emit('chain:state', false);
        EventBus.emit('chain:play');
    };
    const startNearMissRef = useRef(startNearMiss);
    startNearMissRef.current = startNearMiss;

    // Phaser -> React
    useEffect(() => {
        const onReady = () => setSceneReady(true);
        const onInspect = (hazardId: string) => { setOutcome(null); setActive(getHazard(hazardId)); };
        const onExit = () => setPhase('confirm-exit');
        const onProximity = () => {
            const c = missionRef.current.chain;
            if (c.armed && !c.fired) startNearMissRef.current();
        };
        const onSceneDone = () => setPhase('near-miss');
        EventBus.on('mission:ready', onReady);
        EventBus.on('hazard:inspect', onInspect);
        EventBus.on('mission:exit-reached', onExit);
        EventBus.on('chain:proximity', onProximity);
        EventBus.on('chain:scene-done', onSceneDone);
        return () => {
            EventBus.off('mission:ready', onReady);
            EventBus.off('hazard:inspect', onInspect);
            EventBus.off('mission:exit-reached', onExit);
            EventBus.off('chain:proximity', onProximity);
            EventBus.off('chain:scene-done', onSceneDone);
        };
    }, []);

    const startMission = () => {
        resultRecorded.current = false;
        setPhase('playing');
        EventBus.emit('mission:start');
    };

    // Briefing with a saved mission: continue it, or discard it and start fresh
    const continueMission = () => {
        if (!saved) return;
        setMission(saved.mission);
        setSaved(null);
        EventBus.emit('mission:restore', saved.mission, saved.player);
        startMission();
        if (nearMissDue(saved.mission)) startNearMiss(); // saved between the choice and Continue
    };

    const startOver = () => {
        clearMission();
        setSaved(null);
        startMission();
    };

    // Save the mission in progress whenever it changes...
    useEffect(() => {
        if (inMission(phase)) saveMission(mission, playerPosition());
    }, [mission, phase]);

    // ...and the player position every few seconds and when the tab is hidden or closed
    useEffect(() => {
        const save = () => {
            if (inMission(phaseRef.current)) saveMission(missionRef.current, playerPosition());
        };
        const onVisibility = () => { if (document.visibilityState === 'hidden') save(); };
        const timer = window.setInterval(save, 5000);
        window.addEventListener('pagehide', save);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('pagehide', save);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, []);

    // Mission finished: update best results (once per mission) and drop the in-progress save
    useEffect(() => {
        if (phase !== 'results' || resultRecorded.current) return;
        resultRecorded.current = true;
        const result = summarise(missionRef.current);
        const { previous, best: updated } = recordResult(result);
        setBest(updated);
        setNewBest({
            score: !!previous && result.score > previous.score,
            xp: !!previous && result.xp > previous.xp,
        });
    }, [phase]);

    const choose = (choiceId: string) => {
        if (!active || outcome) return;
        const result = applyChoice(mission, active.id, choiceId);   // deterministic rules decide
        setMission(result.mission);
        setOutcome({
            index: active.choices.findIndex((c) => c.id === choiceId),
            safe: result.safe, feedback: result.feedback, outcome: result.outcome, canRetry: result.canRetry,
        });
    };

    // React -> Phaser: close the dialog and resume play.
    // canRetry tells the scene to keep the hazard open for one more try.
    const done = () => {
        if (active && outcome) EventBus.emit('hazard:decided', active.id, outcome.safe, outcome.canRetry);
        setActive(null);
        setOutcome(null);
        EventBus.emit('chain:state', mission.chain.armed);
        if (nearMissDue(mission)) startNearMiss(); // "two more hazards" trigger
    };

    // Close the decision dialog without choosing: the hazard stays open to inspect again
    const stepAway = () => {
        setActive(null);
        setOutcome(null);
        EventBus.emit('mission:resume');
    };

    const resumeAfterNearMiss = () => {
        setPhase('playing');
        EventBus.emit('mission:resume');
    };

    const keepLooking = () => {
        setPhase('playing');
        EventBus.emit('mission:resume');
    };

    const playAgain = () => {
        setNewBest({ score: false, xp: false });
        setMission(createMission());
        setSceneReady(false);
        setPhase('intro');
        EventBus.emit('mission:restart');
    };

    const summary = summarise(mission);
    const savedSummary = saved ? summarise(saved.mission) : null;
    const coach = debrief(summary);
    const notFound = HAZARDS.filter((h) => mission.hazards[h.id].attempts === 0).length;
    const retryOpen = HAZARDS.filter((h) => mission.hazards[h.id].attempts > 0 && canInspect(mission, h.id)).length;

    // Nothing left to do at the exit: end straight away instead of asking
    useEffect(() => {
        if (phase === 'confirm-exit' && notFound === 0 && retryOpen === 0) setPhase('results');
    }, [phase, notFound, retryOpen]);

    const endMission = () => setPhase('results');
    const exitOptions = [
        { label: 'Keep looking', action: keepLooking },
        { label: 'End mission', action: endMission },
    ];

    // Options in the open panel, in A, B, C order (empty if the panel has a single button)
    const options: (() => void)[] =
        active && !outcome ? active.choices.map((c) => () => choose(c.id))
        : !active && phase === 'confirm-exit' ? exitOptions.map((o) => o.action)
        : [];

    // What the close button and Escape do in the open panel (null: panel has no close)
    const closeAction: (() => void) | null =
        active ? (outcome ? done : stepAway)
        : phase === 'near-miss' ? resumeAfterNearMiss
        : phase === 'confirm-exit' ? keepLooking
        : null;

    // A new panel starts with nothing highlighted, so a stray Enter cannot pick an answer
    useEffect(() => { setSelected(-1); }, [active, outcome, phase]);

    // Keyboard control for whichever panel is open.
    // Re-registered each render so the handler always sees the current state.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const key = e.key.toLowerCase();
            const n = options.length;

            // Arrow keys move the highlight (holding the key keeps moving)
            if (n > 0 && (key === 'arrowdown' || key === 'arrowup')) {
                e.preventDefault();
                setSelected((i) => key === 'arrowdown' ? (i + 1) % n : (i <= 0 ? n - 1 : i - 1));
                return;
            }
            if (e.repeat) return; // a held key must not trigger actions repeatedly

            if (key === 'escape' && closeAction) {
                e.preventDefault();
                closeAction();
                return;
            }

            // A/B/C or 1/2/3 pick directly
            const letter = 'abcdefgh'.indexOf(key);
            const index = letter >= 0 ? letter : '12345678'.indexOf(key);

            let handled = true;
            if (n > 0) {
                if (key === 'enter' && selected >= 0 && selected < n) options[selected]();
                else if (index >= 0 && index < n) options[index]();
                else handled = false;
            } else if (key !== 'enter') {
                handled = false;
            } else if (active && outcome) {
                done(); // Not E: Phaser would also see that E press and reopen the hazard
            } else if (phase === 'intro' && sceneReady) {
                if (saved) continueMission(); else startMission();
            } else if (phase === 'near-miss') {
                resumeAfterNearMiss();
            } else if (phase === 'results') {
                playAgain();
            } else {
                handled = false;
            }
            // Stop Enter from also "clicking" a focused button, which would act twice
            if (handled) e.preventDefault();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    return (
        <div id="app">
            <div className="stage">
                {/* HUD (wireframe screen 1): score left, XP middle, hazards found right */}
                <header className="hud">
                    <div className="hud-item hud-left">
                        <img src="/ui/icon_score.png" alt="" />
                        <span>Score</span><strong>{summary.score} / {summary.maxScore}</strong>
                    </div>
                    <div className="hud-item hud-middle">
                        <img src="/ui/icon_xp.png" alt="" />
                        <span>XP</span><strong>{summary.xp}</strong>
                    </div>
                    <div className="hud-item hud-right">
                        <img src="/ui/icon_warning.png" alt="" />
                        <span>Hazards</span><strong>{summary.hazardsFound} of {summary.hazardsTotal}</strong>
                    </div>
                </header>

                <PhaserGame />

                {phase === 'intro' && (
                    <div className="dialog" role="dialog" aria-label="Mission briefing">
                        <h2 className="with-icon"><img src="/ui/icon_safety.png" alt="" /> Mission 1: Factory floor</h2>
                        {savedSummary ? (
                            <p>
                                You have a mission in progress: {savedSummary.hazardsFound} of {savedSummary.hazardsTotal} hazards
                                found, score {savedSummary.score} / {savedSummary.maxScore}. Continue where you left off, or
                                start over.
                            </p>
                        ) : (
                            <p>
                                Your shift is starting. There are {HAZARDS.length} hazards hidden on this
                                factory floor. Find each one, inspect it and make the safe call.
                            </p>
                        )}
                        <ul>
                            <li>Move with WASD or the arrow keys.</li>
                            <li>Walk up to a hazard and press E to inspect it.</li>
                            <li>An unsafe choice can be retried once: come back to the hazard.</li>
                            <li>When you are done, walk to the green <strong>Mission exit</strong>.</li>
                        </ul>
                        {best && (
                            <p className="best">
                                <strong>Your best:</strong> score {best.score} / {summary.maxScore} · {best.xp} XP ·{' '}
                                {best.runs} {best.runs === 1 ? 'mission' : 'missions'} completed
                            </p>
                        )}
                        <div className="actions">
                            {saved && (
                                <button className="button" onClick={startOver} disabled={!sceneReady}>Start over</button>
                            )}
                            <button className="button primary" onClick={saved ? continueMission : startMission} disabled={!sceneReady}>
                                {!sceneReady ? 'Loading…' : saved ? 'Continue mission' : 'Start mission'}
                            </button>
                        </div>
                        <p className="keys">Press Enter to {saved ? 'continue' : 'start'}</p>
                    </div>
                )}

                {/* Decision dialog (wireframe screen 2): title, situation, A/B/C, feedback line, Continue */}
                {active && (
                    <div className="dialog decision has-close" role="dialog" aria-label={active.title}>
                        <CloseButton onClick={outcome ? done : stepAway} />
                        <h2 className="title-bar">{active.title}</h2>
                        <p className="situation">{active.description}</p>
                        <div className="choices">
                            {active.choices.map((c, i) => {
                                const chosen = outcome?.index === i;
                                const cls = ['button', 'option',
                                    !outcome && selected === i ? 'selected' : '',
                                    chosen ? (outcome!.safe ? 'chosen-safe' : 'chosen-unsafe') : ''].join(' ');
                                return (
                                    <button key={c.id} className={cls} disabled={!!outcome}
                                        onClick={() => choose(c.id)} onMouseEnter={() => !outcome && setSelected(i)}>
                                        <span className="letter">{optionLetter(i)}</span>{c.label}
                                    </button>
                                );
                            })}
                        </div>
                        {!outcome ? (
                            <p className="keys">Use ↑ ↓ and Enter, or press A, B or C</p>
                        ) : (
                            <>
                                <div className={`feedback ${outcome.safe ? 'safe' : 'unsafe'}`}>
                                    <img src={outcome.safe ? '/ui/icon_success.png' : '/ui/icon_warning.png'} alt="" />
                                    <div>
                                        <strong>{outcome.safe ? 'Safe choice' : 'Unsafe choice'}</strong>
                                        <p>{outcome.feedback} {outcome.outcome}</p>
                                    </div>
                                </div>
                                <p className="learn"><em>Learning point:</em> {active.learningPoint}</p>
                                {outcome.canRetry && (
                                    <p className="learn retry">
                                        <img src="/ui/icon_retry.png" alt="" />
                                        This hazard is still unsafe. You can come back and try once more.
                                    </p>
                                )}
                                <div className="actions">
                                    <button className="button primary" onClick={done}>Continue</button>
                                </div>
                                <p className="keys">Press Enter to continue</p>
                            </>
                        )}
                    </div>
                )}

                {/* Consequence chain: message after the near-miss scene */}
                {phase === 'near-miss' && (
                    <div className="dialog near-miss has-close" role="dialog" aria-label="Near-miss">
                        <CloseButton onClick={resumeAfterNearMiss} />
                        <h2 className="title-bar warning"><img src="/ui/icon_warning.png" alt="" /> Near-miss</h2>
                        <p>{NEAR_MISS_MESSAGE}</p>
                        {summary.chainLink && (
                            <p className="learn">
                                This happened because of your earlier choice at the spill:
                                <strong> Option {summary.chainLink.letter}</strong>, “{summary.chainLink.label}”
                            </p>
                        )}
                        <div className="actions">
                            <button className="button primary" onClick={resumeAfterNearMiss}>Continue</button>
                        </div>
                        <p className="keys">Press Enter to continue</p>
                    </div>
                )}

                {phase === 'confirm-exit' && (notFound > 0 || retryOpen > 0) && (
                    <div className="dialog has-close" role="dialog" aria-label="Leave the factory floor?">
                        <CloseButton onClick={keepLooking} />
                        <h2>Leave the factory floor?</h2>
                        {notFound > 0 && <p>You have not found {notFound} of the {HAZARDS.length} hazards yet.</p>}
                        {retryOpen > 0 && <p>{retryOpen} unsafe {retryOpen === 1 ? 'hazard is' : 'hazards are'} still open for a retry.</p>}
                        <div className="choices">
                            {exitOptions.map((o, i) => (
                                <button key={o.label} className={`button option${selected === i ? ' selected' : ''}`}
                                    onClick={o.action} onMouseEnter={() => setSelected(i)}>
                                    <span className="letter">{optionLetter(i)}</span>{o.label}
                                </button>
                            ))}
                        </div>
                        <p className="keys">Use ↑ ↓ and Enter, or press A or B</p>
                    </div>
                )}

                {/* Results screen (wireframe screen 3) */}
                {phase === 'results' && (
                    <div className="dialog results" role="dialog" aria-label="Mission results">
                        <h2 className="title-bar">Mission complete</h2>
                        <div className="results-grid">
                            <dl className="stats">
                                <dt>Final score</dt>
                                <dd>
                                    {summary.score} / {summary.maxScore}
                                    {newBest.score && <span className="badge">New best</span>}
                                </dd>
                                <dt>XP earned</dt>
                                <dd>
                                    {summary.xp}
                                    {newBest.xp && <span className="badge">New best</span>}
                                    {summary.bonuses.allFound > 0 && <small> +{summary.bonuses.allFound} all found</small>}
                                    {summary.bonuses.noUnsafeChoices > 0 && <small> +{summary.bonuses.noUnsafeChoices} no unsafe choices</small>}
                                    {summary.bonuses.nearMiss < 0 && <small> {summary.bonuses.nearMiss} near-miss</small>}
                                </dd>
                                <dt>Hazards found</dt><dd>{summary.hazardsFound} of {summary.hazardsTotal}</dd>
                                <dt>Choices</dt><dd>Safe {summary.safeChoices} · Unsafe {summary.unsafeChoices}</dd>
                                <dt>Near-miss triggered</dt><dd>{summary.nearMiss ? 'Yes' : 'No'}</dd>
                                {best && (
                                    <>
                                        <dt>Your best</dt>
                                        <dd>
                                            {best.score} / {summary.maxScore} · {best.xp} XP
                                            <small>{best.runs} {best.runs === 1 ? 'mission' : 'missions'} completed</small>
                                        </dd>
                                    </>
                                )}
                            </dl>
                            <ul className="hazard-list">
                                {summary.hazardStatus.map((h) => (
                                    <li key={h.id}>
                                        <span>{h.title}</span>
                                        <span className={`status ${h.status}`}>{STATUS_LABEL[h.status]}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                        {summary.chainLink && (
                            <p className="chain-link">
                                <strong>Chain:</strong> Spill, Option {summary.chainLink.letter} (“{summary.chainLink.label}”) → near-miss
                            </p>
                        )}
                        <div className="coach">
                            <h3 className="with-icon"><img src="/ui/icon_safety.png" alt="" /> Coach debrief</h3>
                            {coach.messages.map((m) => <p key={m}>{m}</p>)}
                            <p className="question"><strong>Reflect:</strong> {coach.question}</p>
                        </div>
                        <div className="actions center">
                            <button className="button primary" onClick={playAgain}>
                                <img src="/ui/icon_retry.png" alt="" /> Play again
                            </button>
                        </div>
                        <p className="keys center">Press Enter to play again</p>
                    </div>
                )}
            </div>
        </div>
    );
}

export default App;
