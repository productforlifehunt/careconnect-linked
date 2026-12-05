import { bindingDocument } from './position-bindings';
export type NoteOrderGroup = 'all' | 'b56' | 'b57' | 'b58-data' | 'b58-pages' | 'b58-elements' | 'b58-static';
export function relatedNoteOrder(raw: unknown): Record<string, number> {
  return (bindingDocument(raw)['inspectorRelatedOrder'] ?? {}) as Record<string, number>;
}
export function writeRelatedNoteOrder(raw: unknown, owner: string, group: NoteOrderGroup, order: number): string {
  return JSON.stringify({ ...bindingDocument(raw), inspectorRelatedOrder: { ...relatedNoteOrder(raw), [`${owner}|${group}`]: order } });
}
export function sortRelatedNotes<T extends { order?: Record<string, number>; id: string }>(notes: T[], owner: string, group: NoteOrderGroup): T[] {
  return [...notes].sort((a, b) => (a.order?.[`${owner}|${group}`] ?? Number.MAX_SAFE_INTEGER) - (b.order?.[`${owner}|${group}`] ?? Number.MAX_SAFE_INTEGER));
}
export function moveNote<T extends { id: string }>(notes: T[], from: string, to: string): T[] {
  const next = [...notes];
  const start = next.findIndex(note => note.id === from), end = next.findIndex(note => note.id === to);
  if (start < 0 || end < 0 || start === end) return next;
  const [note] = next.splice(start, 1);
  if (note) next.splice(end, 0, note);
  return next;
}