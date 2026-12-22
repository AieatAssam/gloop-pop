// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { isAdultAnswer, makeAdultQuestion, showAdultCheck } from './adultCheck';

describe('adult check', () => {
  it('asks two factors from 6 to 9', () => {
    expect(makeAdultQuestion(() => 0)).toEqual({ a: 6, b: 6 });
    expect(makeAdultQuestion(() => 0.999)).toEqual({ a: 9, b: 9 });
  });
  it('accepts only the product', () => {
    const q = { a: 7, b: 8 };
    expect(isAdultAnswer(q, ' 56 ')).toBe(true);
    expect(isAdultAnswer(q, '54')).toBe(false);
    expect(isAdultAnswer(q, '')).toBe(false);
  });
  it('opens the link only after a correct answer, and Cancel never opens it', () => {
    const host = document.createElement('div'); let opened = 0;
    showAdultCheck(host, () => { opened += 1; }, () => 0.3); // 7 × 7
    const form = host.querySelector('form')!; const input = host.querySelector('input')!;
    input.value = '40'; form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(opened).toBe(0);
    input.value = '49'; form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(opened).toBe(1); expect(host.querySelector('form')).toBeNull();
    showAdultCheck(host, () => { opened += 1; }, () => 0.3);
    (host.querySelectorAll('button')[1] as HTMLButtonElement).click();
    expect(opened).toBe(1); expect(host.querySelector('form')).toBeNull();
  });
  it('follows the visual viewport while the iOS keyboard is open and stops when closed', () => {
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 667 }); vi.stubGlobal('visualViewport', viewport); vi.stubGlobal('scrollTo', vi.fn());
    const host = document.createElement('div'); showAdultCheck(host, () => undefined, () => 0.3);
    const overlay = host.querySelector<HTMLElement>('.gloop-overlay')!;
    viewport.height = 370; viewport.offsetTop = 40; viewport.dispatchEvent(new Event('resize'));
    expect(overlay.style.height).toBe('370px'); expect(overlay.style.top).toBe('40px');
    (host.querySelectorAll('button')[1] as HTMLButtonElement).click(); viewport.height = 667; viewport.dispatchEvent(new Event('resize'));
    expect(overlay.style.height).toBe('370px'); vi.unstubAllGlobals();
  });
});
