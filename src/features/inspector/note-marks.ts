import { bindingDocument } from './position-bindings';

import type { JSONContent } from '@tiptap/core';

// A zero-length unpainted entry carries the rich document through every existing
// save, version-copy and readback path; ordinary character ranges remain intact.
export type Mark = { a: number; b: number; c: number; document?: JSONContent | undefined };
export function richNoteDocument(marks: Mark[] = []): JSONContent | undefined {
  return marks.find(mark => mark.a === 0 && mark.b === 0 && mark.c === -1 && mark.document)?.document;
}
export function readNoteMarks(raw?: string): Mark[] | undefined {
  return bindingDocument(raw)["inspectorMarks"] as Mark[] | undefined;
}
export function writeNoteMarks(raw: string | undefined, marks: Mark[]): string {
  return JSON.stringify({ ...bindingDocument(raw), inspectorMarks: marks });
}
export function legacyNoteMarks(id?: string): Mark[] {
  if (!id || typeof localStorage === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem(`inspector-note-marks:${id}`) || '[]'); }
  catch { return []; }
}