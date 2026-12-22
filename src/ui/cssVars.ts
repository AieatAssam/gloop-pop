import { PALETTE } from '../render/palette';
import { hexToRgba } from '../render/colour';

type ColourMap = Record<string, unknown>;

// spec-note: Until save/equipped-theme state exists, boot uses the Midnight theme.
export function setCssVars(themeId = 'midnight'): void {
  const root = document.documentElement;
  const theme = PALETTE.theme[themeId as keyof typeof PALETTE.theme];
  const values: Record<string, string> = {};
  addVariables(values, 'ui', PALETTE.ui);
  addVariables(values, 'fx', PALETTE.fx);
  addVariables(values, 'light', PALETTE.light);
  for (const [flavour, colours] of Object.entries(PALETTE.flavour)) addVariables(values, `flavour-${flavour}`, colours);
  addVariables(values, 'face', PALETTE.face);
  addVariables(values, 'theme', theme);
  // spec-note: Translucent tints are computed here because CSS color-mix() needs iOS 16.2 and the app supports 16.0.
  values['--ui-divider'] = hexToRgba(PALETTE.ui.panelBorder, 0.5);
  values['--ui-path'] = hexToRgba(PALETTE.ui.panelBorder, 0.9);
  values['--ui-path-progress'] = hexToRgba(PALETTE.ui.gold, 0.8);
  values['--ui-star-glow'] = hexToRgba(PALETTE.ui.gold, 0.6);
  values['--ui-map-top'] = hexToRgba(PALETTE.ui.panel, 0.82);
  values['--ui-map-bottom'] = hexToRgba(PALETTE.ui.panel, 0.94);
  values['--bg'] = theme.skyTop;
  for (const [name, value] of Object.entries(values)) root.style.setProperty(name, value);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.skyTop);
}

function addVariables(output: Record<string, string>, prefix: string, colours: ColourMap): void {
  for (const [key, value] of Object.entries(colours)) {
    if (typeof value === 'string') output[`--${prefix}-${kebabCase(key)}`] = value;
  }
}

function kebabCase(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
