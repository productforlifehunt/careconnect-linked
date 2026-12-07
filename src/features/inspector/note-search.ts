export type NoteSearchMatch = { start: number; end: number; line: number; snippet: string };

/** Literal, case-insensitive substring search; offsets always address the unchanged body. */
export function searchNoteBody(text: string, query: string): NoteSearchMatch[] {
  const needle = query.trim();
  if (!needle) return [];
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Array.from(text.matchAll(new RegExp(escaped, 'giu')), match => {
    const start = match.index;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const nextLine = text.indexOf('\n', start);
    const lineEnd = nextLine < 0 ? text.length : nextLine;
    const from = Math.max(lineStart, start - 24);
    const to = Math.min(lineEnd, start + match[0].length + 40);
    return { start, end: start + match[0].length, line: text.slice(0, start).split('\n').length,
      snippet: `${from > lineStart ? '…' : ''}${text.slice(from, to)}${to < lineEnd ? '…' : ''}` };
  });
}

export function referenceMatchesQuery(ref: { id: string; title: string }, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return `#${ref.id} ${ref.title}`.toLocaleLowerCase().includes(needle);
}