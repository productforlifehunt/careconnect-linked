import { describe, expect, it } from 'vitest';
import { hslToHex, markedHtml, wordColorHtml } from './rich-note';

const read = (token: string) => (token === '--note-text-red' ? '0 75% 42%' : token === '--note-text-orange' ? '25 90% 46%' : '');

describe('copying colored notes to Word', () => {
  it('turns the red note color into a literal hex color', () => {
    expect(hslToHex('0 75% 42%')).toBe('#bb1b1b');
  });
  it('replaces CSS-variable colors in copied editor HTML', () => {
    expect(wordColorHtml('<span style="color: hsl(var(--note-text-red))">注意</span>', read)).toBe('<span style="color: #bb1b1b">注意</span>');
  });
  it('keeps colors of the selected part of a plain note', () => {
    const html = markedHtml('普通红字', [{ start: 0, end: 2 }, { start: 2, end: 4, color: 0 }], 1, 4, read);
    expect(html).toBe('<div>通<span style="color:#bb1b1b">红字</span></div>');
  });
});
