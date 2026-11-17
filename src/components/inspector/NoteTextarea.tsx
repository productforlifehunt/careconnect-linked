import * as React from "react";
import { Button } from "@/components/ui/button";
import { legacyNoteMarks, type Mark } from "@/features/inspector/note-marks";
import { Textarea, type TextareaProps } from "@/components/ui/textarea";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";

const COLORS = [
  { name: "红", v: "--note-red", t: "--note-text-red" },
  { name: "黄", v: "--note-yellow", t: "--note-text-yellow" },
  { name: "橙", v: "--note-orange", t: "--note-text-orange" },
  { name: "绿", v: "--note-green", t: "--note-text-green" },
  { name: "蓝", v: "--note-blue", t: "--note-text-blue" },
  { name: "青", v: "--note-cyan", t: "--note-text-cyan" },
  { name: "紫", v: "--note-purple", t: "--note-text-purple" },
  { name: "粉", v: "--note-pink", t: "--note-text-pink" },
];
/** Stored indices stay fixed (existing marks); buttons show 红橙黄绿青蓝紫粉. */
const ORDER = [0, 2, 1, 3, 5, 4, 6, 7];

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

export function NoteTextarea({ markKey, marks: savedMarks, onMarksChange, ...props }: Omit<TextareaProps, "value"> & { value: string; markKey?: string | undefined; marks?: Mark[] | undefined; onMarksChange?: ((marks: Mark[]) => void) | undefined }) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const back = React.useRef<HTMLDivElement>(null);
  const [view, setView] = React.useState({ caret: 1, visible: 0, top: 1 });
  const [marks, setMarks] = React.useState<Mark[]>([]);
  const text = props.value;
  const parts = React.useMemo(() => markedParts(text, marks), [text, marks]);
  const groups = React.useMemo(() => colorGroups(text, parts), [parts, text]);
  const total = text ? text.split("\n").length : 0;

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
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(start, end);
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
    const line = el.value.slice(0, start).split("\n").length - 1;
    el.scrollTop = Math.max(0, line * lh - el.clientHeight / 3);
    measure();
  };

  const paint = (c: number) => {
    const el = ref.current;
    if (!el || props.disabled || el.selectionStart === el.selectionEnd) return;
    const next = [...marks, { a: el.selectionStart, b: el.selectionEnd, c }];
    setMarks(next);
    onMarksChange?.(next);
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1" aria-label="标色">
        {ORDER.map((i) => COLORS[i]!).map((c, k) => { const i = ORDER[k]!; return (
          <Button size="sm" variant="outline" disabled={props.disabled} key={c.name} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => paint(i)}
            className="rounded border border-input px-1.5 text-xs font-medium" style={{ color: `hsl(var(${c.t}))` }}>
            {c.name}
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
              <button type="button" onClick={() => jump(g.items[0]!.start, g.items[0]!.end)}
                className="rounded border border-input bg-background px-2 py-0.5 font-medium"
                style={{ color: `hsl(var(${COLORS[g.color]?.t}))` }}>
                {COLORS[g.color]?.name}色 {g.items.length}
              </button>
            </HoverCardTrigger>
            <HoverCardContent align="start" className="z-[10001] max-h-64 w-72 space-y-1 overflow-auto p-2">
              {g.items.map((it, n) => (
                <button key={it.start} type="button" onClick={() => jump(it.start, it.end)}
                  className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-muted">
                  <span className="text-muted-foreground">{n + 1} · 第 {it.line} 行　</span>
                  <span style={{ color: `hsl(var(${COLORS[g.color]?.t}))` }}>{it.snippet}</span>
                </button>
              ))}
            </HoverCardContent>
          </HoverCard>
        ))}
      </div>
      <div className="relative">
        <div
          ref={back}
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-md border border-transparent px-3 py-2 text-sm text-foreground"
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
          className={`relative bg-transparent ${props.className ?? ""}`}
          style={{ scrollbarGutter: "stable", color: "transparent", caretColor: "hsl(var(--foreground))", ...props.style }}
          onScroll={(e) => { measure(); props.onScroll?.(e); }}
          onSelect={(e) => { measure(); props.onSelect?.(e); }}
        />
      </div>
      <p className="text-right text-xs text-muted-foreground">
        第 {view.top}–{Math.min(total, view.top + view.visible - 1) || 0} 行 · 光标第 {view.caret} 行 · 共 {total} 行
      </p>
    </div>
  );
}
