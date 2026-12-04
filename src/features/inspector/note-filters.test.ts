import { expect, it } from 'vitest';
import { normalizeNoteVersion } from './note-filters';
it('stores versions with two decimals', () => {
  expect(normalizeNoteVersion('0')).toBe('0.00');
  expect(normalizeNoteVersion('0.1')).toBe('0.10');
  expect(normalizeNoteVersion('1.02')).toBe('1.02');
  expect(normalizeNoteVersion('')).toBe('');
});
it('rejects more than two decimals or text', () => {
  expect(() => normalizeNoteVersion('1.234')).toThrow();
  expect(() => normalizeNoteVersion('v1')).toThrow();
});
