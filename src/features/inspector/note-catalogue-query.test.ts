import { afterEach, expect, it, vi } from 'vitest';
import { readCategoryNotes } from '@/lib/inspector-notes.server';

afterEach(() => vi.unstubAllGlobals());

it.each(['a56', 'a57', 'a61', 'a60'] as const)('queries all notes with category %s without App or position restrictions', async category => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([
    { _ID: 10828, a55: '一条权威笔记', a56: '完整正文', a67: category, a59: JSON.stringify({ inspectorBindings: [{ key: 'site|other-app', id: '10828', scope: 'site', page: '/', label: '其他App' }] }) },
    { _ID: 10856, a55: '无位置绑定笔记', a56: '第二条完整正文', a67: category },
  ]), { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  const notes = await readCategoryNotes(category);
  const call = fetchMock.mock.calls[0];
  if (!call) throw new Error('Expected category query');
  const url = new URL(String(call[0]));
  expect(JSON.parse(url.searchParams.get('_filters') || 'null')).toEqual([{ field: 'a67', operator: '=', value: category }]);
  expect(notes.map(note => note.id)).toEqual(['10828', '10856']);
  expect(notes.map(note => note.text)).toEqual(['完整正文', '第二条完整正文']);
});