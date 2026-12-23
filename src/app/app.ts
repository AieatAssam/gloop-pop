// M2.1–M3.4: canvas play loop, durable runs, progression and Home/Stats routing.
// spec-note: Load remains on Classic because design §9.1 specifies that entry; Home is one menu action away.
import { createCanvasSurface } from '../render/canvas';
import { createBackground } from '../render/background';
import { computeLayout, toastSpot, type Layout } from '../render/layout';
import { startRenderLoop } from '../render/loop';
import { PALETTE } from '../render/palette';
import { createBoardView, traySlotRect } from '../render/boardView';
import { drawHud } from '../render/hudView';
import { createDirector } from '../render/director';
import { dispatchImmediately } from '../render/fx/hitStop';
import { createPointerInput, pointerDropPoint } from '../input/pointer';
import { attachKeyboard, gameKeysBlocked } from '../input/keyboard';
import { createSession, dailyRunToResume, runToResumeOnBoot } from './session';
import { createGameUi } from '../ui/dom';
import { createTopBar, setSpeakerState } from '../ui/topBar';
import { S, formatNumber } from '../ui/strings';
import { SAVE_KEY, loadSave, saveNow, setSaveWritesDisabled } from '../platform/saveStore';
import { remove } from '../platform/storage';
import type { SaveV2 } from '../meta/saveSchema';
import { recordAdventureRunStats, recordRun } from '../meta/stats';
import { grantXp, rewardsForRun, totalXpForLevel, xpBar, xpToNext } from '../meta/progression';
import { summarizeRun } from '../meta/runSummary';
import { createRouter } from './router';
import { createHomeScreen, tickHomeCountdown } from '../ui/screens/home';
import { createStatsScreen } from '../ui/screens/stats';
import { TOAST_BLOCKER_SELECTOR, createToasts } from '../ui/toasts';
import { onSaveVisibility } from '../platform/visibility';
import type { Action, GameEvent, GameState, ModeId } from '../core/types';
import type { Frame } from '../render/loop';
import { setEquippedCosmetics, THEME_KEYS, type SkinId, type PopEffectId } from '../render/themes';
import { createCollectionScreen } from '../ui/screens/collection';
import { createAchievementsScreen } from '../ui/screens/achievements';
import { grantAchievements } from '../meta/achievements';
import { PIECES } from '../core/pieces';
import { dayKeyFromMs, dayNumber, flavourForDay, msToNextUtcMidnight } from '../core/daily';
import { recordDaily } from '../meta/dailyRecord';
import { settleStreak, streakMilestone, updateStreak } from '../meta/streak';
import { addWeeklyProgress, claimWeeklyReward, WEEKLY_TARGETS } from '../meta/weeklyGoal';
import { ACHIEVEMENTS, COUNTER_ACHIEVEMENTS, achievementProgress } from '../meta/achievements';
import { WEEKLY_POOL, weekIndexFromMs } from '../core/weekly';
import { dailyResult } from '../meta/dailyRecord';
import { createDailyResultScreen } from '../ui/screens/dailyResult';
import { buildDailyShareText } from '../core/shareText';
import { shareText } from '../platform/share';
import { shareImage } from '../platform/share';
import { androidPlayBackAction, isNativeRuntime, listenForAndroidBack, shareSiteUrl } from '../platform/native';
type AdventureBundle = typeof import('../ui/adventureBundle');
type ShareCardData = Parameters<typeof import('../render/shareCard').renderShareCard>[0];
import { buildChallengeText, flavourName, parseChallenge } from '../core/shareText';
import { audioEngineSnapshot, MUTE_KEY, initAudioOnFirstInput, playGameEvents, startMusic, setAudioPaused, setSfxEnabled, setMusicEnabled, setMasterMuted, setEffectsVolume, setMusicVolume, sfx, music, onLand, onImpact, onBurst, onPopFirst, onClimax, audioDebugLine } from '../audio';
import { planMove } from '../audio/movePlan';
import { shouldReduceMotion, devicePrefersReducedMotion, canStartSlowMo } from '../platform/motion';
import { addComboTicks, hapticPattern, vibrate } from '../platform/haptics';
import { detectFirsts } from '../meta/firsts';
import { nearMissMessages } from '../core/nearMiss';
import { tutorialGame } from '../core/tutorial';
import { newGame, fitsAnywhere } from '../core/game';
import { drawGhostHand, tutorialHandPoints } from '../render/ghostHand';
import { createTutorialBubble } from '../ui/tutorialBubble';
import { createSettingsScreen } from '../ui/screens/settings';
import { createHowToPlayScreen } from '../ui/screens/howToPlay';
import { defaultSave } from '../meta/saveSchema';
import { switchEndlessRun } from '../meta/parkedRuns';
import { setColourBlindPatterns } from '../render/gloopRenderer';
import { musicState } from '../audio/musicState';
import { createCreditsScreen } from '../ui/screens/credits';
import { drawGoalStrip } from '../render/goalStrip';
import { nextTarget } from '../core/goals';
import { addMissionProgress, claimMission, missionNearMiss, rerollMission, rollDay } from '../meta/missions';
import { MISSIONS } from '../core/missions';
import { newAdventureGame } from '../core/adventure';
import { assistAvailable, dropStaleAdventureAttempt, recordLevelResult, unlockAdventure } from '../meta/adventureProgress';
import { armBoosters, returnUnused, type BoosterSelection } from '../meta/boosters';
import { createBoosterBar } from '../ui/boosterBar';
import { adventureResultLabel, recordPendingAdventureResult } from './adventureResult';
import { readSafeAreaInsets, watchSafeAreaInsets } from '../ui/safeArea';

export async function bootApp(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game'); const uiRoot = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !uiRoot) throw new Error('Missing game surface.');
  const gameCanvas = canvas;
  const query = new URLSearchParams(window.location.search); const debug = (!import.meta.env.PROD || !isNativeRuntime()) && query.get('debug') === '1'; const veteranDemo = debug && query.get('save') === 'veteran';
  const dbg = debug ? await import('./debugTools') : null;
  const audioTrace = dbg?.startAudioTrace();
  // spec-note: The level bot is development-only, even for debug URLs, so it never ships in the production bundle.
  const chooseAdventureBot = debug && import.meta.env.DEV ? (await import('../core/levelBot')).chooseLevelMove : undefined;
  setSaveWritesDisabled(dbg?.debugSaveWritesDisabled(query, veteranDemo) ?? false);
  let save = veteranDemo && dbg ? dbg.veteranSaveState() : loadSave(); save = rollDay(save, dayKeyFromMs(Date.now()));
  if (debug && dbg) save = dbg.seedMegaPlainSave(save, query);
  if (debug && dbg) save = dbg.debugMissionSave(save, query, dayKeyFromMs(Date.now()));
  if (save.inProgress === null) save = switchEndlessRun(save, 'classic');
  const savedRun = runToResumeOnBoot(save.inProgress);
  const tutorialSave = dbg?.debugTutorialState(save, query) ?? save;
  if (tutorialSave !== save) { save = tutorialSave; saveNow(save); }
  const skinMap: Record<string, SkinId> = { plain:'plain', googly:'googlyEyes', googlyEyes:'googlyEyes', freckles:'freckles', catears:'catEars', catEars:'catEars', glasses:'glasses', mustache:'mustache', bowtie:'bowtie', crown:'crown' };
  const syncCosmetics = (): void => setEquippedCosmetics({ theme: save.equipped.theme as keyof typeof PALETTE.theme, skin: skinMap[save.equipped.skin] ?? 'plain', popEffect: save.equipped.pop as PopEffectId });
  syncCosmetics();
  setMasterMuted(save.settings.muted); setSfxEnabled(save.settings.sfx); setMusicEnabled(save.settings.music); setEffectsVolume(save.settings.sfxVolume); setMusicVolume(save.settings.musicVolume);
  const adventureDemo = query.get('demo') ?? '';
  const defaultDemoLevel = adventureDemo === 'adventure-win' ? 1 : adventureDemo === 'adventure-lose' || adventureDemo === 'adventure-play' ? 87 : Number.NaN;
  const requestedLevel = Number(query.get('level') ?? defaultDemoLevel);
  const levelScene = ['level-card', 'adventure-play', 'adventure-win', 'adventure-lose'].includes(adventureDemo);
  // spec-note: Map demo saves include a paused attempt on the frontier, so their level definitions must load before the first map render.
  const levelTable = debug && dbg?.debugNeedsAdventureLevels(query) ? (await import('../ui/adventureBundle')).LEVELS : undefined;
  let loadedAdventureLevels = levelTable;
  const debugLevelDef = levelTable?.[requestedLevel - 1];
  const adventurePlayDemo = adventureDemo === 'adventure-play' || adventureDemo === 'adventure-win' || adventureDemo === 'adventure-lose';
  const debugLevelState = debugLevelDef && (adventurePlayDemo || (!levelScene && query.has('level'))) ? newAdventureGame(debugLevelDef, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state : null;
  if (debug && dbg && levelTable) save = dbg.debugAdventureSave(save, query, levelTable, requestedLevel);
  const runDebugTutorial = debug && query.get('tutorial') === '1';
  const beginTutorial = (!debug || runDebugTutorial) && !debugLevelState && !savedRun && !save.tutorialDone;
  let session = createSession({ state: debugLevelState ?? savedRun ?? (beginTutorial ? tutorialGame(1) : null), best: bestFor(save, debugLevelState?.mode ?? savedRun?.mode ?? 'classic'), mode: 'classic', goals: save.tutorialDone || (debug && !runDebugTutorial) });
  const debugAdventure = debug && dbg ? dbg.debugAdventureState(session.state, query) : undefined;
  if (debugAdventure) session = createSession({ state: debugAdventure, best: session.best });
  canvas.setAttribute('aria-label', `${S.logo}. ${S.howToControls}`);
  updateCanvasAria();
  let runBest = session.best; let runStartedAt = performance.now(); let pauseStartedAt = 0; let runReward = { xp: 0, coins: 0, ...xpBar(save.profile), level: undefined as number | undefined }; let freezeEarned = false;
  const initialScreen = debug && ['adventure-map', 'adventure-map-end', 'level-card'].includes(adventureDemo) ? 'adventure' : debug && ['missions', 'missions-done'].includes(adventureDemo) ? 'home' : 'play';
  const router = createRouter(initialScreen); const surface = createCanvasSurface(canvas); const background = createBackground(save.equipped.theme as keyof typeof PALETTE.theme); const view = createBoardView(); const director = createDirector(); director.motionFrom((cell) => view.bodyAt(cell));
  setColourBlindPatterns(save.settings.cbPatterns);
  let backgroundTheme = save.equipped.theme; const ui = createGameUi(uiRoot); const toast = createToasts(uiRoot, () => uiRoot.querySelector(TOAST_BLOCKER_SELECTOR) !== null); const homeHost = document.createElement('div'); uiRoot.append(homeHost);
  // spec-note: While the game is paused, the canvas keeps its last frame (the scrimmed board) instead of repainting the same frame 60 times a second. Cleared by resize, which wipes the canvas.
  let pausedFrameDrawn = false; let paused = false; let pauseLayer: 'none' | 'menu' | 'confirmation' = 'none'; let resumePausedRun = (): void => undefined; let settingsFromPause: typeof session | undefined; let shownScore = session.state.score; let shownStatus = ''; let runRecorded = false; let adventureRecorded = false; let adventureReward = { xp: 0, coins: 0, progress: 0, progressMax: 0 }; let adventureChapterRewards = { chapterDone: false, chapterAllStars: false, chapter: 1 }; let adventureStreakReset = false; let countedDailyThisRun = false; let comboLostAt = -1; let layout: Layout = computeLayout(window.innerWidth, window.innerHeight, {}, Boolean(session.state.goals || session.state.adventure)); let renderElapsed = 0; let gameOverAt = -1; let saveTimer = 0; let runEvents: GameEvent[] = []; let closeCall = false;
  let lastAdventureMoves = session.state.adventure?.movesLeft ?? -1; let adventureMovesChangedAt = -1;
  let tutorialActive = !debugLevelState && (beginTutorial || savedRun?.mode === 'tutorial' || (!save.tutorialDone && save.ui.seenTips.includes('tutorialStep4Pending'))); let tutorialStep = tutorialActive ? (session.state.mode === 'tutorial' ? Math.min(3, session.state.traysDealt) : 4) : 0; let tutorialTouched = false; let tutorialBubbleText = ''; let tutorialBubbleUntil = -1; let tutorialTipForGameOver = false;
  let candyFlameUntil = -1; let candyFlameFlavour = 1; let discoveryCoins = 0;
  let scoreAnimFrom = shownScore; let scoreAnimStart = 0; let scoreAnimDuration = 600; let scoreAnimPoints = 0;
  let newBestAt = -1;
  let flameBreakAt = -1;
  let comboPulseAt = -1; let scoreSparkleAt = -1;
  let effectFrameMs = 0;
  let goalCrossingTarget = -1; let goalCrossingCoins = 0; let goalCrossingAt = -1; let goalCrossingWorldAt = -1; let goalCrossingCuePlayed = false; let miniDoneAt = -1; let miniDoneWorldAt = -1;
  let lastSlowMoAt = -10000; let newBestShown = false;
  const demoBoard = query.get('demo') === 'board'; const demoFaces = query.get('demo') === 'faces'; const demoBg = query.get('demo') === 'bg'; const demoThemes = query.get('demo') === 'themes'; const demoMega = query.get('demo') === 'mega'; const autoplay = debug && (query.get('autoplay') === '1' || demoMega); const autoplayInterval = query.get('speed') === 'fast' ? 150 : 450; let autoplayAt = 0; let rescueOfferAt = -1; const botRng = debug && dbg ? dbg.createAutoplayRng() : undefined;
  const debugScene = debug && dbg ? dbg.debugGameScene(session.state, query) : undefined;
  if (debugScene) { session = createSession({ state: debugScene, best: session.best }); runBest = session.best; runEvents = []; gameOverAt = -1; shownStatus = ''; }
  if (debug && ['target', 'target-hit', 'mini-done'].includes(query.get('demo') ?? '')) {
    const scene = query.get('demo') as 'target' | 'target-hit' | 'mini-done'; const state = dbg?.createGoalScene(session.state, scene) ?? session.state;
    session = createSession({ state, best: 9000 }); runBest = 9000; shownScore = state.score; scoreAnimFrom = state.score; scoreAnimStart = 0; runEvents = []; gameOverAt = -1; shownStatus = '';
    if (scene === 'target-hit') { goalCrossingTarget = 5000; goalCrossingCoins = 5; goalCrossingAt = 0; goalCrossingWorldAt = 0; goalCrossingCuePlayed = true; }
    if (scene === 'mini-done') { miniDoneAt = 0; miniDoneWorldAt = 0; }
    updateCanvasAria();
  }
  let activeChallenge = parseChallenge(window.location.search); let challengeBeaten = false;
  if (activeChallenge) { const clean = new URL(window.location.href); clean.searchParams.delete('beat'); clean.searchParams.delete('f'); history.replaceState(history.state, '', clean); }
  const requestedSkin = query.get('skin'); if (demoFaces && requestedSkin && skinMap[requestedSkin]) setEquippedCosmetics({ theme: save.equipped.theme as keyof typeof PALETTE.theme, skin: skinMap[requestedSkin], popEffect: save.equipped.pop as PopEffectId });
  const topBar = createTopBar(() => goHome(), () => showPause(), () => { initAudioOnFirstInput(); save.settings.muted = !save.settings.muted; setMasterMuted(save.settings.muted); topBar.muteButton.setAttribute('aria-label', save.settings.muted ? S.unmute : S.mute); syncSpeaker(); persist(true); }, () => start('daily'), skipTutorial); uiRoot.append(topBar.element);
  const syncSpeaker = (): void => setSpeakerState(topBar.muteButton, !save.settings.muted && (save.settings.sfx || save.settings.music)); syncSpeaker();
  const live = document.createElement('div'); live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true'); uiRoot.append(live);
  const controlsHint = document.createElement('div'); controlsHint.className = 'controls-hint'; controlsHint.textContent = S.controlsHint; controlsHint.hidden = save.ui.runsFinished >= 3; uiRoot.append(controlsHint);
  const tutorialBubble = createTutorialBubble(); if (tutorialActive) uiRoot.append(tutorialBubble.element);
  let audioStarted = false; let activeDay = dayKeyFromMs(Date.now());
  let lastAudioInputAt = performance.now(); let audioComboLostAt: number | undefined; let lastMusicState: ReturnType<typeof musicState> | undefined; let musicGameRef = session.state; let fittingPieces = session.state.tray.filter((piece) => piece !== null && fitsAnywhere(session.state.board, piece.defId)).length;
  const enableAudio = (): void => { initAudioOnFirstInput(); if (!audioStarted && router.current === 'play') { startMusic(); audioStarted = true; } };
  // spec-note: building the audio graph can take over half a second, which would freeze the first squeeze. The app builds it right after the first frame, while the player is still looking; it stays silent until the first touch. The website still waits for a touch, as browsers ask.
  let firstFrameDrawn = false;
  uiRoot.addEventListener('click', (event) => { const button = (event.target as Element | null)?.closest('button'); if (!button || button === topBar.muteButton) return; enableAudio(); if (button.getAttribute('role') === 'switch') { if (button.getAttribute('aria-checked') === 'true') sfx.toggleOn(); return; } sfx.uiTap(); });
  window.addEventListener('pointerdown', () => { lastAudioInputAt = performance.now(); enableAudio(); });
  const pointer = createPointerInput(view, () => layout, () => session.state, (slot, row, col) => apply({ type: 'place', slot: slot as 0 | 1 | 2, row, col }));
  const clientPoint = (x: number, y: number): { x: number; y: number } => { const rect = canvas.getBoundingClientRect(); return { x: rect.left + x * rect.width / layout.width, y: rect.top + y * rect.height / layout.height }; };
  // Read-only view of the live run, shared by the debug URL API and the Android QA hook.
  const snapshotState = () => {
    const state = session.state; const adventure = state.adventure;
    return { mode: state.mode, score: state.score, ...(adventure ? { movesLeft: adventure.movesLeft, goals: adventure.goals.map((goal) => ({ ...goal })), level: adventure.level } : state.goals ? { goals: structuredClone(state.goals) } : {}), status: state.status,
      tray: state.tray.flatMap((piece, slot) => piece ? [{ slot, defId: piece.defId, cells: PIECES[piece.defId]!.cells.map(([row, col]) => [row, col]) }] : []), board: [...state.board] };
  };
  const trayPointFor = (slot: number): { x: number; y: number } => { const rect = traySlotRect(slot, layout); return clientPoint(rect.x + rect.width / 2, rect.y + rect.height / 2); };
  const dropPointFor = (slot: number, row: number, col: number): { x: number; y: number } => {
    const piece = session.state.tray[slot]; if (!piece || slot < 0 || slot > 2) return { x: 0, y: 0 };
    return pointerDropPoint(row, col, PIECES[piece.defId]!.w, PIECES[piece.defId]!.h, layout, canvas.getBoundingClientRect());
  };
  if (debug) {
    type DebugApi = {
      screen(): string;
      state(): ReturnType<typeof snapshotState>;
      trayPoint(slot: number): { x: number; y: number };
      dropPoint(slot: number, row: number, col: number): { x: number; y: number };
      botMove(): { slot: number; row: number; col: number } | null;
      audioTrace?: { t: number; kind: 'playSegment' | 'tone' | 'playCandyBar'; id: string; gainDb: number; bus: 'sfx' | 'music' }[];
    };
    (window as Window & { __gloopDebug?: DebugApi }).__gloopDebug = {
      screen: () => router.current,
      state: snapshotState,
      trayPoint: trayPointFor,
      dropPoint: dropPointFor,
      botMove: () => {
        const state = session.state; const rng = dbg?.createBotRng(`${state.seed}/gloop-debug-bot`); if (!rng) return null;
        if (state.mode === 'adventure' && chooseAdventureBot) { const move = chooseAdventureBot(state, rng); return move?.type === 'place' ? { slot: move.slot, row: move.row, col: move.col } : null; }
        const move = dbg?.chooseBotMove(state, rng); return move ? { slot: move.slot, row: move.row, col: move.col } : null;
      },
      ...(audioTrace ? { audioTrace } : {}),
    };
  }
  // QA hook: only in builds made with VITE_QA_HOOK=true (npm run android:debug). The release build folds this branch away.
  if (import.meta.env.VITE_QA_HOOK === 'true') {
    void Promise.all([import('./qaHook'), import('./debugTools')]).then(([hook, scenes]) => hook.installQaHook({
      screen: () => router.current,
      layout: () => layout,
      stats: () => ({ director: director.counts(), toasts: toast.pending(), domNodes: document.getElementsByTagName('*').length, savedBytes: JSON.stringify(save).length }),
      state: snapshotState,
      trayPoint: trayPointFor,
      dropPoint: dropPointFor,
      toast: (message, accent) => toast.show(message, accent),
      audio: () => ({ ...audioEngineSnapshot(), music: music.debugState(), saved: { muted: save.settings.muted, sfx: save.settings.sfx, music: save.settings.music, sfxVolume: save.settings.sfxVolume, musicVolume: save.settings.musicVolume } }),
      freshInstall: () => { setSaveWritesDisabled(true); remove(SAVE_KEY); remove(MUTE_KEY); window.location.reload(); },
      place: (slot, row, col) => { if (router.current === 'play' && !paused && session.state.status === 'playing') apply({ type: 'place', slot: slot as 0 | 1 | 2, row, col }); },
      scene: async (query) => {
        const params = new URLSearchParams(query);
        const next = params.get('demo')?.startsWith('adventure')
          ? scenes.debugAdventureState(newAdventureGame((await import('../ui/adventureBundle')).LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state, params)
          : scenes.debugGameScene(session.state, params);
        if (!next) return false;
        session = createSession({ state: next, best: session.best }); runBest = session.best; runEvents = []; gameOverAt = -1; shownStatus = ''; updateCanvasAria();
        resize();
        return true;
      },
    }));
  }
  const boosterBar = createBoosterBar((id) => { if (id === 'shuffle') pointer.cancel(); apply({ type: 'booster', id }); }); uiRoot.append(boosterBar.element);
  boosterBar.update(session.state, layout);
  const keyboard = attachKeyboard(view, () => layout, () => session.state, (slot, row, col) => { pointer.cancel(); apply({ type: 'place', slot: slot as 0 | 1 | 2, row, col }); }, () => pointer.cancel(), () => { if (router.current === 'play') showPause(); else router.back(); }, () => sfx.snapTick(), (id) => { if (id === 'shuffle') pointer.cancel(); apply({ type: 'booster', id }); }, boardActive);
  // spec-note: Android back closes a confirmation before the pause menu, resumes from pause, and exits from Home.
  listenForAndroidBack(() => {
    if (adventureCardState()) { closeAdventureCard(); return false; }
    if (router.current === 'play') {
      if (session.state.status === 'playing') {
        const action = androidPlayBackAction(paused, pauseLayer === 'confirmation');
        if (action === 'pause' || action === 'closeConfirmation') showPause(); else resumePausedRun();
      } else {
        // spec-note: Back on a finished run or the rescue offer (no pause to open) takes the panel's own exit button: Map (adventure result), Home (game over) or No thanks (rescue). Before this, back did nothing and the panel could only be left by touch.
        const exit = [...document.querySelectorAll<HTMLButtonElement>('.adventure-result-shade button, .gloop-overlay.is-visible button')].find((b) => ['Map', 'Home', 'No thanks'].includes(b.textContent.trim()));
        exit?.click();
      }
      return false;
    }
    if (router.current !== 'home') { router.back(); return false; }
    return true;
  });
  // spec-note: The HUD band layout depends on whether a goal strip and the Daily score rows are shown, so a change in either re-runs the layout.
  const layoutKey = (): string => `${Boolean(session.state.goals || session.state.adventure)}|${session.state.mode === 'daily'}`;
  let measuredWidth = -1; let measuredHeight = -1;
  const resize = (): void => {
    pausedFrameDrawn = false; measuredWidth = window.innerWidth; measuredHeight = window.innerHeight;
    surface.resize(window.innerWidth, window.innerHeight);
    const { top: safeTop, bottom: safeBottom } = readSafeAreaInsets();
    layout = computeLayout(surface.width, surface.height, { top: safeTop, bottom: safeBottom }, Boolean(session.state.goals || session.state.adventure), session.state.mode === 'daily'); background.resize(surface.width, surface.height, layout);
    boosterBar.update(session.state, layout);
    topBar.element.style.left = `${layout.column.x}px`; topBar.element.style.width = `${layout.column.width}px`; topBar.element.style.top = `${layout.topBar.y}px`; topBar.element.style.height = `${layout.topBar.height}px`;
  };
  resize();
  watchSafeAreaInsets(resize);
  window.addEventListener('resize', () => {
    const { width, height } = surface; resize(); if (surface.width === width && surface.height === height) return;
    pointer.cancel(); // A rotated iPad moves the board away from a held piece. The Adventure map lays itself out again.
  }, { passive: true });
  // spec-note: A WebView can report a transient viewport (keyboard, system bars or immersive mode animating, e.g. innerHeight 510 at 320x568) and not send a resize event for the final size. The loop compares the viewport with the last one measured on every frame and re-measures on any change, and visualViewport resizes are listened to as well, so the layout recovers on the next frame.
  window.visualViewport?.addEventListener('resize', resize, { passive: true });
  // spec-note: a finger on the board squeezes the gloop under it. It is only a toy: it never changes the board, the score or the save.
  const letGo = (id: number): boolean => { const cells = view.letGo(id); if (!cells) return false; sfx.squish({ cells, release: true }); vibrate('snap', save.settings.haptics); return true; };
  canvas.addEventListener('pointerdown', (event) => { lastAudioInputAt = performance.now(); enableAudio(); if (router.current !== 'play' || paused || session.state.status !== 'playing') return; const hadDrag = pointer.drag !== undefined; canvas.setPointerCapture(event.pointerId); if (!hadDrag && view.slotAt(event.offsetX, event.offsetY, layout, session.state) < 0) { const cells = view.press(event.pointerId, event.offsetX, event.offsetY, layout); if (cells) { sfx.squish({ cells }); vibrate('squish', save.settings.haptics); } return; } pointer.pointerDown(event.offsetX, event.offsetY, event.pointerType, event.pointerId); if (!hadDrag && pointer.drag) { sfx.pickUp(); vibrate('pick', save.settings.haptics); if (tutorialActive) { tutorialTouched = true; tutorialBubbleText = ''; tutorialBubble.setText(''); } } });
  canvas.addEventListener('pointermove', (event) => { if (router.current === 'play' && session.state.status === 'playing' && !view.pull(event.pointerId, event.offsetX, event.offsetY, layout)) pointer.pointerMove(event.offsetX, event.offsetY, event.pointerType, event.pointerId); });
  canvas.addEventListener('pointerup', (event) => { if (letGo(event.pointerId)) return; if (router.current !== 'play' || paused || session.state.status !== 'playing') return; const wasReturning = pointer.returning; pointer.pointerUp(event.offsetX, event.offsetY, event.pointerType, event.pointerId); if (pointer.returning && pointer.returning !== wasReturning) sfx.returnToTray(); });
  canvas.addEventListener('pointercancel', (event) => { view.letGo(event.pointerId); pointer.cancel(event.pointerId); });
  canvas.addEventListener('lostpointercapture', (event) => { view.letGo(event.pointerId); pointer.cancel(event.pointerId); });
  // spec-note: Safety net for the finger that holds a piece. The piece is dropped back when that finger lifts anywhere, the page is hidden or the window loses focus, so a missed event can never leave a piece stuck in hand. The pointer input itself ignores every other finger.
  window.addEventListener('pointerup', (event) => pointer.cancel(event.pointerId));
  window.addEventListener('pointercancel', (event) => pointer.cancel(event.pointerId));
  const dropAll = (): void => { if (pointer.drag !== undefined) pointer.cancel(); view.letGo(); };
  window.addEventListener('blur', dropAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) dropAll(); if (document.hidden && router.current === 'play' && !paused && session.state.status === 'playing') showPause(); });
  window.addEventListener('keydown', (event) => {
    lastAudioInputAt = performance.now(); enableAudio();
    if (gameKeysBlocked(event)) return;
    if (['1', '2', '3'].includes(event.key) && boardActive()) { sfx.pickUp(); vibrate('pick', save.settings.haptics); }
    if (event.key.toLowerCase() === 'm') { save.settings.muted = !save.settings.muted; setMasterMuted(save.settings.muted); topBar.muteButton.setAttribute('aria-label', save.settings.muted ? S.unmute : S.mute); syncSpeaker(); persist(true); }
    if (session.state.status === 'over' && router.current === 'play' && [' ', 'Enter', 'r', 'R'].includes(event.key)) {
      const focusedButton = event.target instanceof Element && Boolean(event.target.closest('.adventure-result-panel button'));
      if (session.state.adventure && [' ', 'Enter'].includes(event.key) && focusedButton) return;
      event.preventDefault();
      if (session.state.adventure) {
        const level = session.state.adventure.level;
        if (event.key === 'r' || event.key === 'R' || !session.state.adventure.result?.won) void toAdventure(level);
        else if (level < 120) void showAdventureCard(level + 1, false); else router.open('adventure');
      } else restart();
    }
  });
  onSaveVisibility(() => { window.clearTimeout(saveTimer); persist(true); });
  // spec-note: Toasts queued while an Adventure card is open survive closing it (the card closes by replacing the 'adventure' route with itself), so they show after the panel closes as SG §11.8 says. Any other screen change still clears them.
  let toastScreen = initialScreen; router.subscribe((screen) => { pointer.cancel(); view.letGo(); if (screen !== 'play' && screen !== toastScreen && !(screen === 'dailyResult' && countedDailyThisRun)) toast.clear(); toastScreen = screen; renderScreen(screen); }); renderScreen(initialScreen); if (debug && adventureDemo === 'level-card') void showAdventureCard(requestedLevel, true); if (debug && adventurePlayDemo) { gameOverAt = session.state.status === 'over' ? renderElapsed : -1; shownStatus = ''; } if (debug && session.state.adventure?.result) finishAdventure(); startDay(activeDay); persist(true);
  let currentFrame: Readonly<Frame> = { realDt: 0, worldDt: 0, boardDt: 0, realNow: 0, worldNow: 0, boardNow: 0 };
  const renderLoop = startRenderLoop((frame) => {
    currentFrame = frame;
    if (window.innerWidth !== measuredWidth || window.innerHeight !== measuredHeight) resize();
    if (surface.beginFrame()) pausedFrameDrawn = false;
    const elapsedMs = frame.realNow; const dtMs = frame.realDt;
    renderElapsed = elapsedMs;
    if (!firstFrameDrawn) { firstFrameDrawn = true; if (isNativeRuntime()) window.setTimeout(initAudioOnFirstInput, 60); }
    // spec-note: The in-play toast is an overlay placed by toastSpot (layout.ts). It reserves no space, so nothing moves when it appears.
    const spot = toastSpot(layout, session.state.mode === 'classic'); uiRoot.style.setProperty('--toast-play-top', `${spot.centreY}px`); uiRoot.style.setProperty('--toast-play-left', `${layout.column.x + layout.column.width / 2}px`);
    const reducedForFrame = shouldReduceMotion(save.settings.reducedMotion, devicePrefersReducedMotion()); background.setReducedMotion(reducedForFrame);
    pointer.advance(frame.realDt, reducedForFrame);
    if (pointer.snapChanged) { sfx.snapTick(); vibrate('snap', save.settings.haptics); }
    if (demoThemes) background.setTheme(THEME_KEYS[Math.floor(frame.worldNow / 2400) % THEME_KEYS.length]!, frame.worldNow);
    else if (backgroundTheme !== save.equipped.theme) { backgroundTheme = save.equipped.theme; background.setTheme(backgroundTheme as keyof typeof PALETTE.theme, frame.worldNow); }
    const frozenPause = paused && router.current === 'play'; const skipCanvasDraw = frozenPause && pausedFrameDrawn;
    const ctx = surface.context; if (!skipCanvasDraw) { ctx.setTransform(surface.dpr, 0, 0, surface.dpr, 0, 0); ctx.save(); background.draw(ctx, frame.worldNow, layout, session.state.stage); ctx.restore(); } ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    const today = dayKeyFromMs(Date.now()); if (today !== activeDay) startDay(today); tickDailyCountdown(); const pill = session.state.adventure ? S.levelText(session.state.adventure.level) : save.daily.records[today] ? S.dailyPillDone : save.streak.current >= 2 && new Date().getUTCHours() >= 18 ? S.dailyKeepStreak(dayNumber(today), save.streak.current) : S.daily(dayNumber(today)); if (topBar.dailyPill.textContent !== pill) topBar.dailyPill.textContent = pill; (topBar.dailyPill as HTMLButtonElement).disabled = Boolean(session.state.adventure);
    // Design §23.9: the Daily is offered after the tutorial and the first Classic run, never before.
    const isPlay = router.current === 'play';
    const activeBoosters = session.state.adventure?.boosters; boosterBar.element.hidden = !isPlay || paused || session.state.status !== 'playing' || !activeBoosters || activeBoosters.shuffle === 'none' && activeBoosters.pop === 'none';
    if (musicGameRef !== session.state) { musicGameRef = session.state; fittingPieces = session.state.tray.filter((piece) => piece !== null && fitsAnywhere(session.state.board, piece.defId)).length; }
    lastMusicState = musicState({ tier: session.state.combo, filledCells: session.state.board.filter((cell) => cell > 0).length, fittingPieces, zen: session.state.mode === 'zen', idleMs: performance.now() - lastAudioInputAt, paused, screen: router.current, gameOver: session.state.status === 'over', now: performance.now() / 1000, position: music.position(), ...(audioComboLostAt === undefined ? {} : { comboLostAt: audioComboLostAt }) }, lastMusicState);
    music.update(lastMusicState);
    const hideHint = !isPlay || save.ui.runsFinished >= 3; if (controlsHint.hidden !== hideHint) controlsHint.hidden = hideHint; topBar.element.style.display = isPlay ? 'flex' : 'none'; topBar.element.classList.toggle('is-tutorial', tutorialActive); topBar.dailyPill.hidden = tutorialActive || save.ui.runsFinished < 1; topBar.muteButton.hidden = tutorialActive; topBar.pauseButton.hidden = tutorialActive; topBar.tutorialSkip.style.display = tutorialActive ? 'block' : 'none';
    topBar.dailyPill.classList.toggle('is-at-risk', save.streak.current >= 2 && !save.daily.records[today] && new Date().getUTCHours() >= 18);
    if (isPlay && !demoBg && !skipCanvasDraw) {
      const reduced = reducedForFrame;
      const shake = director.shakeOffset(); const shakeScale = 1; const boardCentreX = layout.board.x + layout.board.width / 2; const boardCentreY = layout.board.y + layout.board.height / 2; ctx.save(); ctx.translate(shake.x * shakeScale, shake.y * shakeScale); ctx.translate(boardCentreX, boardCentreY); ctx.rotate(director.cameraRoll() * Math.PI / 180); ctx.translate(-boardCentreX, -boardCentreY);
      view.draw(ctx, layout, session.state, frame.worldNow, paused ? undefined : pointer.drag ?? keyboard.drag(), demoBoard ? 'board' : demoFaces ? 'faces' : '', gameOverAt, frame.boardNow, frame.realNow, pointer.returning, reduced, renderLoop.hitStopScale, frame.boardDt); const effectStart = performance.now(); director.draw(ctx, layout, frame.boardNow, frame.worldNow, frame.worldDt, reduced, frame.realNow, renderLoop.hitStopScale); effectFrameMs = performance.now() - effectStart; ctx.restore();
      if (paused) { ctx.fillStyle = PALETTE.ui.scrim; ctx.fillRect(0, 0, layout.width, layout.height); }
      if (session.state.adventure && session.state.adventure.movesLeft !== lastAdventureMoves) { lastAdventureMoves = session.state.adventure.movesLeft; adventureMovesChangedAt = frame.realNow; }
      shownScore = drawHud(ctx, layout, session.state, session.best, frame.realNow, shownScore, comboLostAt, activeChallenge?.score, candyFlameUntil, candyFlameFlavour, reduced, scoreAnimFrom, scoreAnimStart, scoreAnimDuration, newBestAt, flameBreakAt, comboPulseAt, scoreSparkleAt, scoreAnimPoints, adventureMovesChangedAt);
      if (goalCrossingAt < 0 && goalCrossingTarget >= 0 && shownScore >= goalCrossingTarget) { goalCrossingAt = frame.realNow; goalCrossingWorldAt = frame.worldNow; if (!goalCrossingCuePlayed) { sfx.coinTick({ count: 1, gainDb: -6 }); vibrate('goal', save.settings.haptics); goalCrossingCuePlayed = true; } }
      const holdGoalFeedback = debug && query.get('demo') === 'target-hit' && query.get('hold') !== '0';
      drawGoalStrip(ctx, layout, session.state, shownScore, frame.realNow, { target: goalCrossingTarget, coins: goalCrossingCoins, at: goalCrossingAt, worldAt: goalCrossingWorldAt, hold: holdGoalFeedback }, miniDoneAt, miniDoneWorldAt, frame.worldNow, reduced);
      ctx.save(); ctx.translate(shake.x * shakeScale, shake.y * shakeScale); view.drawHeld(ctx); ctx.restore();
      if (tutorialActive && tutorialStep < 4 && !tutorialTouched) { const target = tutorialStep === 1 ? { row: 6, col: 6, width: 2 } : tutorialStep === 2 ? { row: 6, col: 3, width: 1 } : { row: 4, col: 6, width: 2 }; const cells = tutorialStep === 2 ? [[0, 0], [1, 0]] as const : [[0, 0], [0, 1]] as const; const hand = tutorialHandPoints(layout.board, layout.tray, layout.cellSize, target.row, target.col, target.width); drawGhostHand(ctx, elapsedMs, hand.from, hand.to, layout.cellSize, cells); }
      if (debug && dbg && query.get('overlay') !== '0') {
        const adventure = session.state.adventure; const levelDef = adventure && loadedAdventureLevels?.[adventure.level - 1];
        const advLine = adventure && levelDef ? dbg.adventureDebugLine(adventure.level, levelDef.s, levelDef.wins, adventure.goals.reduce((sum, goal) => sum + goal.progress, 0), adventure.goals.reduce((sum, goal) => sum + goal.target, 0)) : '';
        dbg.drawDebug(ctx, layout, surface.dpr, dtMs, surface, effectFrameMs, audioDebugLine(), advLine);
      }
    }
    updateTutorial(elapsedMs);
    updateOverlay();
    pausedFrameDrawn = frozenPause;
    }, (elapsed) => { surface.reportFrame(currentFrame?.realDt ?? elapsed); if (autoplay && router.current === 'play' && !paused && session.state.status === 'rescueOffer') { if (rescueOfferAt < 0) rescueOfferAt = renderElapsed; if (renderElapsed - rescueOfferAt >= 600) { rescueOfferAt = -1; apply({ type: 'useRescue' }); } } else if (session.state.status !== 'rescueOffer') rescueOfferAt = -1; if (autoplay && router.current === 'play' && !paused && session.state.status === 'playing' && renderElapsed >= autoplayAt) { autoplayAt = renderElapsed + autoplayInterval; enableAudio(); const move = demoMega && session.state.moves === 0 ? { slot: 0 as const, row: 3, col: 3 } : botRng && dbg ? dbg.chooseBotMove(session.state, botRng) : undefined; if (move) apply({ type: 'place', slot: move.slot, row: move.row, col: move.col }); } });

  function apply(action: Action): void {
    if (action.type === 'place') dbg?.clearAudioTrace();
    const hadLayoutKey = layoutKey();
    if (action.type === 'booster' && action.id === 'shuffle') pointer.cancel();
    if (action.type === 'place' && !shouldReduceMotion(save.settings.reducedMotion, devicePrefersReducedMotion())) renderLoop.requestSlowMo(renderLoop.timeScale, 0, 0, 60);
    const filledBeforeResolve = action.type === 'place' ? session.state.board.filter((cell) => cell > 0).length + (PIECES[session.state.tray[action.slot]?.defId ?? -1]?.cells.length ?? 0) : 0;
    const bestComboBefore = session.state.bestCombo; const scoreBefore = session.state.score; const pendingScoreFrom = shownScore; const events = action.type === 'place' ? dispatchImmediately(() => renderLoop.endNow(), () => session.dispatch(action)) : session.dispatch(action); const scoreDelta = session.state.score - scoreBefore; const resolvedState = session.state; if (events.some((event) => event.type === 'cleared' || event.type === 'popped' || event.type === 'allClear' || event.type === 'gameOver')) live.textContent = `${S.score} ${formatNumber(session.state.score)}${adventureResultLabel(session.state) ? ` · ${adventureResultLabel(session.state)}` : session.state.status === 'over' && session.state.mode !== 'zen' ? ` · ${S.noRoom}` : ''}`; if (action.type === 'place' && tutorialActive && resolvedState.mode === 'tutorial' && events.some((event) => event.type === 'placed')) advanceTutorial(); if (action.type === 'place' && filledBeforeResolve >= 52 && events.some((event) => event.type === 'cleared')) closeCall = true; runEvents.push(...events);
    updateCanvasAria(); const missionProgress = addMissionProgress(save, resolvedState, events); save = missionProgress.save; for (const mission of missionProgress.done) toast.show(S.missionDoneToast(S.missionText(mission.id)), 'gold');
    if (events.some((event) => event.type === 'boosterUsed')) vibrate('booster', save.settings.haptics);
    boosterBar.update(session.state, layout);
    const crossings = events.filter((event) => event.type === 'targetReached'); if (crossings.length) { const last = crossings[crossings.length - 1]!; if (last.type === 'targetReached') { goalCrossingTarget = last.target; goalCrossingCoins = crossings.length * 5; goalCrossingAt = -1; goalCrossingWorldAt = -1; goalCrossingCuePlayed = false; } }
    if (events.some((event) => event.type === 'miniDone')) { miniDoneAt = renderElapsed; miniDoneWorldAt = currentFrame.worldNow; sfx.chime({ gainDb: -14 }); vibrate('goal', save.settings.haptics); }
    if (hadLayoutKey !== layoutKey()) resize();
    // spec-note: Keep the pill short; the full mini-goal text appears as a toast on the run's first move.
    if (action.type === 'place' && session.state.moves === 1 && session.state.goals) toast.show(S.miniToast(S.miniText(session.state.goals.mini.id, session.state.goals.mini.flavour)));
    const reduced = shouldReduceMotion(save.settings.reducedMotion, devicePrefersReducedMotion());
    if (events.length) { const passedBest = runBest > 0 && scoreBefore <= runBest && session.state.score > runBest; const placedForLand = events.find((event) => event.type === 'placed'); const lineCountNow = events.reduce((sum, event) => sum + (event.type === 'cleared' ? event.rows.length + event.cols.length : 0), 0); const popSizeNow = events.reduce((size, event) => event.type === 'popped' ? Math.max(size, ...event.gloops.map((gloop) => gloop.size)) : size, 0); const discoveries = detectFirsts(events, save.firsts); const moment = firstMomentInfo(discoveries); if (scoreDelta > 0 && action.type === 'place') { scoreAnimFrom = pendingScoreFrom; scoreAnimStart = Number.POSITIVE_INFINITY; const scoreEvent = events.find((event) => event.type === 'scored'); scoreAnimPoints = scoreEvent?.type === 'scored' ? scoreEvent.points : scoreDelta; scoreAnimDuration = Math.min(600, 150 + scoreAnimPoints / 10); } const startScoreCountUp = (): void => { if (scoreDelta <= 0) return; scoreAnimFrom = pendingScoreFrom; scoreAnimStart = renderElapsed; const scoreEvent = events.find((event) => event.type === 'scored'); scoreAnimPoints = scoreEvent?.type === 'scored' ? scoreEvent.points : scoreDelta; scoreAnimDuration = Math.min(600, 150 + scoreAnimPoints / 10); if (scoreAnimPoints >= 1000) scoreSparkleAt = scoreAnimStart + scoreAnimDuration; }; const audioPlan = planMove(events, { combo: session.state.combo, newBest: passedBest }); playGameEvents(events.filter((event) => event.type === 'dealt' || event.type === 'stuck' || event.type === 'rescued' || event.type === 'gameOver' || event.type === 'zenShake'), { combo: session.state.combo }); director.receive(events, currentFrame.boardNow, reduced, session.state, layout, currentFrame.worldNow, (at, duration) => renderLoop.scheduleHitStop(at, duration), () => { onLand(audioPlan); if (placedForLand?.type === 'placed') vibrate('place', save.settings.haptics); if (lineCountNow === 0 && popSizeNow === 0) startScoreCountUp(); if (lineCountNow === 0 && popSizeNow === 0 && passedBest) { director.banner(S.newBest, currentFrame.worldNow, 0, 0, 40); triggerSlowMo(reduced); } }, () => { onImpact(audioPlan); if (scoreDelta > 0) startScoreCountUp(); const lineEvent: Parameters<typeof vibrate>[0] = lineCountNow >= 4 ? 'line4' : lineCountNow === 3 ? 'line3' : lineCountNow === 2 ? 'line2' : 'line1'; const tier = session.state.combo >= 12 ? 4 : session.state.combo >= 8 ? 3 : session.state.combo >= 5 ? 2 : session.state.combo >= 3 ? 1 : 0; if (lineCountNow > 0) vibrate(lineEvent, save.settings.haptics, addComboTicks(hapticPattern(lineEvent), tier)); if (passedBest) { director.banner(S.newBest, currentFrame.worldNow, 0, 0, 40); triggerSlowMo(reduced); } }, moment.text, moment.coins, currentFrame.realNow, (popTier) => { onPopFirst(audioPlan, popTier); vibrate(popTier, save.settings.haptics); }, (kind) => { onClimax(audioPlan, kind); if (kind === 'huge') vibrate('huge', save.settings.haptics, [20]); else if (kind === 'mega') { vibrate('mega', save.settings.haptics, [20, 50, 20, 50, 20]); triggerSlowMo(reduced); } else { vibrate('allClear', save.settings.haptics); triggerSlowMo(reduced); } }, pointer.placementOrigin, (order, popTier, last) => onBurst(audioPlan, order, popTier, last)); view.receive(events, currentFrame.boardNow, session.state, currentFrame.worldNow, pointer.placementOrigin, reduced, layout); pointer.placementOrigin = undefined; if (action.type === 'place' && events.some((event) => event.type === 'stuck')) { vibrate('stuck', save.settings.haptics); if (!reduced) renderLoop.requestSlowMo(0.4, 60, 240, 150); }
      const scored = events.find((event) => event.type === 'scored'); if (scored?.type === 'scored' && scored.points >= 2000) candyFlameUntil = renderElapsed + 1500;
      if (!newBestShown && runBest > 0 && scoreBefore <= runBest && session.state.score > runBest) { newBestShown = true; newBestAt = renderElapsed; }
      const clearedForFlame = events.find((event) => event.type === 'cleared'); if (clearedForFlame?.type === 'cleared') candyFlameFlavour = [...clearedForFlame.flavoursByCell].reverse().find((value) => value >= 1 && value <= 7) ?? candyFlameFlavour; // Sugar cubes (8, 9) have no flavour.
      const poppedGroup = events.find((event) => event.type === 'popped')?.type === 'popped' ? events.find((event) => event.type === 'popped') : undefined;
      if (poppedGroup?.type === 'popped' && poppedGroup.gloops.length) candyFlameFlavour = poppedGroup.gloops[poppedGroup.gloops.length - 1]!.flavour;
      if (events.some((event) => event.type === 'cleared')) background.react(events.some((event) => event.type === 'allClear') ? 'allClear' : poppedGroup?.type === 'popped' && poppedGroup.gloops.some((gloop) => gloop.size >= 24) ? 'mega' : poppedGroup?.type === 'popped' && poppedGroup.gloops.some((gloop) => gloop.size >= 15) ? 'huge' : poppedGroup?.type === 'popped' && poppedGroup.gloops.some((gloop) => gloop.size >= 8) ? 'big' : session.state.combo >= 12 ? 'tier4' : session.state.combo >= 5 ? 'combo' : 'clear', renderElapsed, candyFlameFlavour);
      for (const event of events) if (event.type === 'stageUp') toast.show([S.stage2, S.stage3, S.stage4, S.stage5, S.stage6][event.stage - 2] ?? S.stage6);
      if (events.some((event) => event.type === 'gameOver')) background.react('gameOver', renderElapsed);
      for (const discovery of discoveries) { save.firsts[discovery.key] = true; save.profile.coins += discovery.coins; save.profile.coinsEarned += discovery.coins; discoveryCoins += discovery.coins; }
      // spec-note: simultaneous firsts share the strongest centre-stack label; all earned coin bonuses stay in its coin row.
    }
    if (activeChallenge && (session.state.mode === 'classic' || session.state.mode === 'expert') && scoreBefore <= activeChallenge.score && session.state.score > activeChallenge.score) { challengeBeaten = true; toast.show(S.youBeatFriend); director.banner(S.youBeatFriend, currentFrame.worldNow, 0, 0, 40); }
    save = addWeeklyProgress(save, resolvedState, events, weekIndexFromMs(Date.now()), bestComboBefore); const starsBefore = save.profile.stars; const weekly = claimWeeklyReward(save);
    if (weekly.save !== save) { save = weekly.save; toast.show(S.weeklyDone); if (weekly.levels.length) sfx.levelUp(); announceProgress(weekly.levels, weekly.unlocked, starsBefore); }
    for (const event of events) if (event.type === 'popped') save.achievements.bigPopCount = (save.achievements.bigPopCount ?? 0) + event.gloops.filter((gloop) => gloop.size >= 8).length;
    checkLiveAchievements();
    for (const event of events) { if (event.type === 'comboLost' && event.combo >= 2) { comboLostAt = renderElapsed; flameBreakAt = renderElapsed; audioComboLostAt = performance.now() / 1000; } if (event.type === 'comboUp') comboPulseAt = renderElapsed; }
    paused = false; setAudioPaused(false); ui.hide(); persist(false);
    if (session.state.status === 'over') { if (gameOverAt < 0) gameOverAt = renderElapsed; if (session.state.adventure) finishAdventure(); else finishRun(); }
  }
  function skipTutorial(): void { if (!tutorialActive) return; tutorialActive = false; tutorialBubble.element.remove(); save = dbg?.markTutorialSkipped(save) ?? { ...save, tutorialDone: true, ui: { ...save.ui, seenTips: save.ui.seenTips.filter((tip) => tip !== 'tutorialStep4Pending') } }; save.inProgress = null; start('classic'); persist(true); }
  function updateTutorial(elapsed: number): void {
    if (!tutorialBubble.element.isConnected) return;
    if (!tutorialActive) { if (tutorialBubbleText === S.tutorialEnd && tutorialBubbleUntil >= 0 && elapsed >= tutorialBubbleUntil) { tutorialBubbleText = ''; tutorialBubble.setText(''); tutorialBubble.element.remove(); } return; }
    if (tutorialBubbleUntil >= 0 && elapsed < tutorialBubbleUntil) return;
    const text = tutorialStep === 1 && elapsed < 300 ? '' : tutorialStep === 1 ? S.tutorialStep1 : tutorialStep === 2 ? S.tutorialStep2 : tutorialStep === 3 ? S.tutorialStep3 : activeChallenge ? S.tutorialChallenge(activeChallenge.score) : S.tutorialStep4;
    if (tutorialStep === 4 && session.state.moves >= 2) { tutorialBubbleText = ''; tutorialBubble.setText(''); if (session.state.moves >= 3) { tutorialActive = false; save.tutorialDone = true; save.ui.seenTips = save.ui.seenTips.filter((tip) => tip !== 'tutorialStep4Pending'); if (!save.ui.seenTips.includes('tutorialTipPending')) save.ui.seenTips.push('tutorialTipPending'); tutorialBubbleText = S.tutorialEnd; tutorialBubble.setText(tutorialBubbleText); tutorialBubbleUntil = elapsed + 2000; persist(true); } return; }
    if (tutorialBubbleText !== text) { tutorialBubbleText = text; tutorialBubble.setText(text); }
    tutorialBubble.place(layout.tray.y, layout.tray.x + layout.tray.width / 2, layout.board.y, layout.board.y + layout.board.height);
  }
  function advanceTutorial(): void {
    const current = session.state;
    if (tutorialStep <= 3) {
      const feedback = tutorialStep === 1 ? S.tutorialClear : tutorialStep === 2 ? S.tutorialTwo : S.tutorialBig;
      if (tutorialStep < 3) { const next = tutorialGame((tutorialStep + 1) as 2 | 3); next.score = current.score; next.stats = { ...current.stats }; next.linesCleared = current.linesCleared; next.bestCombo = current.bestCombo; next.combo = current.combo; next.fuse = current.fuse; session.replace(next); tutorialStep += 1; tutorialBubbleUntil = renderElapsed + 1200; tutorialBubbleText = feedback; tutorialBubble.setText(feedback); }
      else { const next = newGame('classic', 'tutorial/first-run').state; next.score = current.score; next.stats = { ...current.stats }; next.linesCleared = current.linesCleared; next.bestCombo = current.bestCombo; next.combo = current.combo; next.fuse = current.fuse; next.moves = 0; session.replace(next); tutorialStep = 4; tutorialBubbleUntil = -1; if (!save.ui.seenTips.includes('tutorialStep4Pending')) save.ui.seenTips.push('tutorialStep4Pending'); tutorialBubbleText = activeChallenge ? S.tutorialChallenge(activeChallenge.score) : S.tutorialStep4; tutorialBubble.setText(tutorialBubbleText); }
      tutorialTouched = false; persist(true); return;
    }
  }
  function start(mode: ModeId, practiceDay?: string): void {
    // spec-note: An unfinished tutorial is the Classic run of a new player, so Classic continues it, or begins it again if another mode took its save slot.
    const matches = (run: GameState | null): boolean => run !== null && (run.mode === mode || (mode === 'classic' && run.mode === 'tutorial' && !save.tutorialDone));
    const dailyKey = practiceDay ?? dayKeyFromMs(Date.now()); const resumable = (run: GameState | null): GameState | null => mode === 'daily' ? dailyRunToResume(run, save.daily.records, dailyKey) : matches(run) ? run : null;
    const resume = session.state.status === 'playing' && resumable(session.state) !== null;
    if (!resume) { save = switchEndlessRun(save, mode); const savedForMode = resumable(mode === 'daily' ? save.dailyInProgress : save.inProgress) ?? (mode === 'classic' && !save.tutorialDone && (!debug || runDebugTutorial) ? tutorialGame(1) : null); runBest = bestFor(save, mode); session = createSession({ state: savedForMode, best: runBest, mode, goals: save.tutorialDone || debug, dailyKey }); resetRun(); updateCanvasAria(); resize(); }
    else if (pauseStartedAt > 0) { runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; }
    paused = false; setAudioPaused(false); if (audioStarted) startMusic(); ui.hide(); router.open('play'); persist(false);
  }
  async function showAdventureCard(level: number, fromMap: boolean): Promise<void> {
    // spec-note: The start card stays above the map route; Next level uses the same card above the finished board.
    // spec-note: The card owns one history entry, marked adventureCard. From the map it is pushed; after a finished level it reuses the result entry, so closing or playing never leaves a stray entry.
    await withLevels(({ LEVELS, createLevelCard }) => { const def = LEVELS[level - 1]; if (!def) return;
    cardClosing = false; const entry = { gloopScreen: router.current, adventureCard: true, fromMap };
    if (fromMap) history.pushState(entry, ''); else history.replaceState(entry, '');
    const attempt = dropStaleAdventureAttempt(save, def).save.adventure.inProgress;
    const card = createLevelCard(def, { play: (selection, assist) => { if (adventureCardState()) router.replace('play'); void toAdventure(level, selection, assist); }, back: closeAdventureCard, bought: (name, nextSave) => { save = nextSave; toast.show(S.boosterBought(name), 'coin'); saveNow(save); sfx.coinTick({ count: 3 }); } }, { save, streak: save.adventure.winStreak, lossRun: save.adventure.levels[String(level)]?.lossRun ?? 0, pausedMoves: attempt?.adventure?.level === level ? attempt.adventure.movesLeft : undefined });
    homeHost.querySelector('.adventure-modal-shade')?.remove(); if (fromMap) { homeHost.append(card); const footer = homeHost.querySelector<HTMLElement>('.adventure-footer-bar'); if (footer) footer.style.visibility = 'hidden'; } else homeHost.replaceChildren(card);
    });
  }
  function adventureCardState(): { fromMap: boolean } | undefined { const state = history.state as { adventureCard?: boolean; fromMap?: boolean } | null; return state?.adventureCard ? { fromMap: state.fromMap === true } : undefined; }
  // spec-note: Closing a map card pops its entry; popstate re-renders the map and removes the card. A card from a finished level replaces its own entry instead.
  // ponytail: cardClosing is one flag, reset when the next card opens; a double tap cannot pop two entries.
  let cardClosing = false;
  function closeAdventureCard(): void { if (cardClosing || !adventureCardState()) return; cardClosing = true; if (adventureCardState()?.fromMap) history.back(); else router.replace('adventure'); }
  function toAdventure(level: number, selection: BoosterSelection = {}, assist = false): void {
    recordPendingAdventureResult(session.state, adventureRecorded, finishAdventure);
    const begin = (levels: NonNullable<typeof loadedAdventureLevels>): void => {
    const def = levels[level - 1]; if (!def) return;
    const stale = dropStaleAdventureAttempt(save, def);
    if (stale.dropped) {
      save = stale.save;
      saveNow(save);
    }
    if (save.adventure.inProgress?.adventure && save.adventure.inProgress.adventure.level !== level) save = returnUnused(save, save.adventure.inProgress);
    const prior = save.adventure.levels[String(level)];
    const resumed = save.adventure.inProgress?.adventure?.level === level ? save.adventure.inProgress : null;
    const armed = resumed ? { save, bonusMoves: 0, armed: { shuffle: 0, pop: 0 }, freeShuffle: false } : armBoosters(save, selection, save.adventure.winStreak, level); save = armed.save;
    if (!resumed && level === save.adventure.frontier && save.adventure.winStreak > 0 && !save.ui.seenTips.includes('adventureStreakBonus')) save.ui.seenTips.push('adventureStreakBonus');
    const assistMoves = !resumed && assist && assistAvailable(save, level) ? 5 : 0;
    const built = resumed ? null : newAdventureGame(def, { bonusMoves: armed.bonusMoves + assistMoves, boosters: armed.armed, freeShuffle: armed.freeShuffle });
    session = createSession({ state: resumed ?? built!.state, best: 0, mode: 'adventure', goals: false });
    save.adventure.inProgress = session.state; adventureRecorded = false; adventureReward = { xp: 0, coins: 0, progress: 0, progressMax: 0 };
    runBest = 0; resetRun(); runEvents = built ? [...built.events] : []; lastAdventureMoves = session.state.adventure?.movesLeft ?? -1; updateCanvasAria(); resize();
    if (prior) save.adventure.levels[String(level)] = prior;
    homeHost.replaceChildren(); router.open('play'); ui.hide(); persist(true);
    };
    if (loadedAdventureLevels) begin(loadedAdventureLevels);
    else void withLevels(({ LEVELS }) => begin(LEVELS));
  }
  function finishAdventure(): void {
    if (adventureRecorded || !session.state.adventure?.result) return;
    adventureRecorded = true;
    const outcome = session.state.adventure.result;
    adventureStreakReset = !outcome.won && save.adventure.winStreak > 0 && session.state.adventure.level === save.adventure.frontier;
    save = rollDay(save, dayKeyFromMs(Date.now()));
    save = returnUnused(save, session.state); const starsBefore = save.profile.stars;
    const result = recordLevelResult(save, { level: session.state.adventure.level, won: outcome.won, stars: outcome.stars, score: session.state.score });
    save = result.save; adventureReward = { xp: result.xp, coins: result.coins, ...xpBar(save.profile) }; adventureChapterRewards = { chapterDone: result.chapterDone, chapterAllStars: result.chapterAllStars, chapter: Math.ceil(session.state.adventure.level / 20) }; save.adventure.inProgress = null;
    save.ui.runsFinished += 1;
    save = recordAdventureRunStats(save, session.state, runEvents);
    if (result.chapterDone) toast.show(S.chapterDoneToast(adventureChapterRewards.chapter), 'coin');
    if (result.chapterAllStars) toast.show(S.chapterAllStarsToast(adventureChapterRewards.chapter), 'gold');
    save.stats.timePlayedMs += Math.max(0, Math.floor(performance.now() - runStartedAt));
    if (outcome.won && outcome.stars === 3) sfx.levelBest();
    if (result.levels.length) sfx.levelUp();
    announceProgress(result.levels, result.unlocked, starsBefore);
    if (result.firstWin && save.profile.level >= 2) { const before = save.owned.modes.includes('adventure'); save = unlockAdventure(save); if (!before) { toast.show(S.unlocked(S.adventure)); toast.show(S.adventureGift); } }
    const adventureAchievements = grantAchievements(save); save = adventureAchievements.save;
    for (const achievement of adventureAchievements.unlocked) toast.show(S.achievementUnlock(S.achievementName(achievement.id), achievement.coins));
    if (adventureAchievements.unlocked.length) sfx.achievement();
    saveNow(save);
  }
  // spec-note: Restart used to drop the whole run, new best score included. A real run is banked first, exactly like a run that ended;
  // under 10 pieces it is still dropped, so quick restarts can't farm the base reward.
  const BANKED_PLACEMENTS = 10;
  /** Ends the run on the board early, with everything a run that ended by itself gets. */
  function bankRun(): void {
    if (session.state.status === 'over' || session.state.mode === 'tutorial' || session.state.mode === 'adventure' || session.state.stats.placements < BANKED_PLACEMENTS) return;
    if (pauseStartedAt > 0) runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; finishRun();
    const missions = addMissionProgress(save, session.state, [{ type: 'gameOver', reason: 'endRun' }]); save = missions.save; saveNow(save);
    toast.show(S.rewardRow(runReward.xp, runReward.coins), 'coin'); for (const mission of missions.done) toast.show(S.missionDoneToast(S.missionText(mission.id)), 'gold');
  }
  /** Level, unlock and Star toasts. spec-note: a Star has no toast text in §16, so it reuses the level chip text from §14.1 ("Lv 50 ★3"). */
  function announceProgress(levels: readonly number[], unlocked: readonly string[], starsBefore: number): void {
    for (const level of levels) toast.show(S.levelUp(level));
    for (const item of unlocked) { toast.show(S.unlocked(item)); if (item === 'Adventure') toast.show(S.adventureGift); }
    if (save.profile.stars > starsBefore) toast.show(S.level(save.profile.level, save.profile.stars), 'gold');
  }
  function restart(): void { bankRun(); if (challengeBeaten) { activeChallenge = null; challengeBeaten = false; } runBest = bestFor(save, session.state.mode); const { mode, daily } = session.state; session = createSession({ state: mode === 'tutorial' ? tutorialGame(1) : null, best: runBest, mode, goals: save.tutorialDone || debug, dailyKey: daily && save.daily.records[daily.dayKey] ? daily.dayKey : undefined }); resetRun(); updateCanvasAria(); resize(); ui.hide(); pointer.cancel(); persist(false); }
  function resetRun(): void { renderLoop.resetEffects(); director.reset(); runStartedAt = performance.now(); runEvents = []; closeCall = false; pauseStartedAt = 0; shownScore = session.state.score; scoreAnimFrom = shownScore; /* A saved run comes back with its score; only points earned now count up. */ scoreAnimStart = renderElapsed; scoreAnimDuration = 600; newBestAt = -1; flameBreakAt = -1; comboPulseAt = -1; scoreSparkleAt = -1; shownStatus = ''; runRecorded = false; comboLostAt = -1; gameOverAt = -1; newBestShown = false; discoveryCoins = 0; paused = false; pauseLayer = 'none'; countedDailyThisRun = false; pointer.cancel(); syncTutorial(); }
  function boardActive(): boolean { return router.current === 'play' && !paused && session.state.status === 'playing'; }
  /** Tutorial guidance belongs to the run on the board, so switching modes hides it and coming back shows the right step. */
  function syncTutorial(): void {
    const scripted = session.state.mode === 'tutorial';
    tutorialActive = scripted || (session.state.mode === 'classic' && !save.tutorialDone && save.ui.seenTips.includes('tutorialStep4Pending'));
    tutorialStep = !tutorialActive ? 0 : scripted ? Math.min(3, session.state.traysDealt) : 4; tutorialTouched = false; tutorialBubbleText = ''; tutorialBubbleUntil = -1; tutorialBubble.setText('');
    if (!tutorialActive) tutorialBubble.element.remove(); else if (!tutorialBubble.element.isConnected) uiRoot?.append(tutorialBubble.element);
  }
  /** Runs on load and when the UTC day changes while the app is open or in the background (design §11, §24.3). */
  function startDay(today: string): void {
    const changed = today !== activeDay; activeDay = today; if (debug) return;
    save = rollDay(save, today); const streak = settleStreak(save, today); save = streak.save;
    if (streak.freezeUsed > 0) toast.show(S.freezeSaved(save.streak.current)); else if (streak.endedAt > 0) toast.show(S.streakEnded(streak.endedAt));
    if (!changed) return;
    homeHost.querySelector('.daily-next')?.remove(); // The next daily is already open.
    if (session.state.mode === 'daily' && session.state.status === 'playing' && !dailyRunToResume(session.state, save.daily.records, today) && session.state.moves === 0) {
      const wasPaused = paused; session = createSession({ best: runBest, mode: 'daily' }); resetRun(); updateCanvasAria(); save.dailyInProgress = session.state; if (wasPaused && router.current === 'play') showPause();
    }
    saveNow(save); if (router.current === 'home') renderScreen('home');
  }
  function tickDailyCountdown(): void {
    if (router.current === 'home') tickHomeCountdown(homeHost, Date.now());
    if (router.current !== 'dailyResult') return; const node = homeHost.querySelector('.daily-next'); if (!node) return;
    const label = S.nextDaily(countdownClock()); if (node.textContent !== label) node.textContent = label;
  }
  async function withLevels(action: (bundle: AdventureBundle) => void): Promise<void> { const bundle = await import('../ui/adventureBundle'); loadedAdventureLevels = bundle.LEVELS; action(bundle); }
  function shareCard(data: ShareCardData, filename: string): void { ignoreRejection(import('../render/shareCard').then(({ renderShareCard }) => { renderShareCard(data).toBlob((blob) => { if (blob) ignoreRejection(shareImage(blob, filename)); }); })); }
  function pauseToHome(): void { paused = true; pauseLayer = 'none'; if (pauseStartedAt === 0) pauseStartedAt = performance.now(); ui.hide(); router.open('home'); persist(true); }
  function showPause(): void {
    if (router.current !== 'play' || session.state.status !== 'playing') return;
    pointer.cancel(); // spec-note: a piece dragged when the menu opens is dropped back to the tray, since pointerup is ignored while paused.
    paused = true; pauseLayer = 'menu'; setAudioPaused(true); if (pauseStartedAt === 0) pauseStartedAt = performance.now(); persist(true); const mode = session.state.mode; const label = mode === 'daily' || mode === 'adventure' ? S.giveUp : mode === 'zen' ? S.endRun : S.restart;
    resumePausedRun = () => { if (pauseStartedAt > 0) runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; paused = false; pauseLayer = 'none'; setAudioPaused(false); ui.hide(); };
    ui.showPause(resumePausedRun, () => {
      pauseLayer = 'confirmation';
      // spec-note: Ending a Daily or Zen run before its first piece records nothing (§10.1), so it just goes Home, without the "counts as your daily" confirm or an end panel.
      if ((mode === 'daily' || mode === 'zen') && session.state.stats.placements === 0) { pauseToHome(); return; }
      const practice = mode === 'daily' && Boolean(save.daily.records[session.state.daily?.dayKey ?? '']);
      if (mode === 'daily' && !practice) ui.showDailyGiveUpConfirm(() => { if (pauseStartedAt > 0) runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; paused = false; pauseLayer = 'none'; apply({ type: 'endRun' }); }, () => showPause());
      else if (mode === 'adventure') ui.showAdventureGiveUpConfirm(() => { if (pauseStartedAt > 0) runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; paused = false; pauseLayer = 'none'; apply({ type: 'endRun' }); }, () => showPause());
      else if (mode === 'zen' || practice) { if (pauseStartedAt > 0) runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; apply({ type: 'endRun' }); }
      else if (session.state.score > 0) ui.showRestartConfirm(() => restart(), () => showPause()); else restart();
    }, pauseToHome, () => { pauseLayer = 'none'; settingsFromPause = session; ui.hide(); router.open('settings'); }, label);
  }
  function goHome(): void {
    if (router.current !== 'play') return;
    if (session.state.status === 'playing') { paused = true; setAudioPaused(true); if (pauseStartedAt === 0) pauseStartedAt = performance.now(); persist(true); }
    ui.hide(); router.open('home');
  }
  function checkLiveAchievements(): void {
    const projected = structuredClone(save); projected.stats.linesCleared += session.state.linesCleared; projected.stats.extraCellsPopped += session.state.stats.pops; projected.stats.allClears += session.state.stats.allClears;
    const result = grantAchievements(projected, { mode: session.state.mode, score: session.state.score, rescueUsed: session.state.rescue.used, closeCall, rescuedLine: session.state.mode !== 'adventure' && rescueClearWithinThree(runEvents), events: runEvents, friendBeaten: challengeBeaten });
    if (!result.unlocked.length) return;
    save.achievements = result.save.achievements; save.profile.coins = result.save.profile.coins; save.profile.coinsEarned = result.save.profile.coinsEarned; saveNow(save);
    for (const achievement of result.unlocked) toast.show(S.achievementUnlock(S.achievementName(achievement.id), achievement.coins));
    if (result.unlocked.length) sfx.achievement();
  }
  function finishRun(): void {
    if (runRecorded) return; runRecorded = true;
    const completed = session.state; const todayKey = dayKeyFromMs(Date.now()); const runDayKey = completed.daily?.dayKey ?? todayKey;
    save = rollDay(save, todayKey);
    const countedDaily = completed.mode === 'daily' && completed.moves > 0 && !save.daily.records[runDayKey];
    if (completed.stats.placements === 0) {
      // spec-note: Ending a run before its first piece is not a run: no run count, XP or coins (design §14 gives a base reward to any run).
      if (completed.mode === 'daily') save.dailyInProgress = null; else save.inProgress = null;
      runReward = { xp: 0, coins: 0, ...xpBar(save.profile), level: undefined };
      saveNow(save); return;
    }
    const starsBefore = save.profile.stars; save = recordRun(save, completed, countedDaily); save.stats.boostersUsed += runEvents.filter((event) => event.type === 'boosterUsed').length;
    save.stats.timePlayedMs += Math.max(0, Math.floor(performance.now() - runStartedAt)); const reward = rewardsForRun(save, summarizeRun(completed, runEvents), countedDaily); save = reward.save;
    if (countedDaily) {
      countedDailyThisRun = true;
      save = recordDaily(save, completed, runDayKey); const streakUpdate = updateStreak(save, runDayKey); save = streakUpdate.save; freezeEarned = streakUpdate.freezeEarned; // A freeze already spent on load still kept this streak alive, so the result screen says so.
      save.daily.records[runDayKey]!.freezeUsed = streakUpdate.freezeUsed || Number(save.streak.frozenDays.includes(dayKeyFromMs(Date.parse(runDayKey) - 86_400_000)));
      if (streakUpdate.freezeUsed > 0) toast.show(S.freezeSaved(save.streak.current)); else if (streakUpdate.endedAt > 0) toast.show(S.streakEnded(streakUpdate.endedAt));
      if (streakMilestone(save.streak.current) && !shouldReduceMotion(save.settings.reducedMotion, devicePrefersReducedMotion())) renderLoop.scheduleHitStop(currentFrame.boardNow, 70);
    }
    // spec-note: Finishing a run clears only its own saved slot. Finishing a Daily used to wipe the saved Classic run too (and starting an Adventure level did the same), so a Classic run could vanish when another mode ended.
    if (completed.mode === 'daily') save.dailyInProgress = null; else if (!completed.adventure) save.inProgress = null; controlsHint.hidden = save.ui.runsFinished >= 3;
    if (save.ui.seenTips.includes('tutorialTipPending')) { save.ui.seenTips = save.ui.seenTips.filter((tip) => tip !== 'tutorialTipPending'); tutorialTipForGameOver = true; }
    const achievementResult = grantAchievements(save, { mode: completed.mode, score: completed.score, rescueUsed: completed.rescue.used, closeCall, rescuedLine: session.state.mode !== 'adventure' && rescueClearWithinThree(runEvents), events: runEvents, friendBeaten: challengeBeaten }); save = achievementResult.save;
    const lastLevel = reward.levels[reward.levels.length - 1]; runReward = { xp: reward.xp, coins: reward.coins, ...xpBar(save.profile), level: lastLevel };
    runReward.coins += discoveryCoins;
    saveNow(save);
    if (lastLevel) sfx.levelUp();
    announceProgress(lastLevel ? [lastLevel] : [], reward.unlocked, starsBefore);
    for (const achievement of achievementResult.unlocked) toast.show(S.achievementUnlock(S.achievementName(achievement.id), achievement.coins));
    if (achievementResult.unlocked.length) sfx.achievement();
    if (runReward.coins > 0) sfx.coinTick({ count: Math.min(12, runReward.coins) });
  }
  function updateOverlay(): void {
    if (router.current !== 'play') return;
    const status = session.state.status; const endDelay = session.state.adventure?.result?.won ? 600 : 450; if (status === 'over' && gameOverAt >= 0 && renderElapsed - gameOverAt < endDelay) return; if (status === shownStatus) return; shownStatus = status;
    if (status === 'over') {
      if (session.state.adventure?.result) {
        paused = false; ui.hide();
        const nearLines = nearMissMessages(session.state, 0, session.state.stats.biggestPop, session.state.linesCleared).map((item) => {
          if (item.kind === 'stuck') return S.nothingFit(item.amount);
          if (item.kind === 'adventureNeed') { const flavour = item.unit && /^\d+$/.test(item.unit) ? S.flavourName(Number(item.unit)).toLowerCase() : undefined; const kind = item.unit && flavour ? 'F' : item.unit ?? 'L'; return S.adventureNeed(item.amount, S.adventureUnit(kind, item.amount, flavour)); }
          return item.kind === 'piece' ? S.nearPiece(S.shapeName(item.shape ?? 'dot')) : item.kind === 'line' ? S.nearLine(item.lineKind ?? 'row', (item.index ?? 0) + 1) : '';
        }).filter(Boolean);
        const wrap = document.createElement('div'); wrap.className = 'adventure-modal-shade adventure-result-shade';
        void import('../ui/adventureBundle').catch(() => { shownStatus = ''; return undefined; }).then((bundle) => { if (!bundle) return; const { createLevelResultPanel } = bundle;
        if (router.current !== 'play' || session.state.status !== 'over' || !session.state.adventure?.result) return;
        // spec-note: The result owns one history entry, which Map and Next level replace. Going back from there reaches the finished level's own entry, and renderScreen sends that Home, so back can't loop between the map and the result.
        history.pushState({ gloopScreen: 'play', adventureResult: true }, '');
        wrap.append(createLevelResultPanel(session.state, adventureReward, {
          next: () => { const nextLevel = session.state.adventure?.level ?? 120; if (nextLevel < 120) void showAdventureCard(nextLevel + 1, false); else router.open('adventure'); },
          replay: () => { homeHost.replaceChildren(); router.replace('play'); void toAdventure(session.state.adventure?.level ?? 1); },
          assistAgain: () => { homeHost.replaceChildren(); router.replace('play'); void toAdventure(session.state.adventure?.level ?? 1, {}, true); },
          map: () => { homeHost.replaceChildren(); router.replace('adventure'); },
        }, nearLines, { winStreak: save.adventure.winStreak, streakReset: adventureStreakReset, assistAvailable: assistAvailable(save, session.state.adventure.level) })); homeHost.append(wrap);
        }); return;
      }
      finishRun();
      // spec-note: A counted Daily goes straight to the existing full result screen, whose Practice, Share, and Home actions satisfy the Daily game-over actions in design §13.3.
      if (countedDailyThisRun) { router.replace('dailyResult'); return; }
      paused = false; const summary = summarizeRun(session.state, runEvents); const challengeMode = session.state.mode === 'classic' || session.state.mode === 'expert';
      const challengeText = (): void => { const flavor = summary.biggestGloop?.flavour ?? 1; const url = `${shareSiteUrl()}/?beat=${session.state.score}&f=${flavourName(flavor as 1 | 2 | 3 | 4 | 5 | 6 | 7)}`; const text = buildChallengeText({ score: session.state.score, biggestPop: session.state.stats.biggestPop, bestCombo: session.state.bestCombo, flavour: flavor as 1 | 2 | 3 | 4 | 5 | 6 | 7 }, session.state.mode === 'expert' ? 'expert' : 'classic', url); ignoreRejection(shareText(text, () => toast.show(S.copied))); };
      const weeklyId = WEEKLY_POOL[((save.weekly.weekIndex % WEEKLY_POOL.length) + WEEKLY_POOL.length) % WEEKLY_POOL.length]!; const weeklyTarget = WEEKLY_TARGETS[weeklyId];
      const nearAchievement = ACHIEVEMENTS.filter((def) => !save.achievements[def.id] && COUNTER_ACHIEVEMENTS.has(def.id)).map((def) => { const progress = achievementProgress(def.id, save); return { remaining: Math.max(0, progress.target - progress.current), target: progress.target, name: S.achievementName(def.id), unit: S.achievementUnit(def.id) }; }).filter((entry) => entry.remaining <= entry.target * 0.2).sort((a, b) => a.remaining - b.remaining)[0];
      const missionNear = (session.state.mode === 'classic' || session.state.mode === 'expert') ? missionNearMiss(save) : null;
      const near = nearMissMessages(session.state, runBest, session.state.stats.biggestPop, session.state.linesCleared, { xpRemaining: save.profile.level < 50 ? totalXpForLevel(save.profile.level + 1) - save.profile.xp : undefined, level: save.profile.level + 1, levelCost: save.profile.level < 50 ? xpToNext(save.profile.level) : undefined, weeklyRemaining: Math.max(0, weeklyTarget - save.weekly.progress), weeklyTarget, achievement: nearAchievement, mission: missionNear ? { remaining: missionNear.remaining, target: missionNear.target, text: S.missionText(missionNear.id) } : undefined });
      const noteLines = near.map((item) => item.kind === 'newBest' ? S.nearNewBest(item.amount) : item.kind === 'bestShort' ? S.nearBestShort(item.amount) : item.kind === 'targetShort' ? S.targetShort(item.amount, item.target ?? 0) : item.kind === 'piece' ? S.nearPiece(S.shapeName(item.shape ?? 'dot')) : item.kind === 'line' ? S.nearLine(item.lineKind ?? 'row', (item.index ?? 0) + 1) : item.kind === 'xp' ? S.nearXp(item.amount, item.level ?? 1) : item.kind === 'weekly' ? S.nearWeekly(item.amount) : item.kind === 'achievement' ? S.nearAchievement(item.amount, item.unit ?? 'more', item.name ?? '') : item.kind === 'mission' ? S.missionNear(item.amount, item.name ?? '') : S.nearFallback(session.state.stats.biggestPop, session.state.linesCleared));
      const challengeNote = activeChallenge && challengeMode ? session.state.score > activeChallenge.score ? S.beatFriendBy(session.state.score - activeChallenge.score) : S.shortOfFriend(activeChallenge.score - session.state.score) : noteLines.join('\n'); const note = tutorialTipForGameOver ? `${challengeNote}${challengeNote ? '\n' : ''}${S.tutorialTip}` : challengeNote; tutorialTipForGameOver = false;
      const classicImage = (): void => shareCard({ title: S.classic, date: '', score: session.state.score, combo: session.state.bestCombo, biggestPop: session.state.stats.biggestPop, lines: session.state.linesCleared, streak: 0, theme: save.equipped.theme as keyof typeof PALETTE.theme, board: session.state.board, biggestGloop: summary.biggestGloop ?? undefined }, `gloop-pop-classic-${session.state.score}.png`);
      setAudioPaused(false);
      const endedBy = runEvents.find((event) => event.type === 'gameOver'); const gameOverTitle = session.state.mode === 'daily' ? endedBy?.type === 'gameOver' && endedBy.reason === 'traysDone' ? S.allTraysPlaced : S.dailyRunDone(session.state.daily?.dayNumber ?? 1) : session.state.mode === 'zen' ? S.runFinished : S.noRoom;
      const missionsReady = save.missions.slots.filter((slot) => !slot.claimed && slot.progress >= (MISSIONS.find((mission) => mission.id === slot.id)?.target ?? Infinity)).length;
      ui.showGameOver(() => restart(), () => { ui.hide(); router.replace('home'); }, session.state.score, session.state.mode === 'zen' ? null : runBest, S.gameOverFallback(session.state.stats.biggestPop, session.state.linesCleared), runReward, summary, challengeMode ? challengeText : undefined, challengeMode ? classicImage : undefined, note, gameOverTitle, session.state.mode === 'daily' ? () => router.open('dailyResult') : undefined, { targetsHit: session.state.goals?.targetsHit ?? 0, miniDone: session.state.goals?.mini.done ?? false, missionsReady });
    } else if (status === 'rescueOffer') ui.showRescue(() => apply({ type: 'useRescue' }), () => apply({ type: 'declineRescue' }));
    else if (!paused) ui.hide();
  }
  function persist(immediate: boolean): void {
    if (router.current === 'play' && session.state.status !== 'over') {
      if (session.state.mode === 'daily') save.dailyInProgress = session.state; else if (session.state.adventure) save.adventure.inProgress = session.state; else save.inProgress = session.state;
    }
    const writeLater = (): void => saveNow(save);
    window.clearTimeout(saveTimer); if (immediate) writeLater(); else saveTimer = window.setTimeout(writeLater, 300);
  }
  function updateCanvasAria(): void {
    const adventure = session.state.adventure;
    if (adventure) { const goals = adventure.goals.map((goal) => S.goalAria(S.adventureGoalText(goal.kind, goal.target, goal.flavour ? S.flavourName(goal.flavour).toLowerCase() : undefined), goal.progress, goal.target)).join('. '); gameCanvas.setAttribute('aria-label', `${S.logo}. ${S.levelText(adventure.level)}. ${formatNumber(adventure.movesLeft)} ${S.movesLeft}. ${goals}`); return; }
    const goals = session.state.goals;
    if (!goals) { gameCanvas.setAttribute('aria-label', `${S.logo}. ${S.howToControls}`); return; }
    const target = nextTarget(session.state.score, goals.floor, goals.best);
    gameCanvas.setAttribute('aria-label', `${S.logo}. ${S.howToControls}. ${S.targetAria(target, Math.max(0, target - session.state.score))} ${S.miniAria(S.miniText(goals.mini.id, goals.mini.flavour), goals.mini.progress, goals.mini.target)}`);
  }
  function triggerSlowMo(reduced: boolean): void {
    const now = performance.now(); if (!canStartSlowMo(lastSlowMoAt, now, reduced)) return; lastSlowMoAt = now;
    if (reduced) return;
    renderLoop.requestSlowMo(0.35, 40, 300, 200);
  }
  function renderScreen(screen: import('./router').ScreenId): void {
    homeHost.replaceChildren(); ui.hide();
    // Settings opened from the pause menu goes back to that menu, not straight into the run (credits opens from Settings).
    const backToPause = screen === 'play' && settingsFromPause === session; if (screen !== 'settings' && screen !== 'credits') settingsFromPause = undefined;
    if (screen === 'home') { save = rollDay(save, dayKeyFromMs(Date.now())); saveNow(save); homeHost.append(createHomeScreen(save, { play: start, adventure: () => router.open('adventure'), dailyResult: () => router.open('dailyResult'), stats: () => router.open('stats'), collection: () => router.open('collection'), achievements: () => router.open('achievements'), settings: () => router.open('settings'), howToPlay: () => router.open('howToPlay'), credits: () => router.open('credits'), claimMission: (slot, anchor) => { const start = anchor.getBoundingClientRect(); const target = document.querySelector(".home-header .home-chip:last-child")?.getBoundingClientRect(); const oldCoins = save.profile.coins; const reduced = shouldReduceMotion(save.settings.reducedMotion, devicePrefersReducedMotion()); const starsBefore = save.profile.stars; const result = claimMission(save, slot); if (!result.coins) return; save = result.save; toast.show(S.missionRewardToast(result.coins - (result.setBonus ? 50 : 0), result.xp - (result.setBonus ? 50 : 0)), 'coin'); if (result.setBonus) toast.show(S.missionSetToast, 'gold'); announceProgress(result.levels, result.items, starsBefore); for (const achievement of result.unlocked) toast.show(S.achievementUnlock(S.achievementName(achievement.id), achievement.coins)); saveNow(save); renderScreen('home'); if (target && !reduced) animateMissionCoins(start, target); sfx.coinTick({ count: reduced ? 1 : 3 }); if (!reduced) animateCoinCount(oldCoins, save.profile.coins); }, changeMission: (slot) => { save = rerollMission(save, slot, dayKeyFromMs(Date.now())); saveNow(save); renderScreen('home'); }, debugXp: () => { const result = grantXp(save, 5000); save = result.save; saveNow(save); for (const level of result.levels) toast.show(S.levelUp(level)); for (const item of result.unlocked) toast.show(S.unlocked(item)); renderScreen('home'); } }, debug, activeChallenge ?? undefined)); }
    else if (screen === 'adventure') { paused = false; void withLevels(({ LEVELS, createAdventureMap }) => { if (router.current !== 'adventure') return; const attempt = save.adventure.inProgress; if (attempt?.adventure) { const def = LEVELS[attempt.adventure.level - 1]; if (def) { const stale = dropStaleAdventureAttempt(save, def); if (stale.dropped) { save = stale.save; saveNow(save); } } } homeHost.replaceChildren(createAdventureMap(save, { back: () => router.back(), openLevel: (level) => void showAdventureCard(level, true) })); }); }
    else if (screen === 'stats') { paused = false; homeHost.append(createStatsScreen(save, () => router.back())); }
    else if (screen === 'collection') { paused = false; homeHost.append(createCollectionScreen(save, () => router.back(), (next) => { save = next; syncCosmetics(); backgroundTheme = ''; saveNow(save); })); }
    else if (screen === 'achievements') { paused = false; homeHost.append(createAchievementsScreen(save, () => router.back())); }
    else if (screen === 'settings') { paused = false; homeHost.append(createSettingsScreen(save, { change: (key, value) => { save.settings[key] = value; if (key === 'sfx') setSfxEnabled(value); else if (key === 'music') setMusicEnabled(value); else if (key === 'cbPatterns') setColourBlindPatterns(value); if (key === 'sfx' || key === 'music') syncSpeaker(); saveNow(save); }, volume: (key, value, commit) => { save.settings[key] = value; if (key === 'sfxVolume') setEffectsVolume(value); else setMusicVolume(value); if (commit) { saveNow(save); if (key === 'sfxVolume') sfx.place({ cells: 1 }); } }, reduce: (value) => { save.settings.reducedMotion = value; saveNow(save); }, replay: () => {
      // spec-note: The tutorial takes the Classic slot, so a real paused Classic run is banked first, as Restart does.
      save = switchEndlessRun(save, 'classic'); const run = save.inProgress;
      if (run?.mode === 'classic') { if (session.state.mode !== 'classic') { runBest = bestFor(save, 'classic'); session = createSession({ state: run, best: runBest, mode: 'classic' }); resetRun(); } bankRun(); }
       save.tutorialDone = false; save.ui.seenTips = save.ui.seenTips.filter((tip) => tip !== 'tutorialStep4Pending' && tip !== 'tutorialTipPending'); runBest = bestFor(save, 'classic'); session = createSession({ state: tutorialGame(1), best: runBest }); resetRun(); countedDailyThisRun = false; tutorialActive = true; tutorialStep = 1; tutorialTouched = false; tutorialBubbleText = ''; tutorialBubbleUntil = -1; save.inProgress = session.state; if (!tutorialBubble.element.isConnected) uiRoot?.append(tutorialBubble.element); saveNow(save); router.open('play'); }, credits: () => router.open('credits'), reset: () => { save = defaultSave(Date.now()); saveNow(save); window.location.reload(); }, back: () => router.back() })); }
    else if (screen === 'howToPlay') { paused = false; homeHost.append(createHowToPlayScreen(() => router.back())); }
    else if (screen === 'credits') { paused = false; homeHost.append(createCreditsScreen(() => router.back())); }
    else if (screen === 'dailyResult') {
      paused = false; const today = dayKeyFromMs(Date.now()); const key = countedDailyThisRun ? session.state.daily?.dayKey ?? today : today; const result = dailyResult(save, key);
      if (!result) { router.open('home'); return; }
      homeHost.append(createDailyResultScreen(result, dayNumber(key), save.streak.current, result.freezeUsed, () => { const text = buildDailyShareText(dayNumber(key), flavourForDay(key), result, save.streak.current, shareSiteUrl()); ignoreRejection(shareText(text, () => toast.show(S.copied))); }, () => {
        shareCard({ title: S.dailyResult(dayNumber(key)), date: new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(key)), score: result.score, combo: result.bestCombo, biggestPop: result.biggestPop, lines: result.lines, streak: save.streak.current, theme: save.equipped.theme as keyof typeof PALETTE.theme, daily: result, heroFlavour: flavourForDay(key) }, `gloop-pop-daily-${dayNumber(key)}.png`);
      }, () => start('daily', key), () => router.open('home'), countedDailyThisRun ? { xp: runReward.xp, coins: runReward.coins, freezeEarned } : undefined));
      if (key !== today) return; // The next daily is already open.
      const countdown = document.createElement('p'); countdown.className = 'daily-next'; countdown.textContent = S.nextDaily(countdownClock()); homeHost.querySelector('.daily-result-panel')?.append(countdown);
    }
    else {
      // spec-note: Going back from the map, or from a level's result, reaches the finished level's entry. There is nothing left to play there, so it goes Home.
      if (router.popped && session.state.adventure?.result) { router.replace('home'); return; }
      // Coming back to a finished or stuck board (browser back) shows its panel again.
      if (session.state.status !== 'playing' && !session.state.adventure) shownStatus = '';
      if (backToPause) showPause();
      else if (pauseStartedAt > 0) { runStartedAt += performance.now() - pauseStartedAt; pauseStartedAt = 0; paused = false; }
    }
  }
}

// spec-note: Closing the share sheet rejects with AbortError. That is the player's choice, so nothing is shown.
function ignoreRejection(work: Promise<unknown>): void { work.catch(() => undefined); }
function countdownClock(): string {
  const remaining = Math.floor(msToNextUtcMidnight(Date.now()) / 1000);
  return [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

function animateMissionCoins(from: DOMRect, to: DOMRect): void {
  const dx = to.x + to.width / 2 - (from.x + from.width / 2); const dy = to.y + to.height / 2 - (from.y + from.height / 2);
  for (let index = 0; index < 6; index += 1) {
    const coin = document.createElement('span'); coin.className = 'mission-coin-flight'; coin.setAttribute('aria-hidden', 'true');
    coin.style.left = `${from.x + from.width / 2 - 8}px`; coin.style.top = `${from.y + from.height / 2 - 8}px`; document.body.append(coin);
    const animation = coin.animate([
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${dx / 2}px, ${dy / 2 - 48}px) scale(1.05)` },
      { transform: `translate(${dx}px, ${dy}px) scale(0.8)` },
    ], { duration: 500, delay: index * 40, easing: 'ease-in-out', fill: 'forwards' });
    animation.onfinish = () => coin.remove();
  }
}

function animateCoinCount(oldValue: number, newValue: number): void {
  const label = document.querySelector<HTMLElement>('.home-header .coin-chip span'); if (!label) return;
  const started = performance.now(); const tick = (now: number): void => {
    const progress = Math.min(1, (now - started) / 600); label.textContent = S.coins(Math.round(oldValue + (newValue - oldValue) * progress));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function firstMomentInfo(discoveries: readonly { key: string; coins: number }[]): { text: string; coins: number } {
  const order = ['allClear', 'megaPop', 'hugePop', 'bigPop', 'double', 'combo10', 'combo5', 'line'];
  const key = order.find((candidate) => discoveries.some((item) => item.key === candidate));
  const text = key === 'line' ? S.firstLine : key === 'double' ? S.firstDouble : key === 'bigPop' ? S.firstBigPop : key === 'hugePop' ? S.firstHugePop : key === 'megaPop' ? S.firstMegaPop : key === 'allClear' ? S.firstAllClear : key === 'combo5' ? S.firstCombo5 : key === 'combo10' ? S.firstCombo10 : '';
  return { text, coins: discoveries.reduce((sum, item) => sum + item.coins, 0) };
}

function rescueClearWithinThree(events: readonly GameEvent[]): boolean {
  let rescueAt = -1; let placed = 0;
  for (const [index, event] of events.entries()) { if (event.type === 'rescued') { rescueAt = index; placed = 0; } else if (rescueAt >= 0 && event.type === 'placed') placed += 1; else if (rescueAt >= 0 && event.type === 'cleared' && placed > 0 && placed <= 3) return true; }
  return false;
}
function bestFor(save: SaveV2, mode: ModeId): number { return mode === 'expert' ? save.best.expert : mode === 'daily' ? save.daily.best : mode === 'zen' ? 0 : save.best.classic; }
