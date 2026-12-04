import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setInspectorNoteAppScope, setInspectorNoteCategory } from "@/lib/inspector-notes.functions";
import { NOTE_APP_SCOPES, NOTE_CATEGORIES, NOTE_CATEGORY_CHANGED } from "@/features/inspector/note-category";
import type { CCTNote } from "@/features/inspector/cct-notes";

export function NoteCategoryFilter({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <Select value={value} onValueChange={onChange}>
    <SelectTrigger aria-label={label} className="h-8 w-44 shrink-0"><SelectValue /></SelectTrigger>
    <SelectContent data-rw-inspector className="z-[10001]">
      <SelectItem value="all">全部类型</SelectItem>
      {NOTE_CATEGORIES.map(([code, title]) => <SelectItem key={code} value={code}>{title}</SelectItem>)}
    </SelectContent>
  </Select>;
}

export function NoteCategorySelect({ id, value, disabled, label }: { id: string; value?: string | undefined; disabled?: boolean | undefined; label?: string }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return <div className="flex shrink-0 flex-col gap-1" data-rw-inspector>
    <Select value={value || "a58"} disabled={disabled || saving} onValueChange={async (category) => {
      setSaving(true); setError("");
      try {
        const result = await setInspectorNoteCategory({ data: { id, category } }) as { note?: CCTNote; error?: string };
        if (result.error || !result.note) throw new Error(result.error || "类别保存失败");
        window.dispatchEvent(new CustomEvent(NOTE_CATEGORY_CHANGED, { detail: { id, category: result.note.category || category } }));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally { setSaving(false); }
    }}>
      <SelectTrigger aria-label={label || `笔记 #${id} 类型`} className="h-8 w-44"><SelectValue /></SelectTrigger>
      <SelectContent data-rw-inspector className="z-[10001]">
        {NOTE_CATEGORIES.map(([code, title]) => <SelectItem key={code} value={code}>{title}</SelectItem>)}
      </SelectContent>
    </Select>
    {error && <span role="alert" className="max-w-44 text-xs text-destructive">{error}</span>}
  </div>;
}

export function NoteAppScopeSelect({ id, value, disabled }: { id: string; value?: string | undefined; disabled?: boolean | undefined }) {
  const [current, setCurrent] = useState(value || "b55");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setCurrent(value || "b55"); }, [id, value]);
  return <div className="flex shrink-0 flex-col gap-1" data-rw-inspector>
    <Select value={current} disabled={disabled || saving} onValueChange={async (appScope) => {
      const previous = current;
      setCurrent(appScope); setSaving(true); setError("");
      try {
        const result = await setInspectorNoteAppScope({ data: { id, appScope } }) as { note?: CCTNote; error?: string };
        if (result.error || !result.note) throw new Error(result.error || "App分类保存失败");
        window.dispatchEvent(new CustomEvent("inspector-note-app-scope-changed", { detail: { id, appScope: result.note.appScope || appScope } }));
      } catch (cause) {
        setCurrent(previous);
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally { setSaving(false); }
    }}>
      <SelectTrigger aria-label={`笔记 #${id} App分类`} className="h-8 w-36"><SelectValue /></SelectTrigger>
      <SelectContent data-rw-inspector className="z-[10001]">
        {NOTE_APP_SCOPES.map(([code, title]) => <SelectItem key={code} value={code}>{title}</SelectItem>)}
      </SelectContent>
    </Select>
    {error && <span role="alert" className="max-w-36 text-xs text-destructive">{error}</span>}
  </div>;
}
