import { expect, it } from 'vitest';
import { moveNote, relatedNoteOrder, sortRelatedNotes, writeRelatedNoteOrder } from './note-order';

it('stores ordering in a59 without losing bindings, colours or other panels', () => {
  const original = { inspectorBindings: [{ key: 'page|/' }], inspectorMarks: [{ a: 0, b: 10, c: 1 }], inspectorRelatedOrder: { '6413|b57': 4, '999|b58-data': 2 }, other: 'keep' };
  const saved = JSON.parse(writeRelatedNoteOrder(JSON.stringify(original), '6413', 'b58-data', 1));
  expect(saved).toEqual({ ...original, inspectorRelatedOrder: { ...original.inspectorRelatedOrder, '6413|b58-data': 1 } });
  expect(relatedNoteOrder(JSON.stringify(saved))['6413|b58-data']).toBe(1);
});
it.each(['all', 'b56', 'b57', 'b58-data', 'b58-pages', 'b58-elements'] as const)('reads back independent %s ordering', group => {
  const notes = [{ id: '201', order: { [`6413|${group}`]: 2 } }, { id: '202', order: { [`6413|${group}`]: 1 } }, { id: '203' }];
  expect(sortRelatedNotes(notes, '6413', group).map(note => note.id)).toEqual(['202', '201', '203']);
  expect(sortRelatedNotes(notes, '999', group).map(note => note.id)).toEqual(['201', '202', '203']);
});
it('moves within the full list, preserving non-visible notes', () => {
  expect(moveNote([{ id: '201' }, { id: '202' }, { id: '203' }, { id: '204' }], '204', '202').map(note => note.id)).toEqual(['201', '204', '202', '203']);
});