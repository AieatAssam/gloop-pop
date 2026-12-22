// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createTutorialBubble } from './tutorialBubble';

function placed(trayTop: number, boardTop: number, boardBottom: number): number {
  const bubble = createTutorialBubble(); const box = bubble.element.querySelector<HTMLElement>('.tutorial-bubble')!;
  Object.defineProperty(box, 'offsetHeight', { value: 50 }); bubble.place(trayTop, 180, boardTop, boardBottom); return Number.parseFloat(box.style.top);
}
describe('tutorial bubble', () => {
  it('sits 12 px above the tray where there is room', () => { expect(placed(700, 200, 580)).toBe(638); });
  it('starts just under the board on an iPad, where the gap is a little short', () => { expect(placed(640, 160, 582)).toBe(590); });
  it('moves over the score on a short phone instead of covering the bottom row', () => { expect(placed(470, 130, 430)).toBe(74); });
});
