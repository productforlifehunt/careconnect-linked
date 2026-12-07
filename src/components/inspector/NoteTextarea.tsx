import * as React from "react";
import { Button } from "@/components/ui/button";
import { legacyNoteMarks, richNoteDocument, type Mark } from "@/features/inspector/note-marks";
import { markedHtml, plainNoteDocument } from "@/features/inspector/rich-note";
import type { RichNoteHandle } from './RichNoteEditor';
import { Textarea, type TextareaProps } from "@/components/ui/textarea";
import { NoteReferences, referenceAt } from "./NoteReferences";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { ChevronUp, ChevronDown } from 'lucide-react';
import { hideStaticNote } from '@/features/inspector/static-note';
import { NoteBodySearch } from './NoteBodySearch';

const COLORS = [
  { name: "警灯红", v: "--note-red", t: "--note-text-red", use: "特别注意" },
  { name: "黄页黄", v: "--note-yellow", t: "--note-text-yellow", use: "数据字典黄页" },
  { name: "兰博基尼橙", v: "--note-orange", t: "--note-text-orange", use: "多App战略/区分子App" },
  { name: "美元绿", v: "--note-green", t: "--note-text-green", use: "付费/费用" },
  { name: "红牛蓝", v: "--note-blue", t: "--note-text-blue", use: "内容文/SEO文" },
  { name: "推特青", v: "--note-cyan", t: "--note-text-cyan", use: "站内信/收件箱/推送" },
  { name: "老年痴呆紫", v: "--note-purple", t: "--note-text-purple", use: "老年痴呆内容/错误、意思错误、待修改内容" },
  { name: "草莓粉", v: "--note-pink", t: "--note-text-pink", use: "AI功能" },
  { name: "care.com绿", v: "--note-carecom", t: "--note-text-carecom", use: "ChallengeD系列（ChallengeD、CareCNC、NotchSafety）专有功能" },
  { name: "Sensor Tower绿", v: "--note-sensortower", t: "--note-text-sensortower", use: "Notch系笔记" },
  { name: "care.com浅绿", v: "--note-carecomlight", t: "--note-text-carecomlight", use: "Care系目前版本隐藏的功能" },
];
/** Stored indices stay fixed (existing marks); buttons show 红橙黄绿、青蓝紫粉、care.com绿. */
const ORDER = [0, 2, 1, 3, 5, 4, 6, 7, 8, 10, 9];
const RichNoteEditor = React.lazy(() => import('./RichNoteEditor'));

export type { Mark } from "@/features/inspector/note-marks";
type Part = { start: number; end: number; color?: number | undefined };

/** Colors exactly the selected character ranges; later marks win. */
export function markedParts(text: string, marks: Mark[]): Part[] {
  const color: (number | undefined)[] = new Array(text.length);
  for (const m of marks) {
    if (typeof m.a !== "number") continue;
    for (let k = m.a; k < Math.min(m.b, text.length); k++) color[k] = m.c < 0 ? undefined : m.c;
  }
  const parts: Part[] = [];
  for (let i = 0; i < text.length; ) {
    let j = i + 1;
    while (j < text.length && color[j] === color[i]) j++;
    parts.push({ start: i, end: j, color: color[i] });
    i = j;
  }
  return parts;
}

export type ColorGroup = { color: number; items: { start: number; end: number; line: number; snippet: string }[] };
/** One entry per contiguous coloured run, grouped by colour, in text order. */
export function colorGroups(text: string, parts: Part[]): ColorGroup[] {
  const out: ColorGroup[] = [];
  for (const p of parts) {
    if (p.color === undefined || !COLORS[p.color]) continue;
    let g = out.find((x) => x.color === p.color);
    if (!g) { g = { color: p.color, items: [] }; out.push(g); }
    const raw = text.slice(p.start, p.end).trim();
    g.items.push({ start: p.start, end: p.end, line: text.slice(0, p.start).split("\n").length, snippet: raw.length > 40 ? raw.slice(0, 40) + "…" : raw });
  }
  return out.sort((a, b) => ORDER.indexOf(a.color) - ORDER.indexOf(b.color));
}

/** A textarea reports positions with "\r\n" folded to "\n"; map them to/from the stored text. */
function toRaw(text: string, i: number) { let r = 0; for (let n = 0; r < text.length && n < i; r++) if (!(text[r] === "\r" && text[r + 1] === "\n")) n++; return r; }
function fromRaw(text: string, r: number) { let n = 0; for (let k = 0; k < r && k < text.length; k++) if (!(text[k] === "\r" && text[k + 1] === "\n")) n++; return n; }

type NoteTextareaProps = Omit<TextareaProps, "value"> & { value: string; markKey?: string | undefined; noteId?: string | undefined; marks?: Mark[] | undefined; onMarksChange?: ((marks: Mark[]) => void) | undefined; refDepth?: number | undefined };

export function NoteTextarea(props: NoteTextareaProps) {
  const [hidden, setHidden] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const filtered = React.useMemo(() => hidden ? hideStaticNote(props.value, props.marks ?? legacyNoteMarks(props.markKey)) : undefined, [hidden, props.value, props.marks, props.markKey]);
  const scroll = (direction: number) => {
    const input = root.current?.querySelector<HTMLElement>('textarea, .note-rich-content');
    if (input) { input.scrollTop += direction * input.clientHeight * 0.75; input.dispatchEvent(new Event('scroll')); }
  };
  return <div ref={root} className="relative" data-testid="note-body-view">
    <Button type="button" size="sm" variant="outline" className="mb-1 text-xs" aria-pressed={hidden} onClick={() => setHidden(value => !value)}>{hidden ? '显示静态读写元素' : '隐藏静态读写元素'}</Button>
    <div className="relative pr-7">
      {filtered ? <NoteTextareaContent key={`${props.markKey}-filtered`} {...props} value={filtered.text} marks={filtered.marks} readOnly onChange={() => {}} onMarksChange={undefined} /> : <NoteTextareaContent key={props.markKey} {...props} />}
      <div className="absolute right-0 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-1 bg-background" aria-label="正文滚动">
        <Button type="button" size="icon" variant="outline" className="h-6 w-6" title="正文上拉" aria-label="正文上拉" onClick={() => scroll(-1)}><ChevronUp className="h-4 w-4" /></Button>
        <Button type="button" size="icon" variant="outline" className="h-6 w-6" title="正文下拉" aria-label="正文下拉" onClick={() => scroll(1)}><ChevronDown className="h-4 w-4" /></Button>
      </div>
    </div>
  </div>;
}

function NoteTextareaContent({ markKey, noteId, marks: savedMarks, onMarksChange, refDepth = 0, ...props }: NoteTextareaProps) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const editorRoot = React.useRef<HTMLDivElement>(null);
  const rich = React.useRef<RichNoteHandle>(null);
  const [paste, setPaste] = React.useState<{ html: string; start: number; end: number }>();
  const back = React.useRef<HTMLDivElement>(null);
  const [view, setView] = React.useState({ caret: 1, visible: 0, top: 1 });
  const [marks, setMarks] = React.useState<Mark[]>(() => savedMarks ?? legacyNoteMarks(markKey));
  const text = props.value;
  const parts = React.useMemo(() => markedParts(text, marks), [text, marks]);
  const groups = React.useMemo(() => colorGroups(text, parts), [parts, text]);
  const total = text ? text.split("\n").length : 0;
  const document = richNoteDocument(marks);
  const [openRef, setOpenRef] = React.useState<string>();
  const hasReferences = refDepth < 3 && /(?<![A-Za-z0-9_/])#\d+/.test(text);

  React.useEffect(() => { setPaste(undefined); }, [markKey]);

  React.useEffect(() => {
    const next = savedMarks ?? legacyNoteMarks(markKey);
    setMarks(next);
    if (savedMarks === undefined && next.length) onMarksChange?.(next);
  }, [markKey, savedMarks]);

  const measure = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (back.current) back.current.scrollTop = el.scrollTop;
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
    setView({
      caret: el.value.slice(0, el.selectionStart).split("\n").length,
      visible: Math.max(1, Math.round((el.clientHeight - 16) / lh)),
      top: Math.floor(el.scrollTop / lh) + 1,
    });
  }, []);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, text]);

  const jump = (start: number, end: number) => {
    if (document || paste) { rich.current?.jump(start, end); return; }
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(fromRaw(text, start), fromRaw(text, end));
    const mirror = back.current;
    if (mirror) {
      const walker = window.document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode(), offset = 0;
      while (node) {
        const length = node.textContent?.length ?? 0;
        if (start < offset + length) {
          const range = window.document.createRange();
          range.setStart(node, start - offset);
          range.setEnd(node, Math.min(start - offset + 1, length));
          const zoom = mirror.offsetWidth ? mirror.getBoundingClientRect().width / mirror.offsetWidth : 1;
          const top = (range.getBoundingClientRect().top - mirror.getBoundingClientRect().top) / zoom + mirror.scrollTop;
          el.scrollTop = Math.max(0, top - el.clientHeight / 3);
          break;
        }
        offset += length; node = walker.nextNode();
      }
    }
    el.dispatchEvent(new Event('scroll'));
    measure();
  };

  const paint = (c: number) => {
    if (document || paste) { rich.current?.paint(c); return; }
    const el = ref.current;
    if (!el || props.disabled || el.selectionStart === el.selectionEnd) return;
    const next = [...marks, { a: toRaw(text, el.selectionStart), b: toRaw(text, el.selectionEnd), c }];
    setMarks(next);
    onMarksChange?.(next);
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1" aria-label="标色">
        {ORDER.map((i) => { const c = COLORS[i]; if (!c) return null; return (
          <Button size="sm" variant="outline" disabled={props.disabled} key={c.name} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => paint(i)}
            className="h-auto flex-col gap-0 rounded border border-input px-1.5 py-1 text-xs font-medium leading-tight" style={{ color: `hsl(var(${c.t}))` }}>
            <span>{c.name}</span>
            <span className="text-[10px] font-normal opacity-80">{c.use}</span>
          </Button>
        ); })}
        <Button size="sm" variant="outline" disabled={props.disabled} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => paint(-1)}
          className="rounded border border-input px-1.5 text-xs">清除</Button>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs" aria-label="按颜色跳转">
        {groups.length > 0 && <span className="text-muted-foreground">按颜色跳转：</span>}
        {groups.map((g) => (
          <HoverCard key={g.color} openDelay={0} closeDelay={150}>
            <HoverCardTrigger asChild>
              <Button variant="outline" size="sm" type="button" onClick={() => { const first = g.items[0]; if (first) jump(first.start, first.end); }}
                className="rounded border border-input bg-background px-2 py-0.5 font-medium"
                style={{ color: `hsl(var(${COLORS[g.color]?.t}))` }}>
                {COLORS[g.color]?.name} {g.items.length}
              </Button>
            </HoverCardTrigger>
            <HoverCardContent align="start" className="z-[10001] max-h-64 w-72 space-y-1 overflow-auto p-2">
              <p className="text-[10px] text-muted-foreground">{COLORS[g.color]?.name} = {COLORS[g.color]?.use}</p>
              {g.items.map((it, n) => (
                <Button variant="ghost" size="sm" key={it.start} type="button" onClick={() => jump(it.start, it.end)}
                  className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-muted">
                  <span className="text-muted-foreground">{n + 1} · 第 {it.line} 行　</span>
                  <span style={{ color: `hsl(var(${COLORS[g.color]?.t}))` }}>{it.snippet}</span>
                </Button>
              ))}
            </HoverCardContent>
          </HoverCard>
        ))}
      </div>
      <div className={`note-body-columns ${hasReferences ? "grid grid-cols-[minmax(0,4fr)_minmax(0,1fr)] items-start" : ""}`} data-testid="note-body-columns">
      <div ref={editorRoot} className="min-w-0">
      <NoteBodySearch text={text} onJump={jump} />
      {document || paste ? <React.Suspense fallback={<p className="text-muted-foreground">读取中…</p>}>
        <RichNoteEditor key={markKey} ref={rich} document={document ?? plainNoteDocument(text, marks)} paste={paste}
          disabled={props.disabled} readOnly={props.readOnly} label={props['aria-label'] || '注释内容'} rows={props.rows || 8}
          onChange={(value, next) => {
            setMarks(next); onMarksChange?.(next);
            props.onChange?.({ target: { value }, currentTarget: { value } } as React.ChangeEvent<HTMLTextAreaElement>);
          }} />
      </React.Suspense> : <><div className="relative">
        <div
          ref={back}
          data-reference-mirror
          aria-hidden
          className="note-body-mirror pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-md border border-transparent px-3 py-2 text-sm text-foreground"
          style={{ scrollbarGutter: "stable" }}
        >
          {parts.map((p) => (
            <span key={p.start} style={p.color === undefined ? undefined : { color: `hsl(var(${COLORS[p.color]?.t}))` }}>
              {text.slice(p.start, p.end)}
            </span>
          ))}
          {"\n"}
        </div>
        <Textarea
          {...props}
          ref={ref}
          className={`note-body-input relative resize-y bg-transparent ${props.className ?? ""}`}
          style={{ scrollbarGutter: "stable", color: "transparent", caretColor: "hsl(var(--foreground))", ...props.style }}
          onChange={(e) => {
            if (text.includes("\r\n") && marks.length) { const next = marks.map((m) => ({ ...m, a: fromRaw(text, m.a), b: fromRaw(text, m.b) })); setMarks(next); onMarksChange?.(next); }
            props.onChange?.(e);
          }}
          onScroll={(e) => { measure(); props.onScroll?.(e); }}
          onSelect={(e) => { measure(); props.onSelect?.(e); }}
          onClick={(e) => { const el = e.currentTarget; if (el.selectionStart === el.selectionEnd) { const id = referenceAt(text, toRaw(text, el.selectionStart)); if (id) setOpenRef(id); } props.onClick?.(e); }}
          onCopy={(event) => {
            const from = toRaw(text, event.currentTarget.selectionStart), to = toRaw(text, event.currentTarget.selectionEnd);
            if (from !== to) {
              event.preventDefault();
              event.clipboardData.setData('text/plain', text.slice(from, to));
              event.clipboardData.setData('text/html', markedHtml(text, parts, from, to));
            }
            props.onCopy?.(event);
          }}
          onPaste={(event) => {
            const html = event.clipboardData.getData('text/html');
            if (!html || props.disabled) { props.onPaste?.(event); return; }
            event.preventDefault();
            setPaste({ html, start: toRaw(text, event.currentTarget.selectionStart), end: toRaw(text, event.currentTarget.selectionEnd) });
          }}
        />
      </div>
      <p className="text-right text-xs text-muted-foreground">
        第 {view.top}–{Math.min(total, view.top + view.visible - 1) || 0} 行 · 光标第 {view.caret} 行 · 共 {total} 行
      </p></>}
      </div>
      {hasReferences && <NoteReferences text={text} open={openRef} onOpen={setOpenRef} depth={refDepth} noteId={noteId} editorRoot={editorRoot} onJump={jump} />}
      </div>
    </div>
  );
}
