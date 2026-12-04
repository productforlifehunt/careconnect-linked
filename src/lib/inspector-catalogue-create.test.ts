import { afterEach, expect, it, vi } from 'vitest';
import { createPlainNote, searchNotes } from './inspector-notes.server';

afterEach(() => vi.unstubAllGlobals());

for (const category of ['a56', 'a57']) {
  it(`creates ${category} directly without a position binding or relation`, async () => {
    let saved: Record<string, unknown> = {};
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        saved = JSON.parse(String(init.body));
        return new Response('123');
      }
      return new Response(JSON.stringify({ ...saved, _ID: '123' }));
    });
    vi.stubGlobal('fetch', fetchMock);
    expect(await createPlainNote({ category, appScope: 'b56', title: '测试', text: '正文', version: '0.01', relationVerified: false, relationDetails: '' }, 'researcher-token')).toBe('123');
    expect(saved['a67']).toBe(category);
    expect(saved['a57']).toBe('b56');
    expect(saved['a59']).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([input]) => !String(input).includes('jet-rel'))).toBe(true);
  });
}

it('filters picker App scope in the query before limiting rows', async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const filters: unknown[] = JSON.parse(url.searchParams.get('_filters') || '[]');
    expect(filters).toContainEqual({ field: 'a57', operator: '=', value: 'b57' });
    expect(filters).toContainEqual({ field: 'a55', operator: 'LIKE', value: '通知' });
    expect(filters).toContainEqual({ field: 'a56', operator: 'LIKE', value: '接收者' });
    return new Response('[]');
  });
  vi.stubGlobal('fetch', fetchMock);
  await searchNotes('通知', 'all', 'researcher-token', '接收者', '', 'b57');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});