import { describe, expect, it } from 'vitest';
import { clipboardHtml, hslToHex, markedHtml, nearestNoteColor, wordColorHtml } from './rich-note';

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

describe('pasting Word colors snaps them to the note colors', () => {
  it.each([
    ['#C00000', 0], ['#FF0000', 0], ['#ED7D31', 2], ['#FFC000', 2], ['#FFFF00', 1], ['#92D050', 3], ['#D0F5A3', 3], ['#1C5A41', 8], ['#00B050', 3], ['#07C160', 3], ['#85BB65', 3], ['#1DA1F2', 5],
    ['#00B0F0', 5], ['#0070C0', 4], ['#002060', 4], ['#7030A0', 6], ['#FF00FF', 7], ['rgb(255, 0, 0)', 0],
  ])('%s becomes color %i', (css, c) => expect(nearestNoteColor(css)).toBe(c));
  it.each(['#000000', 'windowtext', '#808080', '#FFFFFF'])('%s keeps the normal text color', css => expect(nearestNoteColor(css)).toBeUndefined());
  it('our own copied hex colors map back to the same color', () => {
    const tokens = ['0 75% 42%', '54 100% 44%', '25 90% 46%', '98 39% 56%', '215 80% 46%', '203 89% 53%', '275 65% 45%', '330 80% 52%', '155 52% 23%'];
    expect(tokens.map(t => nearestNoteColor(hslToHex(t) || ''))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it('rewrites pasted spans and drops black', () => {
    const html = clipboardHtml('<p><span style="color:#C00000;font-weight:bold">红</span><span style="color:black">黑</span></p>');
    expect(html).toContain('color: hsl(var(--note-text-red))');
    expect(html).toContain('font-weight');
    expect(html).not.toContain('black');
  });
});
