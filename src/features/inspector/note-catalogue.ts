import type { CCTNote } from './cct-notes';

export type CatalogueCategory = 'a56' | 'a57';

/** Search the complete category, not just the currently displayed rows. */
export function searchNoteCatalogue(notes: CCTNote[], query: string): CCTNote[] {
  const terms = query.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return notes;
  return notes.filter(note => {
    const content = `#${note.id} ${note.title} ${note.text} ${note.version || ''}`.normalize('NFKC').toLocaleLowerCase();
    return terms.every(term => content.includes(term));
  });
}