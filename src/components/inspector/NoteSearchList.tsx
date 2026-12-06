import { NoteUniquenessSelect } from './NoteUniquenessSelect';
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { searchInspectorNotes, listInspectorNoteVersions } from "@/lib/inspector-notes.functions";
import { NoteFilters } from './NoteFilters';
import { emptyNoteFilters, noteVersionOptions, displayNoteVersion } from '@/features/inspector/note-filters';

export type NotePick = { uniqueness?: string | undefined; id: string; title: string; version?: string | undefined; verified: boolean };
export type NoteSearch = (q: string, status: "all" | "verified" | "unverified", body: string, version: string, appScope?: string) => Promise<NotePick[]>;

/**
 * Note picker: WordPress itself searches the names (or exact number) and returns at most 60 rows,
 * so nothing ever downloads the whole note table just to type into this box.
 */
export function NoteSearchList({ onPick, exclude, search, onClose }: { onPick: (n: NotePick) => void; exclude?: Set<string>; search?: NoteSearch; onClose?: () => void }) {
  const remote = searchInspectorNotes;
  const run: NoteSearch = search ?? (async (q, status, body, version, appScope) => { const r = await remote({ data: { q, status, body, version, appScope } }); if ("error" in r && r.error) throw new Error(r.error); return r.notes; });
  const [filters, setFilters] = useState(emptyNoteFilters);
  const [versions, setVersions] = useState<string[]>([]);
  const [status, setStatus] = useState<"all" | "verified" | "unverified">("all");
  const [found, setFound] = useState<{ loading: boolean; rows: NotePick[]; error?: string; query?: string }>({ loading: true, rows: [] });
  useEffect(() => {
    const changed = (event: Event) => {
      const { id, uniqueness } = (event as CustomEvent<{ id: string; uniqueness: string }>).detail;
      setFound(current => ({ ...current, rows: current.rows.map(note => note.id === id ? { ...note, uniqueness } : note) }));
    };
    window.addEventListener('inspector-note-uniqueness-changed', changed);
    return () => window.removeEventListener('inspector-note-uniqueness-changed', changed);
  }, []);
  const query = filters.title;
  useEffect(() => {
    if (search) return;
    let live = true;
    listInspectorNoteVersions().then(result => { if (live) { if (result.error) { const error = result.error; setFound(current => ({ ...current, error })); } else setVersions(result.versions); } }).catch(error => { if (live) setFound(current => ({ ...current, error: String(error) })); });
    return () => { live = false; };
  }, [search]);
  useEffect(() => {
    let live = true;
    const q = query.trim().replace(/^#/, "");
    // Narrow the rows already shown at once, so a click during the server round trip cannot hit a row the query excludes.
    setFound((f) => ({ ...f, loading: true, rows: q ? f.rows.filter((n) => n.id === q || (!/^\d+$/.test(q) && n.title.includes(q))) : f.rows }));
    const t = setTimeout(() => { run(query, status, filters.body, filters.version, filters.appScope || "").then((rows) => live && setFound({ loading: false, rows, query })).catch((e) => live && setFound({ loading: false, rows: [], error: String(e), query })); }, query || filters.body ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [query, status, filters.body, filters.version, filters.appScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const results = found.rows.filter((n) => !exclude?.has(n.id));
  const pickable = !found.loading && found.query === query;
  return (
    <div className="flex flex-col">
      <div role="group" aria-label="核对状态筛选" className="flex gap-1 border-b border-border bg-background p-2">
        {([
          ["all", "全部"],
          ["verified", "已核对"],
          ["unverified", "未核对"],
        ] as const).map(([value, label]) => (
          <Button key={value} type="button" size="sm" variant={status === value ? "secondary" : "ghost"}
            aria-pressed={status === value} onClick={() => setStatus(value)} className="flex-1">
            {label}
          </Button>
        ))}
        {onClose && <Button type="button" size="sm" variant="ghost" aria-label="关闭" title="关闭" onClick={onClose} className="px-2"><X className="h-4 w-4" /></Button>}
      </div>
      <div className="sticky top-0 z-20 border-b border-border bg-background p-2" onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter' && !event.nativeEvent.isComposing && pickable && results.length === 1 && results[0]) onPick(results[0]); }}>
        <NoteFilters value={filters} onChange={setFilters} label="注释" versions={versions.length ? versions : noteVersionOptions(found.rows)} />
      </div>
      <div className="h-72 resize-y overflow-y-auto overscroll-contain p-1">
        {found.loading && results.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">搜索中…</p> : found.error ? <p className="py-6 text-center text-sm text-destructive">{found.error}</p> : results.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">没有找到注释</p> :
          results.map((n) => (
            <div key={`${found.query ?? ""}|${n.id}`} data-note-id={n.id} className={pickable ? "flex flex-wrap items-center gap-1" : "pointer-events-none flex flex-wrap items-center gap-1 opacity-50"}>
            <Button type="button" variant="ghost" disabled={!pickable} onClick={() => { const id = n.id; const row = found.rows.find((r) => r.id === id); if (pickable && row) onPick(row); }} className="flex h-auto w-full justify-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm font-normal">
              <span className="min-w-0 truncate">{n.title}{n.version ? ` · v${displayNoteVersion(n.version)}` : " · 未设置版本"} · #{n.id}</span>
              <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{n.verified ? "已手动核对" : "未手动核对"}</span>
            </Button>
            <NoteUniquenessSelect id={n.id} value={n.uniqueness} />
            </div>
          ))}
        {results.length >= 60 && <p className="px-2 py-1 text-xs text-muted-foreground">只显示最新 60 条，请输入更多字缩小范围</p>}
      </div>
    </div>
  );
}
