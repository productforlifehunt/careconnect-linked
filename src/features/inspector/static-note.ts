import type { JSONContent } from '@tiptap/core';
import type { Mark } from './note-marks';

/** Percent-delimited passages are a view filter, never a storage rewrite. */
export function staticNoteRanges(text: string): { start: number; end: number }[] {
  return [...text.matchAll(/%[^%]+%/g)].map(match => ({ start: match.index, end: match.index + match[0].length }));
}

export function hideStaticNote(text: string, marks: Mark[] = []): { text: string; marks: Mark[] } {
  const ranges = staticNoteRanges(text);
  const keep = (offset: number) => !ranges.some(range => offset >= range.start && offset < range.end);
  const position = (offset: number) => offset - ranges.reduce((total, range) => total + Math.max(0, Math.min(offset, range.end) - range.start), 0);
  const slice = (start: number, end: number) => Array.from({ length: end - start }, (_, index) => start + index).filter(keep).map(index => text[index]).join('');
  let cursor = 0;
  const filterDocument = (node: JSONContent): JSONContent | undefined => {
    if (node.text !== undefined) {
      const start = text.indexOf(node.text, cursor);
      if (start < 0) return node;
      cursor = start + node.text.length;
      const value = slice(start, cursor);
      return value ? { ...node, text: value } : undefined;
    }
    if (!node.content) return node;
    const content = node.content.map(filterDocument).filter((item): item is JSONContent => !!item);
    if (node.type !== 'doc' && node.content.length && !content.length) return undefined;
    return { ...node, content: node.type === 'doc' && !content.length ? [{ type: 'paragraph' }] : content };
  };
  return {
    text: slice(0, text.length),
    marks: marks.flatMap(mark => {
      if (mark.document) { const document = filterDocument(mark.document); return document ? [{ ...mark, document }] : []; }
      const a = position(mark.a), b = position(mark.b);
      return a < b ? [{ ...mark, a, b }] : [];
    }),
  };
}