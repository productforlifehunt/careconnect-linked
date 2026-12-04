export type NoteFilters = { title: string; body: string; version: string; appScope?: string | undefined };
export const emptyNoteFilters: NoteFilters = { title: '', body: '', version: '', appScope: '' };
export type SearchableNote = { id: string; title: string; text?: string | undefined; version?: string | undefined; appScope?: string | undefined };

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
export function searchTerms(value: string): string[] {
  return normalize(value).trim().split(/\s+/).filter(Boolean);
}
/** Empty stays unversioned; numeric versions are stored with exactly two decimals. */
export function normalizeNoteVersion(value: string): string {
  const clean = value.normalize('NFKC').trim();
  if (!clean) return '';
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) throw new Error('版本须为非负数字，最多两位小数。');
  const [whole = '0', fraction = ''] = clean.split('.');
  return `${whole.replace(/^0+(?=\d)/, '')}.${fraction.padEnd(2, '0')}`;
}
export function displayNoteVersion(value?: string): string {
  try { return normalizeNoteVersion(value || ''); } catch { return value || ''; }
}
export function noteVersionOptions(notes: { version?: string | undefined }[]): string[] {
  return [...new Set(notes.map(note => displayNoteVersion(note.version)).filter(Boolean))].sort((a, b) => Number(a) - Number(b));
}
export function filterNotes<T extends SearchableNote>(notes: T[], filters: NoteFilters): T[] {
  const titles = searchTerms(filters.title);
  const bodies = searchTerms(filters.body);
  const version = filters.version ? displayNoteVersion(filters.version) : '';
  return notes.filter(note => {
    const title = normalize(`${note.title} #${note.id}`);
    const body = normalize(note.text || '');
    return titles.every(term => title.includes(term)) && bodies.every(term => body.includes(term))
      && (!version || (version === 'unversioned' ? !note.version : displayNoteVersion(note.version) === version))
      && (!filters.appScope || (note.appScope || 'b55') === filters.appScope);
  });
}