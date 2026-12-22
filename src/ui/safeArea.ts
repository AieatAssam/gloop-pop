/** Read resolved CSS safe-area insets; custom properties containing env() stay unevaluated as text. */
export function readSafeAreaInsets(): { top: number; bottom: number } {
  // spec-note: Resolve env() on a probe because reading the custom property returns its unevaluated text.
  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  probe.style.paddingTop = 'env(safe-area-inset-top, 0px)';
  probe.style.paddingBottom = 'env(safe-area-inset-bottom, 0px)';
  document.documentElement.append(probe);
  const style = getComputedStyle(probe);
  const result = { top: Number.parseFloat(style.paddingTop) || 0, bottom: Number.parseFloat(style.paddingBottom) || 0 };
  probe.remove();
  return result;
}

/** iOS can set the insets after the first layout without a window resize, so a hidden probe sized by them reports changes. */
export function watchSafeAreaInsets(onChange: () => void): void {
  if (typeof ResizeObserver === 'undefined') return;
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;width:calc(1px + env(safe-area-inset-top, 0px));height:calc(1px + env(safe-area-inset-bottom, 0px))';
  document.body.append(probe);
  new ResizeObserver(onChange).observe(probe);
}
