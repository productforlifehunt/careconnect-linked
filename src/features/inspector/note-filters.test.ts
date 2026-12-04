import { expect, it } from 'vitest';
import { normalizeNoteVersion, filterNotes } from './note-filters';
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

it('intersects title, body, version and each App scope', () => {
  const notes = [
    { id: '1', title: '通知', text: '接收者', version: '0.01', appScope: 'b55' },
    { id: '2', title: '通知', text: '接收者', version: '0.01', appScope: 'b56' },
    { id: '3', title: '通知', text: '接收者', version: '0.02', appScope: 'b57' },
  ];
  expect(filterNotes(notes, { title: '通知', body: '接收者', version: '0.01', appScope: 'b56' }).map(n => n.id)).toEqual(['2']);
  expect(filterNotes(notes, { title: '', body: '', version: '', appScope: 'b55' }).map(n => n.id)).toEqual(['1']);
  expect(filterNotes(notes, { title: '', body: '', version: '', appScope: 'b57' }).map(n => n.id)).toEqual(['3']);
  expect(filterNotes(notes, { title: '', body: '', version: '', appScope: '' })).toHaveLength(3);
});
