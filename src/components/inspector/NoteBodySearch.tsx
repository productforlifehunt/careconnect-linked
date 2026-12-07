import * as React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { searchNoteBody } from '@/features/inspector/note-search';

export function NoteBodySearch({ text, onJump }: { text: string; onJump: (start: number, end: number) => void }) {
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(-1);
  const matches = React.useMemo(() => searchNoteBody(text, query), [text, query]);
  const go = (index: number) => {
    const match = matches[index];
    if (!match) return;
    setActive(index); onJump(match.start, match.end);
  };
  const next = () => go((active + 1) % matches.length);
  return <div className="mb-1 space-y-1" data-testid="note-body-search">
    <div className="flex min-w-0 items-center gap-1">
      <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <Input type="search" aria-label="搜索当前正文" placeholder="搜索正文" value={query} className="h-8 min-w-0 flex-1 text-xs"
        onChange={event => { setQuery(event.target.value); setActive(-1); }}
        onKeyDown={event => { if (event.key === 'Enter' && matches.length) { event.preventDefault(); if (event.shiftKey) go((active - 1 + matches.length) % matches.length); else next(); } }} />
      {query && <>
        <span className="shrink-0 text-xs text-muted-foreground" role="status">{active < 0 ? 0 : active + 1}/{matches.length}</span>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="上一个匹配" aria-label="上一个匹配" disabled={!matches.length} onClick={() => go((active - 1 + matches.length) % matches.length)}><ChevronUp className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="下一个匹配" aria-label="下一个匹配" disabled={!matches.length} onClick={next}><ChevronDown className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" title="清除正文搜索" aria-label="清除正文搜索" onClick={() => { setQuery(''); setActive(-1); }}><X className="h-3 w-3" /></Button>
      </>}
    </div>
    {query.trim() && <div className="max-h-32 overflow-y-auto" aria-label="正文搜索结果">
      {!matches.length && <p className="px-2 py-1 text-xs text-muted-foreground">没有匹配结果</p>}
      {matches.map((match, index) => <Button type="button" variant="ghost" key={match.start} aria-pressed={active === index}
        className={`h-auto w-full justify-start whitespace-normal break-words px-2 py-1 text-left text-xs ${active === index ? 'bg-accent text-accent-foreground' : ''}`}
        onClick={() => go(index)}><span className="shrink-0 text-muted-foreground">第 {match.line} 行</span><span className="min-w-0">{match.snippet}</span></Button>)}
    </div>}
  </div>;
}