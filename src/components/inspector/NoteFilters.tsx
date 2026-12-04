import { useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { displayNoteVersion, type NoteFilters as Filters } from '@/features/inspector/note-filters';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { NOTE_APP_SCOPES } from '@/features/inspector/note-category';

function SearchField({ value, onChange, label, placeholder }: { value: string; onChange: (value: string) => void; label: string; placeholder: string }) {
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState(value);
  return <div className="relative min-w-0">
    <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    <Input type="search" aria-label={label} placeholder={placeholder} value={composing ? draft : value} className="min-w-0 pl-9"
      onChange={event => { setDraft(event.target.value); if (!composing) onChange(event.target.value); }}
      onCompositionStart={() => { setDraft(value); setComposing(true); }}
      onCompositionEnd={event => { setComposing(false); onChange(event.currentTarget.value); }} />
  </div>;
}

export function NoteFilters({ value, onChange, versions, label }: { value: Filters; onChange: (value: Filters) => void; versions: string[]; label: string }) {
  const [open, setOpen] = useState(false);
  return <div className="grid grid-cols-[minmax(0,4fr)_minmax(0,1fr)] items-start gap-2" data-testid="note-search-filters">
    <div className="min-w-0 space-y-2">
      <SearchField label={`搜索${label}`} placeholder="搜索标题或编号" value={value.title} onChange={title => onChange({ ...value, title })} />
      <SearchField label={`搜索${label}正文`} placeholder="搜索正文" value={value.body} onChange={body => onChange({ ...value, body })} />
    </div>
    <div className="min-w-0 space-y-2">
      <Select value={value.appScope || 'all'} onValueChange={appScope => onChange({ ...value, appScope: appScope === 'all' ? '' : appScope })}>
        <SelectTrigger aria-label={`${label}App分类筛选`} title="App分类" className="h-10 w-full min-w-0 gap-0 px-1 text-[10px] [&>svg]:h-3 [&>svg]:w-3"><SelectValue>{value.appScope === "b55" ? "通用" : value.appScope === "b56" ? "Notch系" : value.appScope === "b57" ? "Care系" : "全部App"}</SelectValue></SelectTrigger>
        <SelectContent data-rw-inspector className="z-[10002]">
          <SelectItem value="all">全部App</SelectItem>
          {NOTE_APP_SCOPES.map(([code, title]) => <SelectItem key={code} value={code}>{title}</SelectItem>)}
        </SelectContent>
      </Select>
      <div className="relative min-w-0">
        <Input aria-label={`${label}版本筛选`} title="版本" inputMode="decimal" placeholder="版本" className="min-w-0 pl-2 pr-7 text-xs"
          value={value.version === 'unversioned' ? '未设置' : value.version}
          onChange={event => onChange({ ...value, version: event.target.value })}
          onBlur={() => { if (value.version && value.version !== 'unversioned') onChange({ ...value, version: displayNoteVersion(value.version) }); }} />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={`${label}选择版本`} className="absolute right-0 top-0 h-10 w-7"><ChevronDown className="h-3 w-3" /></Button></PopoverTrigger>
          <PopoverContent data-rw-inspector className="z-[10002] w-40 p-1" align="end">
            <div className="max-h-60 overflow-y-auto">
              {[['', '全部'], ['unversioned', '未设置版本'], ...versions.map(version => [version, version])].map(([version = '', text]) =>
                <Button key={version} variant={value.version === version ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => { onChange({ ...value, version }); setOpen(false); }}>{text}</Button>)}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  </div>;
}