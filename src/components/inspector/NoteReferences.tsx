import * as React from "react";
import { Button } from "@/components/ui/button";
import { readInspectorNoteById } from "@/lib/inspector-notes.functions";
import type { Mark } from "@/features/inspector/note-marks";
import { NoteTextarea } from "./NoteTextarea";
import { openRelatedNote } from "@/features/inspector/note-body-anchor";

type Ref = { id: string; title: string };
type Loaded = { id: string; title: string; text: string; marks?: Mark[] | undefined };
const cache = new Map<string, Promise<Loaded>>();

/** Every `#编号(标题)` reference in note text, first occurrence order. */
export function noteReferences(text: string): Ref[] {
  const out = new Map<string, Ref>();
  for (const m of text.matchAll(/(?<![A-Za-z0-9_/])#(\d+)(?:\(([^)\n]*)\))?/g)) {
    const id = m[1]!; if (!out.has(id)) out.set(id, { id, title: m[2] ?? "" });
  }
  return [...out.values()];
}

/** Reference id whose `#编号(标题)` covers the given text position. */
export function referenceAt(text: string, pos: number): string | undefined {
  for (const m of text.matchAll(/(?<![A-Za-z0-9_/])#(\d+)(?:\([^)\n]*\))?/g)) {
    if (m.index! <= pos && pos <= m.index! + m[0].length) return m[1];
  }
  return undefined;
}

function load(id: string) {
  let p = cache.get(id);
  if (!p) {
    p = readInspectorNoteById({ data: { id } }).then((r: { note?: Loaded; error?: string }) => {
      if (!r?.note) throw new Error(r?.error || "读取失败");
      return r.note;
    });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

export function NoteReferences({ text, open, onOpen, depth = 0 }: { text: string; open?: string | undefined; onOpen: (id: string | undefined) => void; depth?: number }) {
  const refs = React.useMemo(() => noteReferences(text), [text]);
  const [note, setNote] = React.useState<Loaded | { error: string }>();
  const [missing, setMissing] = React.useState<string>();
  React.useEffect(() => {
    setNote(undefined);
    if (!open) return;
    let live = true;
    load(open).then(n => live && setNote(n), e => live && setNote({ error: e instanceof Error ? e.message : "读取失败" }));
    return () => { live = false; };
  }, [open]);
  if (!refs.length) return null;
  return (
    <div className="space-y-1" data-inspector-passthrough>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        <span className="text-muted-foreground">引用笔记：</span>
      </div>
      {refs.map(r => (
        <div key={r.id} className="flex flex-wrap items-center gap-1 text-xs">
          <span className="min-w-0 break-words">#{r.id}{r.title ? `(${r.title})` : ""}</span>
          <Button type="button" size="sm" variant={open === r.id ? "default" : "outline"} className="h-6 px-2 text-xs"
            onClick={() => onOpen(open === r.id ? undefined : r.id)}>查看内容</Button>
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs"
            onClick={() => setMissing(openRelatedNote(r.id) ? undefined : r.id)}>查看关联笔记</Button>
          {missing === r.id && <span className="text-muted-foreground">下方关联笔记里没有这条</span>}
        </div>
      ))}
      {open && (
        <div className="rounded-md border border-primary/40 bg-muted/40 p-2" aria-label={`引用笔记 #${open} 正文`}>
          <div className="mb-1 flex items-start justify-between gap-2 text-xs font-medium">
            <span>#{open}{note && "title" in note ? `(${note.title})` : ""}</span>
            <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onOpen(undefined)}>收起</Button>
          </div>
          {!note ? <p className="text-xs text-muted-foreground">读取中…</p>
            : "error" in note ? <p className="text-xs text-destructive">{note.error}</p>
            : <NoteTextarea value={note.text} marks={note.marks} markKey={`ref-${depth}-${note.id}`} readOnly rows={8} aria-label={`引用笔记 #${note.id} 正文`} refDepth={depth + 1} />}
        </div>
      )}
    </div>
  );
}
