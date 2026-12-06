import { NoteUniquenessSelect } from './NoteUniquenessSelect';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NoteFilters } from './NoteFilters';
import { emptyNoteFilters, noteVersionOptions, displayNoteVersion } from '@/features/inspector/note-filters';
import { listInspectorCategoryNotes, deleteInspectorNote } from '@/lib/inspector-notes.functions';
import { getWPToken } from '@/services/wp-auth';
import { NOTE_CATEGORY_CHANGED } from '@/features/inspector/note-category';
import { searchNoteCatalogue, type CatalogueCategory } from '@/features/inspector/note-catalogue';
import { NoteTextarea } from './NoteTextarea';
import { NoteBodyAnchor } from './NoteBodyAnchor';
import { RelatedNotes } from './RelatedNotes';
import { NoteAppScopeSelect } from './NoteCategorySelect';
import { CatalogueNoteCreate } from './CatalogueNoteCreate';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import type { CCTNote } from '@/features/inspector/cct-notes';

export function NoteCatalogue({ category }: { category: CatalogueCategory }) {
  const queryClient = useQueryClient();
  const label = category === 'a56' ? '所有数据类型' : category === 'a60' ? '所有页面' : category === 'a61' ? '所有静态读写元素' : '所有动态读写元素';
  const [filters, setFilters] = useState(emptyNoteFilters);
  const [visible, setVisible] = useState(50);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CCTNote | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const createLabel = category === 'a56' ? '新建数据类型' : category === 'a60' ? '新建页面' : category === 'a61' ? '新建静态读写元素' : '新建动态读写元素';
  const query = useQuery({
    queryKey: ['inspector-category-notes', getWPToken(), category],
    queryFn: async () => {
      const result = await listInspectorCategoryNotes({ data: { category } });
      if (result.error) throw new Error(result.error);
      return result.notes;
    },
    staleTime: Infinity,
  });
  useEffect(() => {
    const refresh = () => { void query.refetch(); };
    window.addEventListener(NOTE_CATEGORY_CHANGED, refresh);
    window.addEventListener('inspector-note-corrected', refresh);
    return () => {
      window.removeEventListener(NOTE_CATEGORY_CHANGED, refresh);
      window.removeEventListener('inspector-note-corrected', refresh);
    };
  }, [query.refetch]);
  useEffect(() => {
    const changed = (event: Event) => {
      const { id, appScope } = (event as CustomEvent<{ id: string; appScope: string }>).detail;
      queryClient.setQueryData<CCTNote[]>(['inspector-category-notes', getWPToken(), category], current => current?.map(note => note.id === id ? { ...note, appScope } : note));
    };
    window.addEventListener('inspector-note-app-scope-changed', changed);
    return () => window.removeEventListener('inspector-note-app-scope-changed', changed);
  }, [category, queryClient]);
  useEffect(() => {
    const changed = (event: Event) => {
      const { id, uniqueness } = (event as CustomEvent<{ id: string; uniqueness: string }>).detail;
      queryClient.setQueryData<CCTNote[]>(['inspector-category-notes', getWPToken(), category], current => current?.map(note => note.id === id ? { ...note, uniqueness } : note));
    };
    window.addEventListener('inspector-note-uniqueness-changed', changed);
    return () => window.removeEventListener('inspector-note-uniqueness-changed', changed);
  }, [category, queryClient]);
  const matches = useMemo(() => searchNoteCatalogue(query.data || [], filters), [query.data, filters]);
  const versions = useMemo(() => noteVersionOptions(query.data || []), [query.data]);
  return <section className="space-y-3" aria-label={label} data-testid={`note-catalogue-${category}`}>
    <NoteFilters value={filters} label={label} versions={versions} onChange={value => { setFilters(value); setVisible(50); }} />
    <Button variant="outline" size="sm" onClick={() => setCreating(true)} disabled={creating}><Plus className="h-4 w-4" />{createLabel}</Button>
    {creating && <CatalogueNoteCreate key={category} category={category} onClose={() => setCreating(false)} onCreated={id => { setCreating(false); setFilters(emptyNoteFilters); setVisible(50); setOpen(current => ({ ...current, [id]: true })); void query.refetch(); window.dispatchEvent(new CustomEvent(NOTE_CATEGORY_CHANGED, { detail: { id, category } })); }} />}
    {query.isPending ? <p role="status" className="text-muted-foreground">读取中…</p> : query.isError ? <div className="space-y-2"><p role="alert" className="text-destructive">{query.error.message}</p><Button variant="outline" size="sm" onClick={() => void query.refetch()}>重试</Button></div> : <>
      <p role="status" className="text-muted-foreground">{filters.title || filters.body || filters.version || filters.appScope ? `找到 ${matches.length} 条 · 共 ${query.data?.length || 0} 条` : `共 ${matches.length} 条`}</p>
      {matches.slice(0, visible).map(note => <article key={note.id} className="rounded-md border border-border">
        <Button variant="ghost" className="h-auto w-full items-start justify-start gap-2 whitespace-normal p-3 text-left" aria-expanded={!!open[note.id]} onClick={() => setOpen(current => ({ ...current, [note.id]: !current[note.id] }))}>
          {open[note.id] ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="min-w-0 break-words">{note.title}<span className="block text-xs font-normal text-muted-foreground">#{note.id}{note.version ? ` · v${displayNoteVersion(note.version)}` : ''} · {note.verified ? '已手动核对' : '未手动核对'}</span></span>
        </Button>
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
          <NoteBodyAnchor target={`catalogue-${category}-body-${note.id}`} onOpen={() => setOpen(current => ({ ...current, [note.id]: true }))} />
          <NoteAppScopeSelect id={note.id} value={note.appScope} />
                <NoteUniquenessSelect id={note.id} value={note.uniqueness} />
          <Button variant="ghost" size="icon" aria-label={`删除笔记 #${note.id}`} title="删除笔记" onClick={() => { setDeleteError(''); setDeleteTarget(note); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
        {open[note.id] && <div className="space-y-3 border-t border-border p-2">
          <div id={`catalogue-${category}-body-${note.id}`} className="scroll-mt-2">
          <NoteTextarea aria-label={`笔记 #${note.id} 正文`} value={note.text} marks={note.marks} markKey={note.id} noteId={note.id} readOnly rows={16} />
          </div>
          <RelatedNotes noteId={note.id} />
        </div>}
      </article>)}
      {matches.length === 0 && <p className="text-muted-foreground">没有匹配的笔记</p>}
      {visible < matches.length && <Button variant="outline" className="w-full" onClick={() => setVisible(value => value + 50)}>显示更多（已显示 {Math.min(visible, matches.length)}/{matches.length}）</Button>}
      <Button variant="outline" size="sm" onClick={() => setCreating(true)} disabled={creating}><Plus className="h-4 w-4" />{createLabel}</Button>
    </>}
    <AlertDialog open={!!deleteTarget} onOpenChange={value => { if (!value && !deleting) setDeleteTarget(null); }}>
      <AlertDialogContent data-rw-inspector className="z-[10002]">
        <AlertDialogHeader><AlertDialogTitle>删除笔记 #{deleteTarget?.id}？</AlertDialogTitle><AlertDialogDescription>将删除「{deleteTarget?.title}」及它的现有位置和笔记关联，不能撤销。</AlertDialogDescription></AlertDialogHeader>
        {deleteError && <p role="alert" className="text-destructive">{deleteError}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel><Button variant="destructive" disabled={deleting} onClick={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id; setDeleting(true); setDeleteError('');
          try {
            const result = await deleteInspectorNote({ data: { id } }) as { deleted?: boolean; error?: string };
            if (result.error || !result.deleted) throw new Error(result.error || '删除失败');
            queryClient.setQueryData<CCTNote[]>(['inspector-category-notes', getWPToken(), category], current => current?.filter(note => note.id !== id));
            setDeleteTarget(null);
            window.dispatchEvent(new CustomEvent(NOTE_CATEGORY_CHANGED, { detail: { id, category: '' } }));
          } catch (cause) { setDeleteError(cause instanceof Error ? cause.message : String(cause)); }
          finally { setDeleting(false); }
        }}>{deleting ? '删除中…' : '删除'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}