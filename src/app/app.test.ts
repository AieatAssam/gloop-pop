// @vitest-environment jsdom
// Boots the real app on a stubbed canvas with a hand-cranked frame clock, to test lifecycle and navigation.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../core/game';
import { newAdventureGame } from '../core/adventure';
import { LEVELS } from '../core/levelTable';
import { tutorialGame } from '../core/tutorial';
import type { GameState } from '../core/types';
import { defaultSave, type SaveV2 } from '../meta/saveSchema';
import { SAVE_KEY } from '../platform/saveStore';
import { computeLayout, type Layout } from '../render/layout';
import { S } from '../ui/strings';
import { bootApp } from './app';

const DAY1 = Date.UTC(2026, 11, 21, 12); const DAY2 = DAY1 + 86_400_000; const KEY1 = '2026-12-21'; const KEY2 = '2026-12-22';
let frames: FrameRequestCallback[] = []; let clock = 0; let bound: [EventTarget, string, EventListenerOrEventListenerObject][] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: DAY1, toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  frames = []; clock = 0; bound = []; localStorage.clear(); history.replaceState(null, '', '/');
  document.body.innerHTML = '<canvas id="game"></canvas><div id="ui"></div>';
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  const gradient = { addColorStop: () => undefined };
  const context = new Proxy({ canvas: document.querySelector('canvas') }, { get: (target, key): unknown => Reflect.get(target, key) ?? (key === 'measureText' ? () => ({ width: 10 }) : key === 'getImageData' || key === 'createImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => gradient), set: (target, key, value) => Reflect.set(target, key, value) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.stubGlobal('Path2D', class { constructor() { return new Proxy(this, { get: () => () => undefined }); } });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  Object.assign(HTMLElement.prototype, { setPointerCapture: () => undefined, animate: () => ({}) });
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean) => { bound.push([target, type, listener]); add(type, listener, options); });
  }
});
afterEach(() => { for (const [target, type, listener] of bound) target.removeEventListener(type, listener); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function crank(ms = 50): void { for (let passed = 0; passed < ms; passed += 50) { clock += 50; const due = frames; frames = []; for (const callback of due) callback(clock); } }
async function boot(change: (save: SaveV2) => void = () => undefined): Promise<void> {
  const save = defaultSave(1); save.tutorialDone = true; change(save); localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  await bootApp(); crank(100);
}
const saved = (): SaveV2 => { vi.advanceTimersByTime(400); return JSON.parse(localStorage.getItem(SAVE_KEY)!) as SaveV2; };
const press = (...keys: string[]): void => { for (const key of keys) window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); };
const text = (): string => document.querySelector('#ui')!.textContent ?? '';
const overlay = (): string => document.querySelector('.gloop-overlay')!.textContent ?? '';
function button(label: string): HTMLButtonElement { const found = [...document.querySelectorAll('button')].find((node) => node.textContent?.includes(label) || node.getAttribute('aria-label') === label); if (!found) throw new Error(`No button "${label}" in: ${text()}`); return found; }
function click(label: string): void { button(label).click(); crank(); }
async function settle(): Promise<void> { await vi.dynamicImportSettled(); crank(100); }
function hide(hidden: boolean): void { Object.defineProperty(document, 'hidden', { configurable: true, value: hidden }); Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }

/** One Dot left, and a checkerboard with no room for the 3x3 pieces beside it: placing the Dot ends the run. */
function lastMove(state: GameState): GameState {
  const board = Array.from({ length: 64 }, (_, index) => (Math.floor(index / 8) + index) % 2 ? 1 + index % 4 : 0);
  return { ...state, board, tray: [{ defId: 0, flavour: 5 }, { defId: 10, flavour: 1 }, { defId: 10, flavour: 2 }], moves: 5 };
}
/** Mouse events, so the piece sits exactly on the cursor. */
function send(type: string, pointerId: number, x: number, y: number): void { const event = new PointerEvent(type, { pointerId, pointerType: 'mouse' }); Object.defineProperties(event, { offsetX: { value: x }, offsetY: { value: y } }); document.querySelector('canvas')!.dispatchEvent(event); }
const layoutNow = (): Layout => computeLayout(window.innerWidth, window.innerHeight, {}, true);
const trayPoint = (): [number, number] => { const { tray } = layoutNow(); return [tray.x + tray.width / 6, tray.y + tray.height / 2]; };
function boardPoint(): [number, number] { const { board, cellSize: c } = layoutNow(); const free = classicRun().board.findIndex((value) => !value); return [board.x + (board.width - c * 8) / 2 + (free % 8 + 0.5) * c, board.y + (board.height - c * 8) / 2 + (Math.floor(free / 8) + 0.5) * c]; }
const classicRun = (): GameState => ({ ...newGame('classic', 'app/classic').state, tray: [{ defId: 0, flavour: 1 }, { defId: 0, flavour: 2 }, { defId: 0, flavour: 3 }], score: 777, moves: 9 });
const dailyRun = (day: string, patch: Partial<GameState> = {}): GameState => ({ ...newGame('daily', day).state, ...patch });

describe('saved runs', () => {
  it('keeps a paused run in each endless mode', async () => {
    const zen = { ...newGame('zen', 'app/zen').state, tray: classicRun().tray };
    await boot((save) => { save.owned.modes.push('zen', 'expert'); save.inProgress = classicRun(); save.parked = { zen: { ...zen, score: 42 } }; });
    click(S.home); click(S.zen); press('1', ' '); expect(saved().inProgress).toMatchObject({ mode: 'zen', score: 43 }); expect(saved().parked.classic?.score).toBe(777);
    click(S.home); click(S.expert); expect(saved().inProgress?.mode).toBe('expert'); expect(Object.keys(saved().parked).sort()).toEqual(['classic', 'zen']);
    click(S.home); expect(document.querySelectorAll('.mode-card-note').length).toBeGreaterThan(1); click(S.play); expect(saved().inProgress).toMatchObject({ mode: 'classic', score: 777 });
  });
  it('goes back to the paused Classic run after a Zen run ends', async () => {
    await boot((save) => { save.owned.modes.push('zen'); save.inProgress = classicRun(); });
    click(S.home); click(S.zen); press('1', ' '); click(S.pauseButton); click(S.endRun); crank(600);
    expect(saved().inProgress).toBeNull(); expect(saved().parked.classic?.score).toBe(777);
    click(S.home); click(S.play); expect(saved().inProgress).toMatchObject({ mode: 'classic', score: 777 }); expect(saved().parked.classic).toBeUndefined();
  });
  it('gives nothing for a run ended before its first piece', async () => {
    await boot((save) => { save.owned.modes.push('zen'); }); click(S.home); click(S.zen); click(S.pauseButton); click(S.endRun); crank(600);
    expect(saved().profile).toMatchObject({ xp: 0, coins: 0 }); expect(saved().stats.runs).toEqual({}); expect(saved().ui.runsFinished).toBe(0);
  });
  it.each([[9, 500, 0], [10, 777, 1]])('Restart after %i pieces leaves best %i and %i counted runs', async (placements, best, runs) => {
    const run = classicRun(); await boot((save) => { save.best.classic = 500; save.inProgress = { ...run, stats: { ...run.stats, placements } }; });
    click(S.pauseButton); click(S.restart); expect(overlay()).toContain(S.restartConfirm); click(S.startOver);
    expect(saved().stats.runs.classic ?? 0).toBe(runs); expect(saved().best.classic).toBe(best); expect(saved().profile.xp).toBe(runs * 27); expect(saved().inProgress?.score).toBe(0);
  });
  it('writes every move and restores it after a kill without a pagehide', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); press('1', ' ');
    hide(true); const stored = JSON.parse(localStorage.getItem(SAVE_KEY)!) as SaveV2; hide(false);
    expect(stored.inProgress?.moves).toBe(10); expect(stored.inProgress?.score).toBeGreaterThan(777);
  });
  it('keeps a paused Classic run when a Daily finishes', async () => {
    await boot((save) => { save.inProgress = classicRun(); save.dailyInProgress = lastMove(dailyRun(KEY1)); });
    click(S.home); click(S.daily(58)); press('1', ' '); crank(600);
    expect(saved().daily.records[KEY1]).toBeDefined(); expect(saved().inProgress?.score).toBe(777);
  });
  it('keeps a paused Classic run when an Adventure level starts', async () => {
    await boot((save) => { save.inProgress = classicRun(); save.owned.modes.push('adventure'); });
    click(S.home); click(S.adventure); await settle(); click(S.playLevel(1)); await settle(); document.querySelector<HTMLButtonElement>('.adventure-card-actions button')!.click(); await settle();
    expect(saved().adventure.inProgress?.adventure?.level).toBe(1); expect(saved().inProgress?.score).toBe(777);
  });
});

describe('boot with several paused runs', () => {
  it('opens the Classic run and leaves the Adventure attempt and the started Daily untouched', async () => {
    const attempt = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state;
    await boot((save) => { save.owned.modes.push('adventure'); save.inProgress = classicRun(); save.adventure.inProgress = attempt; save.dailyInProgress = dailyRun(KEY1, { moves: 4 }); });
    press('1', ' '); const stored = saved(); expect(stored.inProgress).toMatchObject({ mode: 'classic', moves: 10 }); expect(stored.adventure.inProgress?.seed).toBe(attempt.seed); expect(stored.dailyInProgress?.moves).toBe(4);
  });
});

describe('Daily across UTC midnight', () => {
  it('deals the new board when yesterday\'s was opened but never started', async () => {
    vi.setSystemTime(DAY2); await boot((save) => { save.dailyInProgress = dailyRun(KEY1); });
    click(S.home); click(S.daily(59)); expect(saved().dailyInProgress?.daily?.dayKey).toBe(KEY2);
  });
  it('replaces an unstarted board when the app comes back the next day', async () => {
    await boot(); click(S.home); click(S.daily(58)); hide(true); vi.setSystemTime(DAY2); hide(false); crank(100);
    click(S.resume); press('1', ' '); expect(saved().dailyInProgress?.daily?.dayKey).toBe(KEY2); expect(saved().dailyInProgress?.moves).toBe(1);
  });
  it('does not let an old practice run hide today\'s board', async () => {
    vi.setSystemTime(DAY2);
    await boot((save) => { save.dailyInProgress = dailyRun(KEY1, { moves: 4 }); save.daily.records[KEY1] = { score: 1, finished: true, trays: [], bestCombo: 0, lines: 0, biggestPop: 0, allClears: 0, freezeUsed: 0 }; });
    click(S.home); click(S.daily(59)); expect(saved().dailyInProgress?.daily?.dayKey).toBe(KEY2);
  });
  it('shows the result of a run finished after midnight, and practises that same day', async () => {
    vi.setSystemTime(DAY2); await boot((save) => { save.dailyInProgress = lastMove(dailyRun(KEY1)); });
    click(S.home); click(S.daily(59)); press('1', ' '); crank(600);
    expect(document.querySelector('.daily-result-panel')?.textContent).toContain(S.dailyResult(58));
    click(S.practice); expect(saved().dailyInProgress?.daily?.dayKey).toBe(KEY1);
  });
  it('drops the countdown when midnight passes on the result panel, because the next Daily is open', async () => {
    await boot((save) => { save.dailyInProgress = lastMove(dailyRun(KEY1)); }); click(S.home); click(S.daily(58)); press('1', ' '); crank(600); expect(document.querySelector('.daily-next')).not.toBeNull();
    vi.setSystemTime(DAY2); crank(100); expect(document.querySelector('.daily-next')).toBeNull(); expect(document.querySelector('.daily-result-panel')?.textContent).toContain(S.dailyResult(58));
  });
  it('refreshes Home and settles the streak on a new day', async () => {
    await boot((save) => { Object.assign(save.streak, { current: 4, best: 4, lastDay: '2026-12-20' }); }); click(S.home); expect(text()).toContain(S.daily(58));
    hide(true); vi.setSystemTime(DAY2); hide(false); crank(100);
    expect(document.querySelector('.mode-grid')?.textContent).toContain(S.daily(59)); expect(saved().missions.day).toBe(KEY2); expect(saved().streak.current).toBe(0); expect(text()).toContain(S.streakEnded(4));
  });
  it('levels up at once from the counted Daily bonus', async () => {
    await boot((save) => { save.dailyInProgress = lastMove(dailyRun(KEY1)); }); click(S.home); click(S.daily(58)); press('1', ' '); crank(600);
    expect(saved().profile).toMatchObject({ xp: 120, level: 2 });
  });
});

describe('navigation races', () => {
  it('never opens the game-over panel over Home', async () => {
    await boot((save) => { save.inProgress = lastMove(classicRun()); }); press('1', ' '); crank(100); click(S.home); crank(1000);
    expect(overlay()).toBe(''); expect(document.querySelector('.home-panel')).not.toBeNull();
  });
  it('never opens the level result over Home', async () => {
    const attempt = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state; attempt.adventure!.movesLeft = 1;
    await boot((save) => { save.owned.modes.push('adventure'); save.adventure.inProgress = attempt; });
    click(S.home); click(S.adventure); await settle(); click(S.continueLevel(1)); await settle(); document.querySelector<HTMLButtonElement>('.adventure-card-actions button')!.click(); await settle();
    press('1', ' '); expect(saved().adventure.levels['1']?.losses).toBe(1); click(S.home); crank(1000); await settle();
    expect(document.querySelector('.adventure-result-panel')).toBeNull();
  });
  it('offers the rescue again when the browser goes back to the stuck board', async () => {
    await boot((save) => { save.inProgress = { ...lastMove(classicRun()), rescue: { charge: 10, ready: true, used: false } }; }); press('1', ' '); crank(600); expect(overlay()).toContain(S.rescueTitle);
    click(S.home); expect(overlay()).toBe(''); history.back(); await vi.waitFor(() => { expect(history.state).toMatchObject({ gloopScreen: 'play' }); expect(document.querySelector('.home-panel')).toBeNull(); }); crank(100);
    expect(overlay()).toContain(S.rescueTitle);
  });
  it('lets go of a click-selected piece when the keyboard places one', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); send('pointerdown', 1, ...trayPoint()); send('pointerup', 1, ...trayPoint());
    press('1', ' '); expect(saved().inProgress?.moves).toBe(10); press('2', ' '); press('3', ' '); expect(saved().inProgress?.moves).toBe(12); // the third piece deals a new tray
    send('pointermove', 1, ...boardPoint()); send('pointerdown', 1, ...boardPoint()); send('pointerup', 1, ...boardPoint()); expect(saved().inProgress?.moves).toBe(12);
  });
  it('does not place pieces from Home or behind the pause menu', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); click(S.home); press('1', ' '); expect(saved().inProgress?.moves).toBe(9);
    click(S.play); click(S.pauseButton); (document.activeElement as HTMLElement).blur(); press('1', ' '); expect(saved().inProgress?.moves).toBe(9); expect(overlay()).toContain(S.resume);
  });
  it('drops a held piece when the player leaves the board and comes back', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); send('pointerdown', 5, ...trayPoint()); click(S.home); click(S.play); send('pointerup', 5, ...boardPoint()); expect(saved().inProgress?.moves).toBe(9);
    send('pointerdown', 5, ...trayPoint()); send('pointerup', 5, ...boardPoint()); expect(saved().inProgress?.moves).toBe(10);
  });
  it('accepts a new finger after iOS suspends the app mid-drag without ending the touch', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); send('pointerdown', 5, ...trayPoint()); hide(true); hide(false); click(S.resume); expect(saved().inProgress?.moves).toBe(9);
    send('pointerdown', 6, ...trayPoint()); send('pointerup', 6, ...boardPoint()); expect(saved().inProgress?.moves).toBe(10);
  });
});

describe('smaller fixes', () => {
  it('drops a held piece when the iPad rotates', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); const [width, height] = [window.innerWidth, window.innerHeight]; send('pointerdown', 5, ...trayPoint());
    Object.assign(window, { innerWidth: height, innerHeight: width }); window.dispatchEvent(new Event('resize')); send('pointerup', 5, ...boardPoint());
    Object.assign(window, { innerWidth: width, innerHeight: height }); expect(saved().inProgress?.moves).toBe(9);
  });
  it('keeps the place on the Adventure map when the window size changes', async () => {
    await boot((save) => { save.owned.modes.push('adventure'); }); click(S.home); click(S.adventure); await settle(); const map = document.querySelector('.adventure-screen'); expect(map).not.toBeNull();
    const height = window.innerHeight; Object.assign(window, { innerHeight: height - 60 }); window.dispatchEvent(new Event('resize')); await settle(); Object.assign(window, { innerHeight: height });
    expect(document.querySelector('.adventure-screen')).toBe(map); // the map lays itself out again and keeps its scroll position
  });
  it('does not celebrate a Classic challenge from a Zen run', async () => {
    history.replaceState(null, '', '/?beat=778&f=lime'); await boot((save) => { save.owned.modes.push('zen'); save.inProgress = { ...newGame('zen', 'app/zen').state, score: 778, moves: 9 }; });
    if (document.querySelector('.home-panel')) click(S.zen); press('1', ' '); crank(200); expect(saved().inProgress).toMatchObject({ mode: 'zen', moves: 10 }); expect(text()).not.toContain(S.youBeatFriend);
  });
  it('shows the one-cell-from-full line on an Adventure loss', async () => {
    const attempt = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state; attempt.adventure!.movesLeft = 1;
    attempt.board = Array.from({ length: 64 }, (_, index) => index > 56 ? 1 + index % 4 : 0); attempt.tray = [{ defId: 0, flavour: 5 }, null, null];
    await boot((save) => { save.owned.modes.push('adventure'); save.adventure.inProgress = attempt; });
    click(S.home); click(S.adventure); await settle(); click(S.continueLevel(1)); await settle(); document.querySelector<HTMLButtonElement>('.adventure-card-actions button')!.click(); await settle();
    press('1', ' '); crank(1000); await settle(); expect(document.querySelector('.adventure-result-panel')?.textContent).toContain(S.nearLine('row', 8));
  });
});

describe('tutorial interruptions', () => {
  const fresh = (save: SaveV2): void => { save.tutorialDone = false; };
  it('restarts the tutorial, not a random board, from the pause menu', async () => {
    await boot(fresh); hide(true); hide(false); click(S.restart);
    expect(saved().inProgress).toMatchObject({ mode: 'tutorial', board: tutorialGame(1).board });
  });
  it('continues the tutorial after a visit to Home', async () => {
    await boot(fresh); click(S.home); click(S.play); expect(saved().inProgress).toMatchObject({ mode: 'tutorial', board: tutorialGame(1).board });
  });
  it('leaves a Daily alone when it is started during the tutorial', async () => {
    await boot(fresh); click(S.home); click(S.daily(58)); press('1', ' '); crank(100);
    expect(saved().dailyInProgress).toMatchObject({ mode: 'daily', moves: 1 }); expect(document.querySelector('.tutorial-bubble')).toBeNull();
    click(S.home); click(S.play); expect(saved().inProgress?.mode).toBe('tutorial');
  });
  it('does not count the scripted Big Pop for missions or the weekly goal', async () => {
    await boot((save) => { fresh(save); save.inProgress = tutorialGame(3); save.missions = { ...save.missions, day: KEY1, slots: [{ id: 'bigpop1', pos: 0, progress: 0, claimed: false, issued: KEY1 }, { id: 'bigpop3', pos: 0, progress: 0, claimed: false, issued: KEY1 }, { id: 'lines80', pos: 0, progress: 0, claimed: false, issued: KEY1 }] }; });
    press('2'); for (let step = 0; step < 8; step += 1) press('ArrowRight'); for (let step = 0; step < 8; step += 1) press('ArrowUp'); for (let step = 0; step < 4; step += 1) press('ArrowDown'); press(' ');
    expect(saved().inProgress).toMatchObject({ mode: 'classic', score: 1476 }); expect(saved().missions.slots.map((slot) => slot.progress)).toEqual([0, 0, 0]); expect(saved().weekly.progress).toBe(0);
  });
});

describe('panels', () => {
  it('ignores a cancelled share sheet', async () => {
    const rejected: unknown[] = []; const onReject = (reason: unknown): void => { rejected.push(reason); }; process.on('unhandledRejection', onReject);
    Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new DOMException('cancelled', 'AbortError')) });
    await boot((save) => { save.inProgress = lastMove(classicRun()); }); press('1', ' '); crank(600); click(S.challengeFriend);
    await new Promise((resolve) => { setImmediate(resolve); }); await new Promise((resolve) => { setImmediate(resolve); });
    process.off('unhandledRejection', onReject); Reflect.deleteProperty(navigator, 'share'); expect(rejected).toEqual([]);
  });
  it('keeps the coin icon while the balance counts up', async () => {
    await boot((save) => { save.missions = { ...save.missions, day: KEY1, slots: [{ id: 'lines15', pos: 0, progress: 15, claimed: false, issued: KEY1 }, { id: 'lines40', pos: 0, progress: 0, claimed: false, issued: KEY1 }, { id: 'lines80', pos: 0, progress: 0, claimed: false, issued: KEY1 }] }; });
    click(S.home); click(S.missionClaim); crank(700); const chip = document.querySelector('.home-header .coin-chip')!;
    expect(chip.querySelector('svg')).not.toBeNull(); expect(chip.textContent).toBe('30');
  });
  it('opens Settings from the pause menu and comes back to the paused run', async () => {
    await boot((save) => { save.inProgress = classicRun(); }); click(S.pauseButton); expect(overlay()).toContain(S.settings);
    click(S.settings); expect(document.querySelector('.settings-list')).not.toBeNull(); expect(overlay()).not.toContain(S.pause + S.resume);
    history.back(); await vi.waitFor(() => expect(document.querySelector('.settings-list')).toBeNull()); crank(100);
    expect(document.querySelector('.gloop-overlay.is-visible')?.textContent).toContain(S.resume);
    press('1', ' '); expect(saved().inProgress?.moves).toBe(9); click(S.resume); press('1', ' '); expect(saved().inProgress?.moves).toBe(10);
  });
  it('comes back to a paused Adventure level from Settings', async () => {
    const attempt = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state;
    await boot((save) => { save.owned.modes.push('adventure'); save.adventure.inProgress = attempt; });
    click(S.home); click(S.adventure); await settle(); click(S.continueLevel(1)); await settle(); document.querySelector<HTMLButtonElement>('.adventure-card-actions button')!.click(); await settle();
    click(S.pauseButton); expect(overlay()).toContain(S.giveUp); click(S.settings); click(S.back); await vi.waitFor(() => expect(document.querySelector('.settings-list')).toBeNull()); await settle();
    expect(document.querySelector('.gloop-overlay.is-visible')?.textContent).toContain(S.giveUp); expect(saved().adventure.inProgress?.moves).toBe(0);
    click(S.resume); press('1', ' '); expect(saved().adventure.inProgress?.moves).toBe(1);
  });
  it('says all 30 trays were placed only when the last piece went down', async () => {
    const last = (tray: GameState['tray']): GameState => dailyRun(KEY1, { traysDealt: 30, moves: 89, tray });
    await boot((save) => { save.dailyInProgress = last([{ defId: 0, flavour: 5 }, null, null]); }); click(S.home); click(S.daily(58)); press('1', ' '); crank(600);
    expect(document.querySelector('.daily-result-subtitle')?.textContent).toBe(S.allTraysPlaced);
  });
  it('does not claim all trays when the run got stuck on tray 30', async () => {
    await boot((save) => { save.dailyInProgress = lastMove(dailyRun(KEY1, { traysDealt: 30 })); }); click(S.home); click(S.daily(58)); press('1', ' '); crank(600);
    expect(document.querySelector('.daily-result-subtitle')?.textContent).toBe(S.dailyRunDone(58));
  });
});

describe('progress is never lost or misreported', () => {
  const toasts = (): string[] => { const seen: string[] = []; for (let i = 0; i < 400; i += 1) { vi.advanceTimersByTime(50); const now = document.querySelector('.gloop-toast')?.textContent; if (now && seen[seen.length - 1] !== now) seen.push(now); } return seen; };
  const level = (n: number): GameState => newAdventureGame(LEVELS[n - 1]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state;
  const missions = (...ids: string[]): SaveV2['missions']['slots'] => ids.map((id) => ({ id, pos: 0, progress: 0, claimed: false, issued: KEY1 }));
  const played = (placements: number, patch: Partial<GameState> = {}): GameState => { const run = classicRun(); return { ...run, stats: { ...run.stats, placements }, ...patch }; };
  async function openCard(n: number): Promise<void> { click(S.home); click(S.adventure); await settle(); click(S.continueLevel(n)); await settle(); }
  async function playCard(): Promise<void> { document.querySelector<HTMLButtonElement>('.adventure-card-actions button')!.click(); await settle(); }

  it('records a win whose last cleared cell is a sugar cube', async () => {
    const attempt = level(21); attempt.adventure!.goals = attempt.adventure!.goals.map((goal) => ({ ...goal, progress: goal.target - 1 }));
    attempt.board = Array.from({ length: 64 }, (_, index) => index < 56 || index === 59 ? 0 : index === 63 ? 8 : 1 + index % 4); attempt.tray = [{ defId: 0, flavour: 5 }, { defId: 0, flavour: 5 }, { defId: 0, flavour: 5 }];
    await boot((save) => { save.owned.modes.push('adventure'); save.adventure.frontier = 21; for (let n = 1; n < 21; n += 1) save.adventure.levels[String(n)] = { stars: 1, wins: 1, losses: 0, lossRun: 0, bestScore: 1 }; save.adventure.inProgress = attempt; });
    await openCard(21); await playCard(); press('1', ...Array<string>(8).fill('ArrowDown'), ...Array<string>(8).fill('ArrowLeft'), ...Array<string>(3).fill('ArrowRight'), ' '); crank(1500); await settle();
    expect(saved().adventure).toMatchObject({ frontier: 22, inProgress: null }); expect(saved().profile.xp).toBeGreaterThan(0);
  });
  it.each(['classic', 'zen'] as const)('banks the paused Classic run before replaying the tutorial from %s', async (open) => {
    const run = played(200, { score: 32_000 }); const zen = { ...newGame('zen', 'app/zen').state, tray: run.tray };
    await boot((save) => { save.owned.modes.push('zen'); if (open === 'classic') save.inProgress = run; else { save.inProgress = zen; save.parked = { classic: run }; } });
    click(S.pauseButton); click(S.settings); click(S.showTutorial);
    expect(saved().inProgress?.mode).toBe('tutorial'); expect(saved().best.classic).toBe(32_000); expect(saved().stats.runs).toEqual({ classic: 1 }); if (open === 'zen') expect(saved().parked.zen).toBeDefined();
  });
  it('shows what a counted Daily earned, on the panel and as toasts', async () => {
    await boot((save) => { save.dailyInProgress = lastMove(dailyRun(KEY1)); }); toasts(); click(S.home); click(S.daily(58)); press('1', ' '); crank(600);
    expect(document.querySelector('.daily-rewards')?.textContent).toMatch(/^\+1\d\d XP/); expect(toasts()).toEqual(expect.arrayContaining([S.unlocked('Adventure'), S.adventureGift]));
  });
  it.each([[2, false], [6, true]])('promises a freeze only when one is given (streak %i before today)', async (before, freeze) => {
    await boot((save) => { Object.assign(save.streak, { current: before, best: before, lastDay: '2026-12-20' }); save.dailyInProgress = lastMove(dailyRun(KEY1)); });
    click(S.home); click(S.daily(58)); press('1', ' '); crank(600); const shown = document.querySelector('.daily-streak')?.textContent;
    expect(shown?.includes('+1 freeze')).toBe(freeze); expect(shown).toContain(S.streakDays(before + 1)); expect(saved().streak.freezes).toBe(freeze ? 1 : 0);
  });
  it('goes Home from the map after a finished level, and only reports true near misses', async () => {
    const attempt = level(1); attempt.adventure!.movesLeft = 1; attempt.board = Array.from({ length: 64 }, (_, index) => index ? 0 : 1); attempt.tray = [{ defId: 0, flavour: 5 }, { defId: 1, flavour: 2 }, null];
    await boot((save) => { save.owned.modes.push('adventure'); save.adventure.inProgress = attempt; }); await openCard(1); await playCard(); press('1', ' '); crank(1000); await settle();
    expect(document.querySelector('.adventure-result-panel')?.textContent).not.toContain(S.nearPiece(S.shapeName('bar2')));
    click(S.map); await settle(); click(S.back); await vi.waitFor(() => expect(document.querySelector('.home-panel')).not.toBeNull());
  });
  it.each(['map', 'next'])('never goes back to a finished level (%s)', async (way) => {
    const attempt = level(1); attempt.adventure!.movesLeft = 1; attempt.board = Array.from({ length: 64 }, (_, index) => index ? 0 : 1); attempt.tray = [{ defId: 0, flavour: 5 }, { defId: 1, flavour: 2 }, null];
    if (way === 'next') { attempt.adventure!.goals.forEach((goal) => { goal.progress = goal.target; }); attempt.board = Array.from({ length: 64 }, (_, index) => index > 0 && index < 8 ? 1 : 0); }
    await boot((save) => { save.owned.modes.push('adventure'); save.adventure.inProgress = attempt; }); await openCard(1); await playCard(); press('1', ' '); crank(1000); await settle();
    expect(document.querySelector('.adventure-result-panel')).not.toBeNull();
    if (way === 'map') click(S.map); else { click(S.nextLevel); await settle(); document.querySelector<HTMLButtonElement>('.adventure-card-close')!.click(); }
    await settle(); expect(document.querySelector('.adventure-scroll')).not.toBeNull();
    for (let step = 0; step < 3 && !document.querySelector('.home-panel'); step += 1) { history.back(); await new Promise((done) => { window.addEventListener('popstate', done, { once: true }); }); await settle(); expect(document.querySelector('.adventure-result-panel')).toBeNull(); }
    expect(document.querySelector('.home-panel')).not.toBeNull();
  });
  it('leaves an untouched Daily for later, and skips the confirm in practice', async () => {
    await boot(); click(S.home); click(S.daily(58)); click(S.pauseButton); click(S.giveUp); expect(document.querySelector('.home-panel')).not.toBeNull(); expect(saved().daily.records).toEqual({});
    click(S.daily(58)); press('1', ' '); click(S.pauseButton); click(S.giveUp); click(S.giveUp); crank(600); expect(saved().daily.records[KEY1]).toBeDefined();
    click(S.practice); press('1', ' '); click(S.pauseButton); click(S.giveUp); crank(600); expect(overlay()).toContain(S.dailyRunDone(58));
  });
  it('shows the real moves of a paused level and sells nothing that would not apply', async () => {
    const attempt = level(1); attempt.adventure!.movesLeft = 4; await boot((save) => { save.owned.modes.push('adventure'); save.profile.coins = 200; save.adventure.inProgress = attempt; }); await openCard(1);
    expect(document.querySelector('.adventure-moves-row strong')?.textContent).toBe('4'); expect(document.querySelector('.adventure-booster-tile')).toBeNull();
    await playCard(); expect(saved().adventure.inProgress?.adventure?.movesLeft).toBe(4);
  });
  it('says the run finished, not that the board was full, when a Zen run is ended', async () => {
    await boot((save) => { save.owned.modes.push('zen'); const zen = newGame('zen', 'app/zen').state; save.inProgress = { ...zen, board: zen.board.map((_, index) => index ? 0 : 1), stats: { ...zen.stats, placements: 20 } }; });
    click(S.pauseButton); click(S.endRun); crank(600); expect(overlay()).toContain(S.runFinished); expect(overlay()).not.toContain(S.noRoom); expect(overlay()).not.toContain('needed just 1 more');
  });
  it('announces everything a claimed mission unlocks', async () => {
    await boot((save) => { save.profile.xp = 50; save.missions = { ...save.missions, day: KEY1, slots: missions('lines15', 'lines40', 'lines80') }; save.missions.slots[0]!.progress = 15; });
    toasts(); click(S.home); click(S.missionClaim); expect(toasts()).toEqual(expect.arrayContaining([S.levelUp(2), S.unlocked('Adventure'), S.adventureGift]));
  });
  it('counts a banked Restart for the runs mission', async () => {
    await boot((save) => { save.missions = { ...save.missions, day: KEY1, slots: missions('runs2', 'lines40', 'lines80') }; save.inProgress = played(50); });
    click(S.pauseButton); click(S.restart); click(S.startOver); expect(saved().missions.slots[0]?.progress).toBe(1); expect(toasts().some((line) => line.includes('XP'))).toBe(true);
  });
  it('shows Stars after Level 50', async () => {
    await boot((save) => { save.profile = { ...save.profile, xp: 49_980 + 2490, level: 50 }; save.inProgress = lastMove(classicRun()); }); toasts(); press('1', ' '); crank(600);
    expect(overlay()).toContain('Level 50★2'); click(S.playAgain); expect(toasts()).toContain('Lv 50 ★1'); click(S.home); expect(document.querySelector('.home-header')?.textContent).toContain('Lv 50 ★1');
  });
  it('lists the Rivals achievement', async () => { await boot(); click(S.home); click(S.achievements); expect(text()).toContain('Rivals'); });
});
