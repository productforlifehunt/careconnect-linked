import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { NoteTextarea } from './NoteTextarea';
import { RelatedNotes } from './RelatedNotes';
import { NoteCategorySelect, NoteAppScopeSelect } from './NoteCategorySelect';
import { NoteUniquenessSelect } from './NoteUniquenessSelect';
import { NoteVersionInput } from './NoteVersionInput';
import { updateRelatedNote } from '@/lib/inspector-notes.functions';
import type { CCTNote } from '@/features/inspector/cct-notes';
import type { Mark } from '@/features/inspector/note-marks';
import { NOTE_CATEGORY_CHANGED } from '@/features/inspector/note-category';

export type ReferenceNote = Omit<CCTNote, 'key' | 'updatedAt'>;
export function ReferenceNoteEditor({ note, depth, onSaved }: { note: ReferenceNote; depth: number; onSaved: (note: ReferenceNote) => void }) {
  const [draft, setDraft] = useState(note);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    const changed = (event: Event) => { const detail = (event as CustomEvent<{ id: string; category: string }>).detail; if (detail.id === note.id) setDraft(current => ({ ...current, category: detail.category })); };
    window.addEventListener(NOTE_CATEGORY_CHANGED, changed);
    return () => window.removeEventListener(NOTE_CATEGORY_CHANGED, changed);
  }, [note.id]);
  const save = async () => {
    setBusy(true); setStatus('');
    try {
      const result = await updateRelatedNote({ data: {
        id: note.id, otherId: note.id, title: draft.title, text: draft.text, marks: draft.marks ?? [],
        ...(draft.version === undefined ? {} : { version: draft.version }),
        todo: !!draft.todo, aiLocked: !!draft.aiLocked, verified: !!draft.verified,
        relationVerified: !!draft.relationVerified, relationDetails: draft.relationDetails ?? '',
      } });
      if (result.error) throw new Error(result.error);
      onSaved(draft); setStatus('已保存');
      window.dispatchEvent(new CustomEvent('inspector-note-corrected', { detail: { id: note.id, notes: result.notes } }));
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2" data-testid="reference-note-editor">
    <Input aria-label={`引用笔记 #${note.id} 标题`} value={draft.title} disabled={busy} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} />
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <NoteCategorySelect id={note.id} value={draft.category} disabled={busy} />
      <NoteAppScopeSelect id={note.id} value={draft.appScope} disabled={busy} />
      <NoteUniquenessSelect id={note.id} value={draft.uniqueness} disabled={busy} />
      <NoteVersionInput aria-label="引用笔记版本" value={draft.version ?? ''} disabled={busy} onChange={version => setDraft(current => ({ ...current, version }))} />
      <label className="flex items-center gap-1"><Switch aria-label="引用笔记严禁 AI 编辑" checked={!!draft.aiLocked} disabled={busy} onCheckedChange={aiLocked => setDraft(current => ({ ...current, aiLocked }))} />严禁 AI 编辑</label>
      <label className="flex items-center gap-1"><Switch aria-label="引用笔记已核对" checked={!!draft.verified} disabled={busy} onCheckedChange={verified => setDraft(current => ({ ...current, verified }))} />已核对</label>
      <label className="flex items-center gap-1"><Switch aria-label="引用笔记待完成" checked={!!draft.todo} disabled={busy} onCheckedChange={todo => setDraft(current => ({ ...current, todo }))} />待完成</label>
      <label className="flex items-center gap-1"><Switch aria-label="引用筆记关联已核对" checked={!!draft.relationVerified} disabled={busy} onCheckedChange={relationVerified => setDraft(current => ({ ...current, relationVerified }))} />关联已核对</label>
    </div>
    <NoteTextarea value={draft.text} marks={draft.marks} markKey={`ref-${depth}-${note.id}`} noteId={note.id} disabled={busy} rows={8} aria-label={`引用笔记 #${note.id} 正文`} refDepth={depth + 1}
      onChange={event => setDraft(current => ({ ...current, text: event.target.value }))} onMarksChange={(marks: Mark[]) => setDraft(current => ({ ...current, marks }))} />
    <Input aria-label="引用笔记关联核对详情" value={draft.relationDetails ?? ''} disabled={busy} onChange={event => setDraft(current => ({ ...current, relationDetails: event.target.value }))} />
    <div className="flex items-center gap-2"><Button size="sm" disabled={busy || !draft.title.trim()} onClick={() => void save()}>{busy ? '保存中…' : '保存'}</Button><span role="status" className="text-xs">{status}</span></div>
    <RelatedNotes noteId={note.id} relationType="b56" />
    <RelatedNotes noteId={note.id} relationType="b58" />
    <RelatedNotes noteId={note.id} relationType="b57" />
  </div>;
}