import { afterEach, expect, it, vi } from 'vitest';
import { searchNotes, setNoteUniqueness } from './inspector-notes.server';

afterEach(() => vi.unstubAllGlobals());

for (const uniqueness of ['b55', 'b56']) {
  it(`writes only a68=${uniqueness} and reads the saved classification`, async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(JSON.parse(String(init.body))).toEqual({ a68: uniqueness });
        return new Response('123');
      }
      return new Response(JSON.stringify({ _ID: '123', a55: '标题', a56: '正文', a68: uniqueness, a66: 'true', a58: 'b56' }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const saved = await setNoteUniqueness('123', uniqueness, 'researcher-token');
    expect(saved.uniqueness).toBe(uniqueness);
    expect(saved.aiLocked).toBe(true);
    expect(saved.verified).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
}

it('does not mark notes without a68 as uniqueness-verified', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([{ _ID: '123', a55: '标题', a56: '正文', a58: 'b55' }]))));
  expect((await searchNotes('', 'all', 'researcher-token'))[0]?.uniqueness).toBe('b56');
});

it('rejects a read-back that disagrees with the requested classification', async () => {
  vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => new Response(init?.method === 'POST' ? '123' : JSON.stringify({ _ID: '123', a68: 'b56' }))));
  await expect(setNoteUniqueness('123', 'b55', 'researcher-token')).rejects.toThrow('唯一性核对保存后核对不一致');
});