import type { JSONContent } from '@tiptap/core';
import type { Mark } from './note-marks';

export const noteColorTokens = ['--note-text-red', '--note-text-yellow', '--note-text-orange', '--note-text-green', '--note-text-blue', '--note-text-cyan', '--note-text-purple', '--note-text-pink'];

export function plainNoteDocument(text: string, marks: Mark[]): JSONContent {
  let offset = 0;
  return { type: 'doc', content: text.split('\n').map(line => {
    const content: JSONContent[] = [];
    for (let i = 0; i < line.length; i++) {
      const color = marks.filter(m => m.a <= offset + i && m.b > offset + i).at(-1)?.c;
      const token = color === undefined ? undefined : noteColorTokens[color];
      const textMarks = token ? [{ type: 'textStyle', attrs: { color: `hsl(var(${token}))` } }] : undefined;
      const previous = content.at(-1);
      if (previous && JSON.stringify(previous.marks) === JSON.stringify(textMarks)) previous.text = (previous.text || '') + line[i];
      else content.push({ type: 'text', text: line.charAt(i), ...(textMarks ? { marks: textMarks } : {}) });
    }
    offset += line.length + 1;
    return { type: 'paragraph', ...(content.length ? { content } : {}) };
  }) };
}

/** Word cannot resolve CSS variables, so copied note colors are written as literal hex values. */
export function hslToHex(value: string): string | undefined {
  const m = value.trim().match(/^(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%$/);
  if (!m) return undefined;
  const h = Number(m[1]), s = Number(m[2]) / 100, l = Number(m[3]) / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return '#' + [0, 8, 4].map(n => Math.round(f(n) * 255).toString(16).padStart(2, '0')).join('');
}

const cssVar = (token: string) => getComputedStyle(document.documentElement).getPropertyValue(token);

export function wordColorHtml(html: string, read: (token: string) => string = cssVar): string {
  return html.replace(/hsl\(\s*var\(\s*(--note-text-[a-z]+)\s*\)\s*\)/g, (all, token: string) => hslToHex(read(token)) ?? all);
}

export function markedHtml(text: string, parts: { start: number; end: number; color?: number | undefined }[], from: number, to: number, read: (token: string) => string = cssVar): string {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<div>' + parts.map(p => {
    const a = Math.max(p.start, from), b = Math.min(p.end, to);
    if (a >= b) return '';
    const t = esc(text.slice(a, b)).replace(/\n/g, '<br>');
    const token = p.color === undefined ? undefined : noteColorTokens[p.color];
    const hex = token ? hslToHex(read(token)) : undefined;
    return hex ? `<span style="color:${hex}">${t}</span>` : t;
  }).join('') + '</div>';
}

/** Only the parsed editor schema is persisted, never executable clipboard HTML. */
export function clipboardHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Word sometimes puts character colors in stylesheet classes instead of spans.
  for (const style of Array.from(doc.querySelectorAll('style'))) {
    for (const rule of (style.textContent || '').matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
      const color = rule[2]?.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)?.[1]?.trim();
      if (!color || !rule[1]) continue;
      try { doc.querySelectorAll(rule[1].trim()).forEach(el => { if (el instanceof HTMLElement && !el.style.color) el.style.color = color; }); } catch { /* Word @page rules are not selectors. */ }
    }
  }
  doc.querySelectorAll('script,style,iframe,object,embed,input,button').forEach(el => el.remove());
  doc.querySelectorAll('font[color]').forEach(el => {
    const span = doc.createElement('span');
    span.style.color = el.getAttribute('color') || '';
    span.append(...Array.from(el.childNodes)); el.replaceWith(span);
  });
  return doc.body.innerHTML;
}