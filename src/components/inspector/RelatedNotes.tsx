import { NoteUniquenessSelect } from './NoteUniquenessSelect';
import { SortableNotes, SortableNote, NoteDragHandle } from './SortableNotes';
import { moveNote, sortRelatedNotes, type NoteOrderGroup } from '@/features/inspector/note-order';
import { inspectorNotesCache } from "@/features/inspector/notes-cache";
import { getWPToken } from "@/services/wp-auth";
import { legacyNoteMarks, type Mark } from "@/features/inspector/note-marks";
/** REL325 related manual notes for the current CCT324 note: collapsed list, link/unlink/create, and an AI conflict check. */
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Link2, Plus, Sparkles, Unlink, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NoteFilters } from './NoteFilters';
import { NoteVersionInput } from './NoteVersionInput';
import { emptyNoteFilters, filterNotes, noteVersionOptions, displayNoteVersion } from '@/features/inspector/note-filters';
import { Textarea } from "@/components/ui/textarea";
import { NoteTextarea } from "./NoteTextarea";
import { NoteBodyAnchor } from "./NoteBodyAnchor";
import { scrollToNoteBody, OPEN_RELATED_NOTE } from "@/features/inspector/note-body-anchor";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NoteSearchList } from "./NoteSearchList";
import { NoteAppScopeSelect, NoteCategoryFilter, NoteCategorySelect } from "./NoteCategorySelect";
import { filterNoteCategory, NOTE_CATEGORY_CHANGED } from "@/features/inspector/note-category";
import { reorderInspectorRelatedNotes, duplicateInspectorNoteVersion, linkRelatedNote, listRelatedNotes, unlinkRelatedNote, updateRelatedNote } from "@/lib/inspector-notes.functions";
import { explainReadWrite } from "@/lib/inspector-ai.functions";
import type { ConflictReport } from '@/features/inspector/conflict-report';
import type { CCTNote } from '@/features/inspector/cct-notes';
import { ConflictReportView } from './ConflictReportView';

type Related = { order?: Record<string, number>; category?: string | undefined; appScope?: string | undefined; uniqueness?: string | undefined; relationTypes?: string[] | undefined; marks?: Mark[] | undefined; id: string; title: string; version: string; text: string; side: "parent" | "child"; todo: boolean; aiLocked?: boolean | undefined; verified: boolean; relationVerified: boolean; relationDetails: string };
type Edit = { marks?: Mark[] | undefined; title: string; version: string; text: string; todo: boolean; aiLocked?: boolean | undefined; verified: boolean; relationVerified: boolean; relationDetails: string };

type RelatedNotesProps = { noteId: string; relationType?: "b56" | "b57" | "b58" };
type RelatedSource = { notes: Related[]; loading?: boolean; error?: string | undefined };

export function RelatedNotes({ noteId, relationType }: RelatedNotesProps) {
  const [source, setSource] = useState<RelatedSource>({ notes: [], loading: true });
  useEffect(() => {
    const changed = (event: Event) => {
      const { id, uniqueness } = (event as CustomEvent<{ id: string; uniqueness: string }>).detail;
      setSource(current => ({ ...current, notes: current.notes.map(note => note.id === id ? { ...note, uniqueness } : note) }));
    };
    window.addEventListener('inspector-note-uniqueness-changed', changed);
    return () => window.removeEventListener('inspector-note-uniqueness-changed', changed);
  }, []);

  useEffect(() => {
    const changed = (event: Event) => {
      const { id, appScope } = (event as CustomEvent<{ id: string; appScope: string }>).detail;
      setSource(current => ({ ...current, notes: current.notes.map(note => note.id === id ? { ...note, appScope } : note) }));
    };
    window.addEventListener('inspector-note-app-scope-changed', changed);
    return () => window.removeEventListener('inspector-note-app-scope-changed', changed);
  }, []);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; notes?: Related[] }>).detail;
      if (detail?.id === noteId && detail.notes) {
        setSource({ notes: detail.notes });
        return;
      }
      setRevision(value => value + 1);
    };
    const changed = (event: Event) => {
      const { id, category } = (event as CustomEvent<{ id: string; category: string }>).detail;
      setSource(current => ({ ...current, notes: current.notes.map(note => note.id === id ? { ...note, category } : note) }));
    };
    window.addEventListener('inspector-note-corrected', refresh);
    window.addEventListener(NOTE_CATEGORY_CHANGED, changed);
    return () => {
      window.removeEventListener('inspector-note-corrected', refresh);
      window.removeEventListener(NOTE_CATEGORY_CHANGED, changed);
    };
  }, [noteId]);
  useEffect(() => {
    let live = true;
    setSource({ notes: [], loading: true });
    listRelatedNotes({ data: { id: noteId } }).then(result => {
      if (live) setSource({ notes: result.notes, error: result.error });
    }).catch(error => { if (live) setSource({ notes: [], error: String(error) }); });
    return () => { live = false; };
  }, [noteId, revision]);
  const onNotes = (notes: Related[]) => setSource({ notes });
  return relationType === "b58" ? <div className="space-y-2">
    <RelatedNotesPanel key={`${noteId}-data`} noteId={noteId} relationType="b58" section="data" source={source} onNotes={onNotes} />
    <RelatedNotesPanel key={`${noteId}-pages`} noteId={noteId} relationType="b58" section="pages" source={source} onNotes={onNotes} />
    <RelatedNotesPanel key={`${noteId}-elements`} noteId={noteId} relationType="b58" section="elements" source={source} onNotes={onNotes} />
    <RelatedNotesPanel key={`${noteId}-static`} noteId={noteId} relationType="b58" section="static" source={source} onNotes={onNotes} />
  </div> : <RelatedNotesPanel key={noteId} noteId={noteId} {...(relationType ? { relationType } : {})} source={source} onNotes={onNotes} />;
}

function RelatedNotesPanel({ noteId, relationType, section, source, onNotes }: RelatedNotesProps & {
  section?: "data" | "pages" | "elements" | "static";
  source: RelatedSource;
  onNotes: (notes: Related[]) => void;
}) {
  const list = listRelatedNotes; const link = linkRelatedNote;
  const unlink = unlinkRelatedNote; const update = updateRelatedNote;
  const duplicate = duplicateInspectorNoteVersion;
  const [edits, setEdits] = useState<Record<string, Edit>>({}); const compare = explainReadWrite;
  const [notes, setNotes] = useState<Related[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const bodyAnchor = useId().replace(/:/g, "");
  const [showAll, setShowAll] = useState(false);
  const visibleIds = useRef(new Set<string>()); const rootRef = useRef<HTMLDivElement>(null);
  const [filters, setFilters] = useState(emptyNoteFilters);
  const [categoryFilter, setCategoryFilter] = useState("all");
  useEffect(() => {
    const changed = (event: Event) => {
      const { id, category } = (event as CustomEvent<{ id: string; category: string }>).detail;
      setNotes((items) => items.map((item) => item.id === id ? { ...item, category } : item));
    };
    window.addEventListener(NOTE_CATEGORY_CHANGED, changed);
    return () => window.removeEventListener(NOTE_CATEGORY_CHANGED, changed);
  }, []);
  useEffect(() => {
    const go = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; ownerId?: string; handled?: boolean }>).detail;
      if ((detail.ownerId && detail.ownerId !== noteId) || detail.handled || !visibleIds.current.has(detail.id) || !rootRef.current?.getClientRects().length) return;
      detail.handled = true;
      setFilters(emptyNoteFilters); setCategoryFilter("all"); setShowAll(true);
      setOpen((o) => ({ ...o, [detail.id]: true }));
      scrollToNoteBody(`${bodyAnchor}-body-${detail.id}`);
    };
    window.addEventListener(OPEN_RELATED_NOTE, go);
    return () => window.removeEventListener(OPEN_RELATED_NOTE, go);
  }, [bodyAnchor, noteId]);
  const [state, setState] = useState<{ loading?: boolean; busy?: boolean; activity?: string | undefined; error?: string | undefined; success?: string | undefined }>({ loading: true });
  const [pick, setPick] = useState(false);
  const [draft, setDraft] = useState<{ marks?: Mark[] | undefined; title: string; version: string; text: string; todo: boolean; relationVerified: boolean; relationDetails: string } | null>(null);
  const [ai, setAi] = useState<{ loading?: boolean; report?: ConflictReport; error?: string }>({});
  const [copyVersion, setCopyVersion] = useState<Record<string, string>>({});
  const [copyState, setCopyState] = useState<{ sourceId: string; version: string; note?: CCTNote; error?: string; saving?: boolean } | null>(null);
  const active = useRef(noteId); active.current = noteId;
  useEffect(() => {
    setNotes(source.notes);
    setState(current => ({ ...current, loading: !!source.loading, error: source.error }));
  }, [source]);

  const run = async (fn: () => Promise<{ notes?: Related[]; error?: string }>, success = "操作成功", activity = "正在保存修改…"): Promise<boolean> => {
    const id = noteId; setState({ busy: true, activity });
    try {
      const r = await fn(); if (active.current !== id) return false;
      if (r.notes) {
        r.notes.forEach((note) => inspectorNotesCache.put(getWPToken() || "", { ...note, key: `cct|${note.id}`, updatedAt: "" }));
        setNotes(r.notes); onNotes(r.notes); setState({ success }); setAi({});
        window.dispatchEvent(new CustomEvent('inspector-note-corrected', { detail: { id, notes: r.notes } }));
        return true; }
      setState({ error: r.error || "失败" }); return false;
    } catch (e) { if (active.current === id) setState({ error: String(e) }); return false; }
    finally { if (active.current === id) setState((current) => ({ ...current, busy: false, activity: undefined })); }
  };
  const createVersion = async (note: Related) => {
    const version = displayNoteVersion(copyVersion[note.id] || "");
    if (!version) return;
    setCopyState({ sourceId: note.id, version, saving: true });
    setState({ busy: true, activity: `正在创建 v${version} 并更新关联列表…` });
    try {
      const result = await duplicate({ data: { id: note.id, version } });
      if (!result.note) throw new Error(result.error || "新版本创建失败。");
      const refreshed = await list({ data: { id: noteId } });
      if (refreshed.error) throw new Error(refreshed.error);
      if (active.current !== noteId) return;
      setNotes(refreshed.notes || []);
      onNotes(refreshed.notes || []);
      setCopyState({ sourceId: note.id, version, note: result.note });
      setCopyVersion((current) => ({ ...current, [note.id]: "" }));
      setState({ success: "新版本已创建，所有原有直接关联已复制。" });
    } catch (error) {
      setCopyState({ sourceId: note.id, version, error: error instanceof Error ? error.message : String(error) });
      setState({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      if (active.current === noteId) setState((current) => ({ ...current, busy: false, activity: undefined }));
    }
  };
  const linked = new Set([noteId, ...notes.map((n) => n.id)]);
  const busy = state.loading || state.busy;
  const relationNotes = relationType ? notes.filter((note) => note.relationTypes?.includes(relationType)) : notes;
  const orderGroup: NoteOrderGroup = section === "data" ? "b58-data" : section === "pages" ? "b58-pages" : section === "elements" ? "b58-elements" : section === "static" ? "b58-static" : relationType === "b56" || relationType === "b57" ? relationType : "all";
  const visibleNotes = sortRelatedNotes(section ? relationNotes.filter(note => section === "data" ? note.category === "a56" : section === "pages" ? note.category === "a60" : section === "static" ? note.category === "a61" : note.category !== "a56" && note.category !== "a60" && note.category !== "a61") : relationNotes, noteId, orderGroup);
  visibleIds.current = new Set(visibleNotes.map((n) => n.id));
  const categoryNotes = filterNoteCategory(visibleNotes, categoryFilter);
  const matchedNotes = filterNotes(categoryNotes, filters);
  const displayedNotes = showAll ? matchedNotes : matchedNotes.slice(0, 2);
  const relationLabel = section === "data" ? "相关数据类型笔记" : section === "pages" ? "相关页面笔记" : section === "elements" ? "相关动态读写元素笔记" : section === "static" ? "相关静态读写元素笔记" : relationType === "b56" ? "优先核对笔记" : relationType === "b57" ? "引用笔记" : "关联注释";

  return (
    <div ref={rootRef} className="space-y-2 rounded-md border p-2" data-rw-inspector data-note-section={section}>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">
        {relationLabel} ·{" "}
        {state.loading ? "读取中…" : `${visibleNotes.length} 条`}
      </p><NoteCategoryFilter value={categoryFilter} label={`${relationLabel}类型筛选`} onChange={(value) => { setCategoryFilter(value); setShowAll(false); }} /></div>
      <NoteFilters value={filters} label={relationLabel} versions={noteVersionOptions(visibleNotes)} onChange={value => { setFilters(value); setShowAll(false); }} />
      {(filters.title || filters.body || filters.version || filters.appScope || categoryFilter !== "all") && !state.loading && <p className="text-sm text-muted-foreground" role="status">{matchedNotes.length ? `找到 ${matchedNotes.length} 条` : "没有匹配的笔记"}</p>}
      <SortableNotes ids={displayedNotes.map(note => note.id)} onMove={(from, to) => {
        if (busy) return;
        const reordered = moveNote(visibleNotes, from, to);
        void run(() => reorderInspectorRelatedNotes({ data: { id: noteId, group: orderGroup, ids: reordered.map(note => note.id) } }), "笔记顺序已保存。", "正在保存笔记顺序…");
      }}>
      {displayedNotes.map((n) => (
        <SortableNote key={`${n.side}-${n.id}`} id={n.id} disabled={!!busy} className="rounded border">
          <div className="flex flex-wrap items-start gap-1 p-1">
            <NoteDragHandle id={n.id} disabled={!!busy} />
            <Button
              type="button"
              variant="ghost"
              aria-expanded={!!open[n.id]}
              className="h-auto w-full min-w-0 justify-start whitespace-normal rounded-none p-2 text-left"
              onClick={() => setOpen((o) => ({ ...o, [n.id]: !o[n.id] }))}
            >
              {open[n.id] ? (
                <ChevronDown className="mt-0.5 h-3 w-3 shrink-0" />
              ) : (
                <ChevronRight className="mt-0.5 h-3 w-3 shrink-0" />
              )}
              <span>
                <span className="text-muted-foreground">#{n.id} · </span>
                {n.title}
                <span className="font-medium text-primary"> · {n.version ? `v${displayNoteVersion(n.version)}` : "未设置版本"}</span>
                {n.todo && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">待完成</span>}
                <span className="text-muted-foreground">
                  {" "}
                  · {n.verified ? "已手动核对" : "未手动核对"} · 关联
                  {n.relationVerified ? "已核对" : "未核对"}
                </span>
              </span>
            </Button>
            <NoteBodyAnchor target={`${bodyAnchor}-body-${n.id}`} onOpen={() => setOpen((o) => ({ ...o, [n.id]: true }))} />
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setCopyState(null); setCopyVersion((current) => ({ ...current, [n.id]: current[n.id] || "" })); setCopyState({ sourceId: n.id, version: "" }); }}>
              <Copy className="mr-1 h-3 w-3" />复制版本
            </Button>
            <div className="flex items-start gap-1">
            <NoteCategorySelect id={n.id} value={n.category} disabled={busy} />
            <NoteAppScopeSelect id={n.id} value={n.appScope} disabled={busy} />
                <NoteUniquenessSelect id={n.id} value={n.uniqueness} disabled={busy} />
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(() =>
                  unlink({
                    data:
                      n.side === "parent"
                        ? { id: noteId, parent: n.id, child: noteId, ...(relationType ? { relationType } : {}) }
                        : { id: noteId, parent: noteId, child: n.id, ...(relationType ? { relationType } : {}) },
                  }),
                  "关联已取消",
                  "正在取消关联…",
                )
              }
            >
              <Unlink className="mr-1 h-3 w-3" />
              取消链接
            </Button>
            </div>
          </div>
          {copyState?.sourceId === n.id && !copyState.note && (
            <div className="flex flex-wrap items-end gap-2 border-t p-2">
              <label className="space-y-1 text-sm">
                <span>新版本号</span>
                <NoteVersionInput aria-label={`关联注释 ${n.id} 新版本号`} value={copyVersion[n.id] || ""} onChange={value => setCopyVersion((current) => ({ ...current, [n.id]: value }))} />
              </label>
              <Button size="sm" disabled={copyState.saving || !(copyVersion[n.id] || "").trim()} onClick={() => void createVersion(n)}>
                {copyState.saving ? "创建中…" : "创建新版本"}
              </Button>
              <Button size="sm" variant="ghost" disabled={copyState.saving} onClick={() => setCopyState(null)}>取消</Button>
              {copyState.error && <p role="alert" className="w-full text-destructive">新版本创建失败：{copyState.error}</p>}
            </div>
          )}
          {copyState?.sourceId === n.id && copyState.note && (
            <div className="space-y-2 border-t p-2" role="status">
              <p>新版本 v{copyState.note.version} 已创建，内容和原有直接关联已复制。是否打开新版本继续编辑？</p>
              <div className="flex gap-2">
              <Button size="sm" onClick={() => { const note = copyState.note; if (!note) return; setOpen((current) => ({ ...current, [note.id]: true })); setCopyState(null); setState({ success: "已打开新版本，可继续编辑。" }); }}>是，打开新版本</Button>
                <Button size="sm" variant="outline" onClick={() => setCopyState(null)}>否，留在当前笔记</Button>
              </div>
            </div>
          )}
          {open[n.id] && (
            <div className="space-y-2 border-t p-2">
              {(() => {
                const e = edits[n.id] || {
                  marks: n.marks,
                  title: n.title,
                  version: n.version || "",
                  text: n.text,
                  todo: n.todo,
                  aiLocked: !!n.aiLocked,
                  verified: n.verified,
                  relationVerified: n.relationVerified,
                  relationDetails: n.relationDetails,
                };
                const set = (v: Partial<Edit>) =>
                  { setState((current) => ({ ...current, success: undefined, error: undefined })); setEdits((m) => ({ ...m, [n.id]: { ...(m[n.id] || e), ...v } })); };
                const dirty =
                  JSON.stringify(e.marks ?? []) !== JSON.stringify(n.marks ?? []) ||
                  e.title !== n.title ||
                  e.version !== (n.version || "") ||
                  e.text !== n.text ||
                  e.todo !== n.todo ||
                  !!e.aiLocked !== !!n.aiLocked ||
                  e.verified !== n.verified ||
                  e.relationVerified !== n.relationVerified ||
                  e.relationDetails !== n.relationDetails;
                return (
                  <>
                    <label className="flex items-center gap-2">
                      <Switch aria-label={`关联注释 ${n.id} 严禁 AI 编辑`} checked={!!e.aiLocked}
                        disabled={busy} onCheckedChange={(aiLocked) => set({ aiLocked })} />
                      <span>严禁 AI 编辑</span>
                    </label>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(8rem,1fr)]">
                      <label className="block space-y-1 text-sm"><span>标题</span>
                        <Input aria-label="关联注释名字" value={e.title} maxLength={240} disabled={busy} onChange={(ev) => set({ title: ev.target.value })} />
                      </label>
                      <label className="block space-y-1 text-sm"><span>版本</span>
                        <NoteVersionInput aria-label="关联注释版本" value={e.version} disabled={busy} onChange={version => set({ version })} />
                      </label>
                    </div>
                    <div id={`${bodyAnchor}-body-${n.id}`} className="scroll-mt-2">
                    <NoteTextarea
                      aria-label="关联注释内容"
                      markKey={String(n.id)}
                      noteId={n.id}
                      marks={e.marks}
                      onMarksChange={(marks) => set({ marks })}
                      rows={8}
                      value={e.text}
                      disabled={busy}
                      onChange={(ev) => set({ text: ev.target.value })}
                    />
                    </div>
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={e.todo}
                        disabled={busy}
                        onCheckedChange={(todo) => set({ todo })}
                        aria-label={`关联注释 ${n.id} 待完成`}
                      />
                      <span>待完成</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={e.verified}
                        disabled={busy}
                        onCheckedChange={(v) => set({ verified: v })}
                        aria-label="关联注释已手动核对"
                      />
                      <span>{e.verified ? "已手动核对" : "未手动核对"}</span>
                    </label>
                    <fieldset className="space-y-2 rounded-md border bg-muted/20 p-3">
                      <legend className="px-1 text-sm font-medium">
                        笔记关联核对
                      </legend>
                      <label className="flex items-center gap-2">
                        <Switch
                          checked={e.relationVerified}
                          disabled={busy}
                          onCheckedChange={(v) => set({ relationVerified: v })}
                          aria-label="关联注释已手动核对笔记关联"
                        />
                        <span>
                          {e.relationVerified
                            ? "已手动核对笔记关联"
                            : "未手动核对笔记关联"}
                        </span>
                      </label>
                      <label className="block space-y-1 text-sm">
                        <span>关联核对详情</span>
                        <Textarea
                          aria-label="关联注释已手动核对笔记关联详情"
                          rows={4}
                          maxLength={100_000}
                          value={e.relationDetails}
                          disabled={busy}
                          onChange={(ev) =>
                            set({ relationDetails: ev.target.value })
                          }
                          placeholder="记录关联关系的说明或核对依据…"
                        />
                      </label>
                    </fieldset>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        disabled={busy || !dirty || !e.title.trim()}
                        onClick={async () => {
                          if (
                            await run(
                              () => update({
                                data: {
                                  id: noteId,
                                  otherId: n.id,
                                  marks: e.marks ?? legacyNoteMarks(n.id),
                                  title: e.title.trim(),
                                  version: displayNoteVersion(e.version),
                                  text: e.text,
                                  todo: e.todo,
                                  aiLocked: !!e.aiLocked,
                                  verified: e.verified,
                                  relationVerified: e.relationVerified,
                                  relationDetails: e.relationDetails,
                                },
                              }),
                              "修改成功",
                              "正在保存关联注释…",
                            )
                          )
                            setEdits((m) => {
                              const c = { ...m };
                              delete c[n.id];
                              return c;
                            });
                        }}
                      >
                        {state.busy ? "修改中…" : "保存"}
                      </Button>
                      {dirty && !state.busy && (
                        <span role="status" className="text-muted-foreground">
                          有未保存的修改
                        </span>
                      )}
                    </div>
                  </>
                );
              })()}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(() =>
                    unlink({
                      data:
                        n.side === "parent"
                          ? { id: noteId, parent: n.id, child: noteId, ...(relationType ? { relationType } : {}) }
                          : { id: noteId, parent: noteId, child: n.id, ...(relationType ? { relationType } : {}) },
                    }),
                    "关联已取消",
                    "正在取消关联…",
                  )
                }
              >
                <Unlink className="mr-1 h-3 w-3" />
                取消关联
              </Button>
            </div>
          )}
        </SortableNote>
      ))}
      </SortableNotes>
      {matchedNotes.length > 2 && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="w-full"
          aria-expanded={showAll}
          onClick={() => setShowAll((current) => !current)}
        >
          {showAll ? <ChevronRight className="mr-1 h-3 w-3" /> : <ChevronDown className="mr-1 h-3 w-3" />}
          {showAll ? "收起，只显示前 2 条" : `展开全部（共 ${matchedNotes.length} 条）`}
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <Popover open={pick} onOpenChange={setPick}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" disabled={busy}>
              <Link2 className="mr-1 h-3 w-3" />
              {relationType ? `关联${relationLabel}` : "关联已有注释"}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            data-rw-inspector
            className="z-[10001] w-80 p-0"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <NoteSearchList
              onClose={() => setPick(false)}
              exclude={relationType ? new Set([noteId, ...visibleNotes.map((note) => note.id)]) : linked}
              onPick={(c) => {
                setPick(false);
                void run(() => link({ data: { id: noteId, otherId: c.id, ...(relationType ? { relationType } : {}) } }), "关联成功，列表已更新。", `正在关联「${c.title}」…`);
              }}
            />
          </PopoverContent>
        </Popover>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            setDraft({
              marks: [],
              title: "",
              version: "",
              text: "",
              todo: false,
              relationVerified: false,
              relationDetails: "",
            })
          }
        >
          <Plus className="mr-1 h-3 w-3" />
          {relationType ? `新建${relationLabel}` : "新建关联注释"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !notes.length || ai.loading}
          onClick={async () => {
            const id = noteId;
            setAi({ loading: true });
            try {
              const r = await compare({
                data: {
                  noteId: id,
                  context: JSON.stringify({
                    page: window.location.pathname + window.location.search,
                  }),
                },
              });
              if (active.current === id)
                setAi(
                  r.report
                    ? { report: r.report }
                    : { error: r.error || "失败" },
                );
            } catch (e) {
              if (active.current === id) setAi({ error: String(e) });
            }
          }}
        >
          <Sparkles className="mr-1 h-3 w-3" />
          {ai.loading ? "AI 比较中…" : "AI 三方核对实际代码与注释"}
        </Button>
      </div>
      {state.busy && <p role="status" aria-live="polite">{state.activity || "正在处理…"}</p>}
      {state.success && !state.busy && <p role="status" className="text-emerald-700">{state.success}</p>}
      {draft && (
        <div className="space-y-2 rounded border p-2">
          <Input
            aria-label="关联注释名字"
            placeholder="名字"
            value={draft.title}
            maxLength={240}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <label className="block space-y-1 text-sm"><span>版本</span>
            <NoteVersionInput aria-label="新关联注释版本" value={draft.version} onChange={version => setDraft({ ...draft, version })} />
          </label>
          <NoteTextarea
            marks={draft.marks}
            onMarksChange={(marks) => setDraft(current => current ? { ...current, marks } : current)}
            rows={6}
            placeholder="内容"
            value={draft.text}
            onChange={(e) => { const text = e.target.value; setDraft(current => current ? { ...current, text } : current); }}
          />
          <label className="flex items-center gap-2">
            <Switch
              checked={draft.todo}
              disabled={busy}
              onCheckedChange={(todo) => setDraft({ ...draft, todo })}
              aria-label="新关联注释待完成"
            />
            <span>待完成</span>
          </label>
          <fieldset className="space-y-2 rounded-md border bg-muted/20 p-3">
            <legend className="px-1 text-sm font-medium">笔记关联核对</legend>
            <label className="flex items-center gap-2">
              <Switch
                checked={draft.relationVerified}
                onCheckedChange={(relationVerified) =>
                  setDraft({ ...draft, relationVerified })
                }
                aria-label="新关联注释已手动核对笔记关联"
              />
              <span>
                {draft.relationVerified
                  ? "已手动核对笔记关联"
                  : "未手动核对笔记关联"}
              </span>
            </label>
            <label className="block space-y-1 text-sm">
              <span>关联核对详情</span>
              <Textarea
                aria-label="新关联注释已手动核对笔记关联详情"
                rows={4}
                maxLength={100_000}
                placeholder="记录关联关系的说明或核对依据…"
                value={draft.relationDetails}
                onChange={(e) =>
                  setDraft({ ...draft, relationDetails: e.target.value })
                }
              />
            </label>
          </fieldset>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy || !draft.title.trim()}
              onClick={async () => {
                const d = draft;
                if (
                  await run(() =>
                    link({
                      data: {
                        id: noteId,
                        ...(relationType ? { relationType } : {}),
                        create: {
                          title: d.title.trim(),
                          marks: d.marks,
                          version: displayNoteVersion(d.version),
                          text: d.text,
                          todo: d.todo,
                          relationVerified: d.relationVerified,
                          relationDetails: d.relationDetails,
                        },
                      },
                    }),
                    "新注释已创建并关联，列表已更新。",
                    "正在创建并关联新注释…",
                  )
                )
                  setDraft(null);
              }}
            >
              保存并关联
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              取消
            </Button>
          </div>
        </div>
      )}
      {state.error && <p role="alert" className="text-destructive">修改失败：{state.error}</p>}
      {ai.error && <p className="text-destructive">{ai.error}</p>}
      {ai.report && <ConflictReportView report={ai.report} />}
    </div>
  );
}
