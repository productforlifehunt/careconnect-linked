import { useEffect, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { setInspectorNoteUniqueness } from '@/lib/inspector-notes.functions';

export function NoteUniquenessSelect({ id, value, disabled }: { id: string; value?: string | undefined; disabled?: boolean | undefined }) {
  const [current, setCurrent] = useState(value === 'b55' ? 'b55' : 'b56');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setCurrent(value === 'b55' ? 'b55' : 'b56'); }, [id, value]);
  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; uniqueness: string }>).detail;
      if (detail.id === id) setCurrent(detail.uniqueness);
    };
    window.addEventListener('inspector-note-uniqueness-changed', changed);
    return () => window.removeEventListener('inspector-note-uniqueness-changed', changed);
  }, [id]);
  return <div className="flex shrink-0 flex-col gap-1" data-rw-inspector>
    <Select value={current} disabled={disabled || saving} onValueChange={async uniqueness => {
      setSaving(true); setError('');
      try {
        const result = await setInspectorNoteUniqueness({ data: { id, uniqueness } });
        if (result.error || !result.note) throw new Error(result.error || '唯一性核对保存失败');
        setCurrent(result.note.uniqueness || 'b56');
        window.dispatchEvent(new CustomEvent('inspector-note-uniqueness-changed', { detail: { id, uniqueness: result.note.uniqueness } }));
      } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
      finally { setSaving(false); }
    }}>
      <SelectTrigger aria-label={`笔记 #${id} 唯一性核对`} className="h-8 w-48"><SelectValue /></SelectTrigger>
      <SelectContent data-rw-inspector className="z-[10001]">
        <SelectItem value="b55">唯一性核对：已核对</SelectItem>
        <SelectItem value="b56">唯一性核对：未核对</SelectItem>
      </SelectContent>
    </Select>
    {error && <span role="alert" className="max-w-48 text-xs text-destructive">{error}</span>}
  </div>;
}