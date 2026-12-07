import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverAnchor } from '@/components/ui/popover';
import { readInspectorNoteById, listRelatedNotes, linkRelatedNote } from '@/lib/inspector-notes.functions';
import type { Mark } from '@/features/inspector/note-marks';
import { ReferenceNoteEditor, type ReferenceNote } from './ReferenceNoteEditor';
import { openRelatedNote } from '@/features/inspector/note-body-anchor';
import { referenceOccurrences, referenceIsLinked } from '@/features/inspector/note-references';
import { referenceMatchesQuery } from '@/features/inspector/note-search';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
export { referenceAt } from '@/features/inspector/note-references';

export function noteReferences(text: string) {
  return [...new Map(referenceOccurrences(text).map(ref => [ref.id, { id: ref.id, title: ref.title }])).values()];
}
type Loaded = ReferenceNote;
type Linked = { id: string; relationTypes?: string[] | undefined };
type Row = { top: number; height: number; refs: ReturnType<typeof referenceOccurrences> };

export function NoteReferences({ text, open, onOpen, depth = 0, noteId, editorRoot, onJump }: {
  text: string; open?: string | undefined; onOpen: (id: string | undefined) => void;
  depth?: number; noteId?: string | undefined; editorRoot: React.RefObject<HTMLDivElement | null>;
  onJump?: ((start: number, end: number) => void) | undefined;
}) {
  const refs = React.useMemo(() => referenceOccurrences(text), [text]);
  const referenceIds = [...new Set(refs.map(ref => ref.id))].join(',');
  const [openIds, setOpenIds] = React.useState<string[]>([]);
  const openNote = (id: string) => setOpenIds(current => current.includes(id) ? current : [...current, id]);
  const [links, setLinks] = React.useState<Linked[]>();
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState<string>();
  const [rows, setRows] = React.useState<Row[]>([]);
  const [height, setHeight] = React.useState(0);
  const [query, setQuery] = React.useState('');
  const matches = React.useMemo(() => refs.filter(ref => referenceMatchesQuery(ref, query)), [refs, query]);
  const locate = (start: number, end: number) => { onJump?.(start, end); setQuery(''); };
  React.useEffect(() => {
    if (!open) return;
    setOpenIds(current => current.includes(open) ? current : [...current, open]);
    onOpen(undefined);
  }, [open, onOpen]);
  React.useEffect(() => {
    setLinks(undefined); setError('');
    if (!noteId || !refs.length) return;
    let live = true;
    const refresh = () => {
      void listRelatedNotes({ data: { id: noteId } }).then(result => {
        if (!live) return;
        if (result.error) { setLinks(undefined); setError(result.error); }
        else { setLinks(result.notes); setError(''); }
      }, cause => { if (live) { setLinks(undefined); setError(String(cause)); } });
    };
    refresh();
    const root = editorRoot.current;
    let visible = !!root?.getClientRects().length;
    const visibility = new MutationObserver(() => {
      const next = !!root?.getClientRects().length;
      if (next && !visible) refresh();
      visible = next;
    });
    for (let parent = root?.parentElement; parent; parent = parent.parentElement) {
      visibility.observe(parent, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    window.addEventListener('inspector-note-corrected', refresh);
    return () => { live = false; visibility.disconnect(); window.removeEventListener('inspector-note-corrected', refresh); };
  }, [noteId, referenceIds, editorRoot]);

  React.useLayoutEffect(() => {
    const root = editorRoot.current;
    if (!root || !refs.length) { setRows([]); return; }
    let frame = 0;
    const measure = () => {
      const input = root.querySelector<HTMLElement>('textarea, [role="textbox"]');
      const mirror = root.querySelector<HTMLElement>('[data-reference-mirror]') ?? input;
      if (!input || !mirror) return;
      const rootBox = root.getBoundingClientRect();
      const inputBox = input.getBoundingClientRect();
      const zoom = root.offsetWidth ? rootBox.width / root.offsetWidth : 1;
      setHeight((inputBox.bottom - rootBox.top) / zoom);
      const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
      const nodes: { node: Node; start: number; end: number }[] = [];
      let combined = ''; let node = walker.nextNode();
      while (node) {
        const start = combined.length;
        combined += node.textContent ?? '';
        nodes.push({ node, start, end: combined.length }); node = walker.nextNode();
      }
      const positions = referenceOccurrences(combined);
      const next: Row[] = [];
      const lineHeight = parseFloat(getComputedStyle(input).lineHeight) || 20;
      for (const position of positions) {
        const entry = nodes.find(item => item.start <= position.start && position.start < item.end);
        if (!entry) continue;
        const range = document.createRange();
        range.setStart(entry.node, position.start - entry.start);
        range.setEnd(entry.node, Math.min(position.start - entry.start + 1, entry.end - entry.start));
        const rect = range.getBoundingClientRect();
        const top = (rect.top - rootBox.top) / zoom - (mirror === input ? 0 : input.scrollTop - mirror.scrollTop);
        if (rect.bottom < inputBox.top || rect.top >= inputBox.bottom) continue;
        const ref = refs.find(item => item.id === position.id && item.title === position.title) ?? position;
        const row = next.find(item => Math.abs(item.top - top) < 2);
        if (row) row.refs.push(ref); else next.push({ top, height: lineHeight, refs: [ref] });
      }
      setRows(next);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    schedule();
    const resize = new ResizeObserver(schedule); resize.observe(root);
    const mutations = new MutationObserver(schedule); mutations.observe(root, { subtree: true, childList: true, characterData: true });
    root.addEventListener('scroll', schedule, true);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); mutations.disconnect(); root.removeEventListener('scroll', schedule, true); };
  }, [text, refs, editorRoot]);

  const associate = async (id: string) => {
    if (!noteId || !links || busy || referenceIsLinked(links, id)) return;
    setBusy(id); setError('');
    try {
      const result = await linkRelatedNote({ data: { id: noteId, otherId: id, relationType: 'b57' } });
      if (result.error || !result.notes) throw new Error(result.error || '关联失败');
      setLinks(result.notes);
      window.dispatchEvent(new CustomEvent('inspector-note-corrected', { detail: { id: noteId } }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(undefined); }
  };
  if (!refs.length && !openIds.length) return null;
  return <div className="relative min-w-0 border-l border-border" style={{ height }} data-inspector-passthrough data-testid="note-reference-sidebar">
    <div className="relative z-10 bg-background pl-1" data-testid="note-reference-search">
      <div className="flex min-w-0 items-center gap-1">
        <Search className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
        <Input type="search" aria-label="搜索当前关联编号或标题" placeholder="编号 / 标题" value={query} className="h-8 min-w-0 text-xs" onChange={event => setQuery(event.target.value)} />
      </div>
      {query.trim() && <div className="max-h-40 overflow-auto border-b border-border" aria-label="关联搜索结果">
        <p role="status" className="py-1 text-xs text-muted-foreground">{matches.length ? `${matches.length} 处匹配` : '没有匹配结果'}</p>
        {matches.map(ref => <div key={ref.start} className="border-t border-border py-1 text-xs">
          <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal break-words px-1 py-1 text-left text-xs" title={`定位 #${ref.id}(${ref.title})`} onClick={() => locate(ref.start, ref.end)}>#{ref.id}{ref.title ? `(${ref.title})` : ''}</Button>
          <div className="flex flex-wrap gap-1">
            <Button type="button" variant="outline" size="sm" className="h-auto px-1 py-0.5 text-xs" onClick={() => locate(ref.start, ref.end)}>定位</Button>
            <Button type="button" variant="outline" size="sm" className="h-auto px-1 py-0.5 text-xs" onClick={() => openNote(ref.id)}>查看</Button>
          </div>
        </div>)}
      </div>}
    </div>
    {rows.map((row, index) => <div key={index} className="note-reference-row absolute left-0 right-0 flex items-start gap-2 overflow-x-auto whitespace-nowrap pl-1" style={{ top: row.top, height: row.height }} data-reference-row>
      {row.refs.map((ref, occurrence) => <div className="shrink-0" key={`${ref.id}-${occurrence}`}>
        <Button type="button" variant="ghost" className="h-auto justify-start p-0 text-xs" title={`#${ref.id}(${ref.title})`} data-reference-title onClick={() => openNote(ref.id)}>#{ref.id}{ref.title ? `(${ref.title})` : ''}</Button>
        <div className="note-reference-actions flex items-center gap-1">
        <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => openNote(ref.id)}>查看内容</Button>
        {noteId && <>
          <Button type="button" size="sm" variant="outline" className={`shrink-0${links && referenceIsLinked(links, ref.id) ? ' text-inspector-linked hover:text-inspector-linked' : ''}`} disabled={!links || !referenceIsLinked(links, ref.id)} onClick={() => {
            if (!openRelatedNote(ref.id, noteId)) setError('该笔记已关联，但当前没有展开其关联列表。');
          }}>查看关联笔记</Button>
          {links && !referenceIsLinked(links, ref.id) && <>
            <span className="shrink-0 text-destructive">(未关联)</span>
            <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={!!busy} onClick={() => void associate(ref.id)}>{busy === ref.id ? '关联中…' : '点击关联'}</Button>
          </>}
        </>}
        </div>
      </div>)}
    </div>)}
    {error && <p role="alert" className="absolute bottom-0 bg-background text-xs text-destructive">{error}</p>}
    {openIds.map(id => <ReferenceNotePopup key={id} id={id} depth={depth} onClose={() => setOpenIds(current => current.filter(value => value !== id))} />)}
  </div>;
}

function ReferenceNotePopup({ id, depth, onClose }: { id: string; depth: number; onClose: () => void }) {
  const [note, setNote] = React.useState<Loaded | { error: string }>();
  const [drag, setDrag] = React.useState({ x: 0, y: 0 });
  React.useEffect(() => {
    let live = true;
    readInspectorNoteById({ data: { id } }).then(result => {
      if (live) setNote(result.note ?? { error: result.error || '读取失败' });
    }, cause => { if (live) setNote({ error: String(cause) }); });
    return () => { live = false; };
  }, [id]);
  const startDrag = (event: React.PointerEvent) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target)) return;
    if (target.closest('button,input,textarea,select,a,label,[role=button],[role=option],[role=switch],[role=tab],[role=combobox],[role=checkbox],[contenteditable=""],[contenteditable=true],[data-no-drag]')) return;
    if (event.nativeEvent.offsetX > target.clientWidth && target.clientWidth > 0) return;
    const sx = event.clientX - drag.x, sy = event.clientY - drag.y;
    let dragging = false;
    const move = (e: PointerEvent) => {
      if (!dragging) {
        if (Math.abs(e.clientX - event.clientX) + Math.abs(e.clientY - event.clientY) < 4) return;
        dragging = true;
        window.getSelection()?.removeAllRanges();
        document.body.style.userSelect = 'none';
      }
      setDrag({ x: e.clientX - sx, y: e.clientY - sy });
    };
    const up = () => {
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  return <Popover open>
      <PopoverAnchor asChild><span className="absolute left-0 top-0" /></PopoverAnchor>
      <PopoverContent data-rw-inspector data-inspector-passthrough data-note-popup-id={id} side="bottom" align="end" className="z-[10003] max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[min(56rem,90vw)] overflow-auto p-3" style={{ translate: `${drag.x}px ${drag.y}px` }} title="弹窗空白处可拖动 / Drag blank areas to move" onOpenAutoFocus={event => event.preventDefault()} onPointerDown={startDrag} onInteractOutside={event => event.preventDefault()} onEscapeKeyDown={event => event.preventDefault()}>
        <div className="mb-2 flex cursor-move touch-none select-none items-start justify-between gap-2 text-xs font-medium" title="拖拽移动 / Drag to move">
          <span>#{id}{note && 'title' in note ? `(${note.title})` : ''}</span>
          <Button type="button" size="sm" variant="ghost" onPointerDown={event => event.stopPropagation()} onClick={onClose}>收起</Button>
        </div>
        {!note ? <p className="text-xs text-muted-foreground">读取中…</p> : 'error' in note ? <p role="alert" className="text-xs text-destructive">{note.error}</p>
          : <ReferenceNoteEditor key={note.id} note={note} depth={depth} onSaved={setNote} />}
      </PopoverContent>
    </Popover>;
}
