import { describe, it, expect } from 'vitest';
import { nearestNoteColor, noteColorTokens } from './rich-note';
describe('Sensor Tower绿', () => {
  it('Word 粘贴 #14B8A6 归 Sensor Tower绿', () => expect(nearestNoteColor('#14B8A6')).toBe(9));
  it('推特青 #1DA1F2 仍归推特青', () => expect(nearestNoteColor('#1DA1F2')).toBe(5));
  it('复制到 Word 有对应颜色', () => expect(noteColorTokens[9]).toBe('--note-text-sensortower'));
});
