export type ScreenId = 'home' | 'stats' | 'play' | 'adventure' | 'collection' | 'achievements' | 'dailyResult' | 'settings' | 'howToPlay' | 'credits';
export interface ScreenRouter { readonly current: ScreenId; /** True while the current screen was reached with back or forward. */ readonly popped: boolean; open(screen: ScreenId): void; replace(screen: ScreenId): void; back(): void; subscribe(listener: (screen: ScreenId) => void): () => void; }
export function createRouter(initial: ScreenId = 'home'): ScreenRouter {
  let current = initial; let popped = false; const listeners = new Set<(screen: ScreenId) => void>();
  history.replaceState({ ...(history.state as object | null), gloopScreen: initial }, '');
  const notify = (): void => listeners.forEach((listener) => listener(current));
  const pop = (event: PopStateEvent): void => { const state: unknown = event.state; const candidate = isRecord(state) ? state.gloopScreen : undefined; current = isScreen(candidate) ? candidate : 'home'; popped = true; notify(); };
  window.addEventListener('popstate', pop);
  return { get current() { return current; }, get popped() { return popped; }, open(screen) { if (screen === current) return; history.pushState({ gloopScreen: screen }, ''); current = screen; popped = false; notify(); }, replace(screen) { history.replaceState({ gloopScreen: screen }, ''); current = screen; popped = false; notify(); }, back() { if (current !== 'home') history.back(); }, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}
function isScreen(value: unknown): value is ScreenId { return value === 'home' || value === 'stats' || value === 'play' || value === 'adventure' || value === 'collection' || value === 'achievements' || value === 'dailyResult' || value === 'settings' || value === 'howToPlay' || value === 'credits'; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null; }
