import type { CCTNote } from './cct-notes';
import { filterNotes, type NoteFilters } from './note-filters';

export type CatalogueCategory = 'a56' | 'a57' | 'a61' | 'a60';

/** Search the complete category, not just the currently displayed rows. */
export function searchNoteCatalogue(notes: CCTNote[], filters: NoteFilters): CCTNote[] {
  return filterNotes(notes, filters);
}