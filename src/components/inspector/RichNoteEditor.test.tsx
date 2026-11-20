import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { NoteTextarea } from './NoteTextarea';
import { plainNoteDocument, clipboardHtml } from '@/features/inspector/rich-note';
import { readNoteMarks, writeNoteMarks, richNoteDocument, type Mark } from '@/features/inspector/note-marks';
afterEach(cleanup);
beforeAll(() => {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}) });
});

it('Word text colors, table cells, bold and lists survive metadata save/readback', async () => {
  const changed = vi.fn(); const painted = vi.fn();
  const html = '<html><head><style>.red {color:#ff0000}</style></head><body><p><span class="red">原文红色</span><strong>粗体</strong></p><table><tr><td>字段</td><td><span style="color:#00aa00">a57</span></td></tr></table><ol><li><p>列表一</p></li></ol></body></html>';
  const r = render(<NoteTextarea aria-label="Word笔记" value="" marks={[]} onMarksChange={painted} onChange={changed} />);
  fireEvent.paste(r.getByRole('textbox'), { clipboardData: { getData: (type: string) => type === 'text/html' ? html : '' } });
  await waitFor(() => expect(painted).toHaveBeenCalled());
  const marks = painted.mock.calls.at(-1)?.[0] as Mark[];
  expect(changed.mock.calls.at(-1)?.[0].target.value).toContain('原文红色粗体');
  expect(changed.mock.calls.at(-1)?.[0].target.value).toContain('a57');
  const raw = writeNoteMarks('{"inspectorBindings":["existing"]}', marks);
  expect(JSON.parse(raw).inspectorBindings).toEqual(['existing']);
  const doc = richNoteDocument(readNoteMarks(raw));
  expect(JSON.stringify(doc)).toContain('tableCell');
  expect(JSON.stringify(doc)).toContain('orderedList');
  expect(JSON.stringify(doc)).toContain('hsl(var(--note-text-red))');
  expect(JSON.stringify(doc)).toContain('hsl(var(--note-text-green))');
  expect(marks.filter(m => m.c >= 0).map(m => m.c)).toEqual([0, 3]);
  expect(JSON.stringify(doc)).toContain('bold');
  r.unmount();
  const reopened = render(<NoteTextarea aria-label="重开笔记" markKey="reloaded" value={changed.mock.calls.at(-1)?.[0].target.value} marks={readNoteMarks(raw)} onChange={() => {}} />);
  await waitFor(() => expect(reopened.container.querySelectorAll('td')).toHaveLength(2));
  expect(reopened.container.querySelector('td')?.textContent).toBe('字段');
});

it('plain-note conversion preserves newlines, repeated words and exact existing colors', () => {
  const doc = plainNoteDocument('同同\n\n末行', [{ a: 1, b: 2, c: 7 }]);
  expect(doc.content).toHaveLength(3);
  expect(doc.content?.[0]?.content?.[0]).toEqual({ type: 'text', text: '同' });
  expect(doc.content?.[0]?.content?.[1]?.marks?.[0]?.attrs?.['color']).toBe('hsl(var(--note-text-pink))');
});

it('clipboard strips executable elements and retains table content', () => {
  const cleaned = clipboardHtml('<script>alert(1)</script><table><tr><td>不改内容</td></tr></table><iframe src="https://example.com"></iframe>');
  expect(cleaned).not.toContain('<script'); expect(cleaned).not.toContain('<iframe');
  expect(cleaned).toContain('不改内容');
});

it('switching between saved Word notes displays each note without changing either document', async () => {
  const changed = vi.fn(); const marked = vi.fn();
  const first = '信息卡片\n原文'; const second = '护理方法\n第二条';
  const firstMarks: Mark[] = [{ a: 0, b: 0, c: -1, document: plainNoteDocument(first, []) }];
  const secondMarks: Mark[] = [{ a: 0, b: 0, c: -1, document: plainNoteDocument(second, []) }];
  const view = render(<NoteTextarea aria-label="切换笔记" markKey="6855" value={first} marks={firstMarks} onChange={changed} onMarksChange={marked} />);
  await waitFor(() => expect(view.getByRole('textbox').textContent).toBe('信息卡片原文'));
  view.rerender(<NoteTextarea aria-label="切换笔记" markKey="6862" value={second} marks={secondMarks} onChange={changed} onMarksChange={marked} />);
  await waitFor(() => expect(view.getByRole('textbox').textContent).toBe('护理方法第二条'));
  view.rerender(<NoteTextarea aria-label="切换笔记" markKey="6855" value={first} marks={firstMarks} onChange={changed} onMarksChange={marked} />);
  await waitFor(() => expect(view.getByRole('textbox').textContent).toBe('信息卡片原文'));
  expect(changed).not.toHaveBeenCalled();
  expect(marked).not.toHaveBeenCalled();
});