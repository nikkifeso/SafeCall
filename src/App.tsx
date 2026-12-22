import { useEffect, useRef, useState } from 'react';
import { PhaserGame } from './PhaserGame';
import { EventBus } from './game/EventBus';
import {
    getHazard, choose as applyChoice, createMission, summarise, canInspect, nearMissDue, recordNearMiss,
    optionLetter, MissionState, POINTS, XP_BONUS,
} from './game/rules';
import { debrief, NEAR_MISS_MESSAGE } from './game/coach';
import { HAZARDS, type Hazard } from './game/data/hazards';
import {
    loadProgress, saveMission, clearMission, recordResult, loadName, saveName, NAME_MAX,
    type SavedMission, type BestResults, type Point,
} from './game/progress';
import { hazardArt, PLAYER_ART } from './game/art';
import { THEMES, applyTheme, loadThemeId, saveThemeId, getTheme, type ThemeId } from './theme';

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

const STATUS_LABEL = { resolved: 'Safe', unsafe: 'Unsafe', missed: 'Missed' } as const;
const STATUS_PILL = { resolved: 'safe', unsafe: 'bad', missed: 'missed' } as const;

// Stars on the mission card and results screen: share of the maximum score
const STAR_THRESHOLDS = [0.3, 0.6, 0.9];
const starsFor = (score: number, max: number) => STAR_THRESHOLDS.filter((t) => score >= t * max).length;

// Hazards in the order the player first decided on them (HUD tracker, "Hazard n of 5")
const discoveryOrder = (m: MissionState) => [...new Set(m.decisions.map((d) => d.hazardId))];

// ---- Icons: inline SVG in the text colour or the theme accent ----
const STAR_PATH = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';

function Stars({ count, size = 22, big = false }: { count: number; size?: number; big?: boolean })
{
    return (
        <div className="stars" role="img" aria-label={`${count} of 3 stars`}>
            {[0, 1, 2].map((i) => {
                const s = big && i === 1 ? size * 1.3 : size;
                return <svg key={i} className={i < count ? 'on' : ''} width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"><path d={STAR_PATH} /></svg>;
            })}
        </div>
    );
}

const Icon = {
    close: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
    play: <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>,
    retry: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>,
    safe: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--safe)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Safe"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
    unsafe: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--bad)" strokeWidth="3" strokeLinecap="round" role="img" aria-label="Unsafe"><path d="M6 6l12 12M18 6L6 18" /></svg>,
    warning: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></svg>,
    helmet: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--on-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17h18" /><path d="M5 17a7 7 0 0 1 14 0" /><path d="M10 10V6.5a2 2 0 0 1 4 0V10" /></svg>,
    lock: <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>,
    star: <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={STAR_PATH} /></svg>,
};

// Close button at a dialog's upper right (44px hit target). Escape does the same.
function CloseButton({ onClick }: { onClick: () => void })
{
    return <button className="icon-btn" onClick={onClick} aria-label="Close" title="Close (Esc)">{Icon.close}</button>;
}

// Floating at the bottom right on full screens; inside the HUD during play, clear of the map
function ThemeSwitcher({ value, onChange, inline = false }: { value: ThemeId; onChange: (id: ThemeId) => void; inline?: boolean })
{
    return (
        <div className={`theme-switcher${inline ? ' inline' : ''}`} role="group" aria-label="Theme">
            <span>Theme{inline ? '' : ': '}{!inline && <b>{getTheme(value).name}</b>}</span>
            {THEMES.map((t) => (
                <button key={t.id} className="swatch" aria-pressed={t.id === value} aria-label={t.name} title={t.name}
                    style={{ background: `linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)` }}
                    onClick={(e) => { onChange(t.id); e.currentTarget.blur(); }} />
            ))}
        </div>
    );
}

function Keys()
{
    return (
        <div className="keys">
            <span><span className="kc">W</span><span className="kc">A</span><span className="kc">S</span><span className="kc">D</span>&nbsp;Move</span>
            <span><span className="kc">E</span>&nbsp;Inspect</span>
            <span><span className="kc">A</span><span className="kc">B</span><span className="kc">C</span>&nbsp;Choose</span>
            <span><span className="kc">Enter</span>&nbsp;Confirm</span>
        </div>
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

    // UI theme: applied before the first render so the Phaser scene starts with the right colours
    const [themeId, setThemeId] = useState<ThemeId>(() => applyTheme(loadThemeId()).id);
    const pickTheme = (id: ThemeId) => {
        applyTheme(id);
        saveThemeId(id);
        setThemeId(id);
        EventBus.emit('theme:changed', id);
    };

    // Saved progress (localStorage): a mission to continue, and best results
    const [saved, setSaved] = useState<SavedMission | null>(() => loadProgress().current);
    const [best, setBest] = useState<BestResults | null>(() => loadProgress().best);
    const [name, setName] = useState(loadName);
    const changeName = (value: string) => { setName(value); saveName(value); };
    const shownName = name.trim();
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

    // ---- Values for the screens below ----
    const order = discoveryOrder(mission);
    const maxXp = summary.maxScore + XP_BONUS.allFound + XP_BONUS.noUnsafeChoices;
    const scorePct = Math.round((summary.score / summary.maxScore) * 100);
    const slots = HAZARDS.map((_, i) => {
        const id = order[i];
        if (!id) return null;
        const h = mission.hazards[id];
        const look = h.state === 'resolved' ? 'resolved' : canInspect(mission, id) ? 'retry' : 'unsafe';
        return { id, look, title: getHazard(id).title };
    });

    // Decision dialog: which try this is, and what a safe answer is worth
    const triesBefore = active ? mission.hazards[active.id].attempts - (outcome ? 1 : 0) : 0;
    const safePoints = triesBefore === 0 ? POINTS.safeFirstTry : POINTS.safeAfterRetry;
    const hazardNumber = active ? (order.includes(active.id) ? order.indexOf(active.id) : order.length) + 1 : 0;

    const fullScreen = phase === 'intro' || phase === 'results';
    const resultStars = starsFor(summary.score, summary.maxScore);

    return (
        <div id="app">
            <div className="stage grid-bg">
                {/* HUD: score ring, hazards found, XP */}
                <header className="hud">
                    <div className="hud-card hud-score">
                        <div className="ring" style={{ background: `conic-gradient(var(--accent) 0 ${scorePct}%, var(--line) ${scorePct}% 100%)` }}>
                            <div>{Icon.star}</div>
                        </div>
                        <div>
                            <div className="eyebrow">Score</div>
                            <div className="big-num">{summary.score}<small> / {summary.maxScore}</small></div>
                        </div>
                    </div>
                    <div className="hud-card tracker">
                        <div className="eyebrow">Hazards found · {summary.hazardsFound} of {summary.hazardsTotal}</div>
                        <div className="slots">
                            {slots.map((s, i) => s ? (
                                <div key={s.id} className={`slot ${s.look}`} title={s.title}>
                                    <img src={hazardArt(s.id)} alt={s.title} />
                                </div>
                            ) : <div key={`empty-${i}`} className="slot" aria-label="Not found yet">?</div>)}
                        </div>
                    </div>
                    <div className="hud-right">
                        <div className="hud-card xp-card">
                            <div className="eyebrow"><span>XP</span><b>{summary.xp}</b></div>
                            <div className="bar xp"><div style={{ width: `${Math.min(100, (summary.xp / maxXp) * 100)}%` }} /></div>
                        </div>
                        {!fullScreen && <ThemeSwitcher value={themeId} onChange={pickTheme} inline />}
                    </div>
                </header>

                <PhaserGame />

                {/* Landing page (briefing): greeting, optional name and start on the left, missions on the right */}
                {phase === 'intro' && (
                    <div className="screen grid-bg" role="dialog" aria-label="Mission briefing">
                        <header className="brand">
                            <div className="brand-mark">{Icon.helmet}</div>
                            <span className="brand-name">SAFE<b>CALL</b></span>
                        </header>
                        <div className="home">
                        <section className="landing">
                            <span className="tag">NEW JOINER TRAINING</span>
                            {savedSummary ? (
                                <>
                                    <h1>Welcome back{shownName ? `, ${shownName}` : ''}. <span>Ready to continue?</span></h1>
                                    <p className="lead">
                                        Your mission is in progress: {savedSummary.hazardsFound} of {savedSummary.hazardsTotal} hazards
                                        found, score {savedSummary.score} / {savedSummary.maxScore}.
                                    </p>
                                </>
                            ) : (
                                <>
                                    <h1>{shownName ? <>Hi {shownName}, ready for your </> : 'Ready for your '}<span>first shift?</span></h1>
                                    <p className="lead">
                                        Find the {HAZARDS.length} hazards on the factory floor and make the safe call. Every choice has consequences.
                                    </p>
                                </>
                            )}
                            <label className="name-field">
                                <span>Your name <small>(optional)</small></span>
                                <input type="text" value={name} maxLength={NAME_MAX} placeholder="What should we call you?"
                                    autoComplete="given-name" spellCheck={false}
                                    onChange={(e) => changeName(e.target.value)} />
                            </label>
                            <div className="row">
                                <button className="btn primary" onClick={saved ? continueMission : startMission} disabled={!sceneReady}>
                                    {Icon.play}{!sceneReady ? 'Loading…' : saved ? 'Continue mission' : 'Start mission'}
                                </button>
                                {saved && <button className="btn" onClick={startOver} disabled={!sceneReady}>Start over</button>}
                            </div>
                            {best && (
                                <p className="note">Your best: {best.score} / {summary.maxScore} · {best.xp} XP · {best.runs} {best.runs === 1 ? 'mission' : 'missions'} completed</p>
                            )}
                        </section>

                        <section className="missions" aria-label="Missions">
                            <article className="mission active">
                                <div className="mission-art">
                                    <img src={hazardArt('spill')} alt="" style={{ left: 18, bottom: 16, width: 64, height: 64 }} />
                                    <img src={hazardArt('guard')} alt="" style={{ right: 16, top: 14, width: 56, height: 56 }} />
                                    <img src={PLAYER_ART} alt="" style={{ left: '50%', top: 40, marginLeft: -32, width: 64, height: 64 }} />
                                </div>
                                <div className="mission-head"><span className="eyebrow">Mission 1</span><span className="pill safe">Basic</span></div>
                                <h2>Factory floor</h2>
                                <p>{HAZARDS.length} hazards to find. One safe call each.</p>
                                <Stars count={best ? starsFor(best.score, summary.maxScore) : 0} />
                            </article>
                            <article className="mission locked">
                                <div className="mission-art">{Icon.lock}</div>
                                <div className="mission-head"><span className="eyebrow">Mission 2</span><span className="pill warm">Trickier</span></div>
                                <h2>PPE and machines</h2>
                                <p>Coming soon.</p>
                            </article>
                            <article className="mission locked">
                                <div className="mission-art">{Icon.lock}</div>
                                <div className="mission-head"><span className="eyebrow">Mission 3</span><span className="pill bad">Hardest</span></div>
                                <h2>Emergency response</h2>
                                <p>Coming soon.</p>
                            </article>
                        </section>
                        </div>
                        <Keys />
                    </div>
                )}

                {/* Decision dialog: hazard on the left, A/B/C on the right, then feedback */}
                {active && (
                    <div className="scrim">
                        <div className="dialog decision" role="dialog" aria-label={active.title}>
                            <aside>
                                <span className="tag">HAZARD {hazardNumber} OF {HAZARDS.length}</span>
                                <div className="hazard-art"><img src={hazardArt(active.id)} alt="" /></div>
                                <h2>{active.title}</h2>
                                <p>{active.description}</p>
                                <div className="chips">
                                    <span className="chip tip">+{safePoints} safe, {triesBefore === 0 ? 'first try' : 'after retry'}</span>
                                    <span className="chip">{triesBefore === 0 ? '1 retry' : 'Last try'}</span>
                                </div>
                            </aside>
                            <section>
                                <div className="dialog-head">
                                    <h2>What do you do?</h2>
                                    <CloseButton onClick={outcome ? done : stepAway} />
                                </div>
                                {active.choices.map((c, i) => {
                                    const chosen = outcome?.index === i;
                                    const cls = ['option',
                                        !outcome && selected === i ? 'selected' : '',
                                        chosen ? (outcome!.safe ? 'chosen-safe' : 'chosen-unsafe') : ''].join(' ');
                                    return (
                                        <button key={c.id} className={cls} disabled={!!outcome}
                                            onClick={() => choose(c.id)} onMouseEnter={() => !outcome && setSelected(i)}>
                                            <span className="kc">{optionLetter(i)}</span>
                                            <span>{c.label}</span>
                                            {chosen && (outcome!.safe ? Icon.safe : Icon.unsafe)}
                                        </button>
                                    );
                                })}
                                {!outcome ? (
                                    <div className="keys"><span><span className="kc">↑</span><span className="kc">↓</span>&nbsp;and&nbsp;<span className="kc">Enter</span></span><span>or press A, B or C</span></div>
                                ) : (
                                    <>
                                        <div className={`feedback ${outcome.safe ? 'safe' : 'unsafe'}`}>
                                            <div className="points">{outcome.safe ? `+${safePoints}` : '0'}</div>
                                            <p><b>{outcome.safe ? 'Safe call!' : 'Unsafe choice.'}</b> {outcome.feedback} {outcome.outcome}</p>
                                        </div>
                                        <p className="learn"><b>Learning point:</b> {active.learningPoint}</p>
                                        {outcome.canRetry && (
                                            <div className="retry-note">{Icon.retry} This hazard is still unsafe. Come back and try once more.</div>
                                        )}
                                        <div className="actions">
                                            <div className="keys"><span><span className="kc">Enter</span>&nbsp;Continue</span></div>
                                            <button className="btn primary" onClick={done}>Continue</button>
                                        </div>
                                    </>
                                )}
                            </section>
                        </div>
                    </div>
                )}

                {/* Consequence chain: message after the near-miss scene */}
                {phase === 'near-miss' && (
                    <div className="scrim">
                        <div className="dialog near-miss" role="dialog" aria-label="Near-miss">
                            <div className="dialog-head">
                                <h2>{Icon.warning} Near-miss</h2>
                                <CloseButton onClick={resumeAfterNearMiss} />
                            </div>
                            <p>{NEAR_MISS_MESSAGE}</p>
                            {summary.chainLink && (
                                <p className="chain">
                                    This happened because of your earlier choice at the spill:
                                    <strong> Option {summary.chainLink.letter}</strong>, “{summary.chainLink.label}”
                                </p>
                            )}
                            <div className="actions">
                                <div className="keys"><span><span className="kc">Enter</span>&nbsp;Continue</span></div>
                                <button className="btn primary" onClick={resumeAfterNearMiss}>Continue</button>
                            </div>
                        </div>
                    </div>
                )}

                {phase === 'confirm-exit' && (notFound > 0 || retryOpen > 0) && (
                    <div className="scrim">
                        <div className="dialog" role="dialog" aria-label="Leave the factory floor?">
                            <div className="dialog-head">
                                <h2>Leave the factory floor?</h2>
                                <CloseButton onClick={keepLooking} />
                            </div>
                            {notFound > 0 && <p>You have not found <strong>{notFound} of the {HAZARDS.length}</strong> hazards yet.</p>}
                            {retryOpen > 0 && <p><strong>{retryOpen} unsafe {retryOpen === 1 ? 'hazard is' : 'hazards are'}</strong> still open for a retry.</p>}
                            {exitOptions.map((o, i) => (
                                <button key={o.label} className={`option${selected === i ? ' selected' : ''}`}
                                    onClick={o.action} onMouseEnter={() => setSelected(i)}>
                                    <span className="kc">{optionLetter(i)}</span><span>{o.label}</span>
                                </button>
                            ))}
                            <div className="keys"><span><span className="kc">↑</span><span className="kc">↓</span>&nbsp;and&nbsp;<span className="kc">Enter</span></span><span>or press A or B</span></div>
                        </div>
                    </div>
                )}

                {/* Results: score and XP, each hazard, coach */}
                {phase === 'results' && (
                    <div className="results-screen grid-bg" role="dialog" aria-label="Mission results">
                        <header className="results-head">
                            <div>
                                <div className="eyebrow">Mission 1 · Factory floor</div>
                                <h1>Mission complete{shownName ? `, ${shownName}` : ''}!</h1>
                            </div>
                            <Stars count={resultStars} size={56} big />
                        </header>
                        <div className="results-grid">
                            <section className="card">
                                <div className="eyebrow">Score {newBest.score && <span className="pill accent">New best</span>}</div>
                                <div className="score-num">{summary.score}<small> / {summary.maxScore}</small></div>
                                <div className="bar score"><div style={{ width: `${scorePct}%` }} /></div>
                                {best && <p className="note">Best: {best.score} / {summary.maxScore} · {best.xp} XP · {best.runs} {best.runs === 1 ? 'mission' : 'missions'} completed</p>}
                                <div className="eyebrow">XP earned {newBest.xp && <span className="pill xp">New best</span>}</div>
                                <div className="xp-num">+{summary.xp} XP</div>
                                <div className="chips">
                                    <span className="chip">Points {summary.score}</span>
                                    {summary.bonuses.allFound > 0 && <span className="chip safe">All found +{summary.bonuses.allFound}</span>}
                                    {summary.bonuses.noUnsafeChoices > 0 && <span className="chip safe">No unsafe choices +{summary.bonuses.noUnsafeChoices}</span>}
                                    {summary.bonuses.nearMiss < 0 && <span className="chip bad">Near-miss {summary.bonuses.nearMiss}</span>}
                                </div>
                            </section>

                            <section className="card">
                                <div className="eyebrow" style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>Hazards</span><span>{summary.safeChoices} safe · {summary.unsafeChoices} unsafe</span>
                                </div>
                                {summary.hazardStatus.map((h) => (
                                    <div key={h.id} className={`hazard-row ${h.status === 'unsafe' ? 'unsafe' : ''}`}>
                                        <div>
                                            <img src={hazardArt(h.id)} alt="" />
                                            <span>{h.title}</span>
                                            <span className={`pill ${STATUS_PILL[h.status]}`}>{STATUS_LABEL[h.status]}</span>
                                        </div>
                                        {summary.chainLink?.hazardId === h.id && (
                                            <div className="chain">Chain: you picked {summary.chainLink.letter} (“{summary.chainLink.label}”) → a worker nearly slipped.</div>
                                        )}
                                    </div>
                                ))}
                            </section>

                            <section className="card">
                                <div className="coach-head">
                                    <img src={PLAYER_ART} alt="" />
                                    <div><div className="eyebrow">Coach</div><h2>Your debrief</h2></div>
                                </div>
                                {coach.messages.map((m) => <p key={m}>{m}</p>)}
                                <div className="reflect">
                                    <div className="eyebrow">Reflect</div>
                                    <p>{coach.question}</p>
                                </div>
                                <div className="push actions">
                                    <div className="keys"><span><span className="kc">Enter</span>&nbsp;Play again</span></div>
                                    <button className="btn primary" onClick={playAgain}>{Icon.retry} Play again</button>
                                </div>
                            </section>
                        </div>
                    </div>
                )}
            </div>
            {fullScreen && <ThemeSwitcher value={themeId} onChange={pickTheme} />}
        </div>
    );
}

export default App;
