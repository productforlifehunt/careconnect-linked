export type NoteReference = { id: string; title: string; start: number; end: number };

/** Keep every occurrence: the same note may be cited on several different lines. */
export function referenceOccurrences(text: string): NoteReference[] {
  const refs: NoteReference[] = [];
  for (const match of text.matchAll(/(?<![A-Za-z0-9_/])#(\d+)/g)) {
    const id = match[1];
    if (!id || match.index === undefined || match.index < (refs.at(-1)?.end ?? 0)) continue;
    let end = match.index + match[0].length;
    let title = '';
    if (text[end] === '(') {
      let nesting = 1;
      const from = ++end;
      while (end < text.length && text[end] !== '\n' && nesting) {
        if (text[end] === '(') nesting++;
        if (text[end] === ')') nesting--;
        if (nesting) end++;
      }
      if (!nesting) { title = text.slice(from, end); end++; }
      else end = from - 1;
    }
    refs.push({ id, title, start: match.index, end });
  }
  return refs;
}

export function referenceAt(text: string, pos: number): string | undefined {
  return referenceOccurrences(text).find(ref => ref.start <= pos && pos <= ref.end)?.id;
}

export function referenceIsLinked(notes: { id: string; relationTypes?: string[] | undefined }[], id: string): boolean {
  return notes.some(note => note.id === id && note.relationTypes?.some(type => ['b56', 'b57', 'b58'].includes(type)));
}