import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { listInspectorCategoryNotes } from '@/lib/inspector-notes.functions';
import { getWPToken } from '@/services/wp-auth';
import { NOTE_CATEGORY_CHANGED } from '@/features/inspector/note-category';
import { searchNoteCatalogue, type CatalogueCategory } from '@/features/inspector/note-catalogue';
import { NoteTextarea } from './NoteTextarea';
import { RelatedNotes } from './RelatedNotes';

export function NoteCatalogue({ category }: { category: CatalogueCategory }) {
  const label = category === 'a56' ? '所有数据类型' : '所有页面/元素';
  const [search, setSearch] = useState('');
  const [composing, setComposing] = useState(false);
  const [committed, setCommitted] = useState('');
  const [visible, setVisible] = useState(50);
  const [open, setOpen] = useState<Record<string, boolean>>({});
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
  const matches = useMemo(() => searchNoteCatalogue(query.data || [], composing ? committed : search), [query.data, composing, committed, search]);
  return <section className="space-y-3" aria-label={label} data-testid={`note-catalogue-${category}`}>
    <div className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label={`搜索${label}`} placeholder="搜索名称、编号、正文或版本" className="pl-9"
        value={search}
        onChange={event => { setSearch(event.target.value); if (!composing) setCommitted(event.target.value); setVisible(50); }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={event => { setComposing(false); setCommitted(event.currentTarget.value); setSearch(event.currentTarget.value); setVisible(50); }} />
    </div>
    {query.isPending ? <p role="status" className="text-muted-foreground">读取中…</p> : query.isError ? <div className="space-y-2"><p role="alert" className="text-destructive">{query.error.message}</p><Button variant="outline" size="sm" onClick={() => void query.refetch()}>重试</Button></div> : <>
      <p role="status" className="text-muted-foreground">{search.trim() ? `找到 ${matches.length} 条 · 共 ${query.data?.length || 0} 条` : `共 ${matches.length} 条`}</p>
      {matches.slice(0, visible).map(note => <article key={note.id} className="rounded-md border border-border">
        <Button variant="ghost" className="h-auto w-full items-start justify-start gap-2 whitespace-normal p-3 text-left" aria-expanded={!!open[note.id]} onClick={() => setOpen(current => ({ ...current, [note.id]: !current[note.id] }))}>
          {open[note.id] ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="min-w-0 break-words">{note.title}<span className="block text-xs font-normal text-muted-foreground">#{note.id}{note.version ? ` · v${note.version}` : ''} · {note.verified ? '已手动核对' : '未手动核对'}</span></span>
        </Button>
        {open[note.id] && <div className="space-y-3 border-t border-border p-2">
          <NoteTextarea aria-label={`笔记 #${note.id} 正文`} value={note.text} marks={note.marks} markKey={note.id} readOnly rows={16} />
          <RelatedNotes noteId={note.id} />
        </div>}
      </article>)}
      {matches.length === 0 && <p className="text-muted-foreground">没有匹配的笔记</p>}
      {visible < matches.length && <Button variant="outline" className="w-full" onClick={() => setVisible(value => value + 50)}>显示更多（已显示 {Math.min(visible, matches.length)}/{matches.length}）</Button>}
    </>}
  </section>;
}