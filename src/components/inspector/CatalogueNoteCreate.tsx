import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { NOTE_APP_SCOPES } from '@/features/inspector/note-category';
import { normalizeNoteVersion } from '@/features/inspector/note-filters';
import type { Mark } from '@/features/inspector/note-marks';
import { createInspectorCatalogueNote } from '@/lib/inspector-notes.functions';
import { NoteTextarea } from './NoteTextarea';
import { NoteVersionInput } from './NoteVersionInput';
import type { CatalogueCategory } from '@/features/inspector/note-catalogue';

export function CatalogueNoteCreate({ category, onCreated, onClose }: { category: CatalogueCategory; onCreated: (id: string) => void; onClose: () => void }) {
  const label = category === 'a56' ? '新建数据类型' : category === 'a60' ? '新建页面' : category === 'a61' ? '新建静态读写元素' : '新建动态读写元素';
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [version, setVersion] = useState('');
  const [appScope, setAppScope] = useState('b55');
  const [marks, setMarks] = useState<Mark[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form aria-label={label} className="space-y-2 border-y border-border py-3" onSubmit={async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await createInspectorCatalogueNote({ data: { category, appScope, title: title.trim(), text, version: normalizeNoteVersion(version), marks } });
      if (result.error || !result.id) throw new Error(result.error || '没有返回笔记编号');
      onCreated(result.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }}>
    <Input aria-label={`${label}名称`} placeholder="笔记名称" value={title} onChange={event => setTitle(event.target.value)} disabled={busy} required />
    <div className="flex flex-wrap gap-2">
      <Select value={appScope} onValueChange={setAppScope} disabled={busy}>
        <SelectTrigger aria-label={`${label}App分类`} className="w-36"><SelectValue /></SelectTrigger>
        <SelectContent data-rw-inspector className="z-[10002]">{NOTE_APP_SCOPES.map(([code, name]) => <SelectItem key={code} value={code}>{name}</SelectItem>)}</SelectContent>
      </Select>
      <NoteVersionInput aria-label={`${label}版本`} placeholder="版本" className="w-28" value={version} onChange={setVersion} disabled={busy} />
    </div>
    <NoteTextarea aria-label={`${label}正文`} value={text} onChange={event => setText(event.target.value)} marks={marks} onMarksChange={setMarks} disabled={busy} rows={10} />
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex gap-2"><Button type="submit" disabled={busy || !title.trim()}>{busy ? '保存中…' : label}</Button><Button type="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button></div>
  </form>;
}