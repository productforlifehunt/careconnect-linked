import { afterEach, expect, it, vi } from 'vitest';
import { reorderPositionNotes, reorderRelatedNotes, readRelatedNotes } from './inspector-notes.server';
import { WP } from '@/integrations/wp-schema';

afterEach(() => vi.unstubAllGlobals());
function fixture() {
  const f = WP.cct['324'].f;
  const rows = new Map(['201', '202'].map(id => [id, { _ID: id, a55: `note ${id}`, a56: 'untouched', a58: 'b55', a59: JSON.stringify({ inspectorMarks: [{ a: 0, b: 5, c: 1 }], inspectorBindings: [{ key: 'page|/dashboard', id, scope: 'page', page: '/dashboard', label: 'dashboard' }], other: 'keep' }), [String(f['笔记类型'])]: 'b55', [String(f['笔记标签顺序'])]: id === '201' ? '1' : '2', [String(f['笔记类别'])]: 'a56' } as Record<string, unknown>]));
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (url.includes('/relations/')) return Response.json(path.includes('/children/') ? ['201', '202'].map(id => ({ child_object_id: id, meta: { a55: ['b56', 'b57', 'b58'] } })) : []);
    const id = path.split('/').at(-1) ?? '';
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      writes.push(body); rows.set(id, { ...rows.get(id), ...body }); return Response.json(true);
    }
    return Response.json(url.includes('?') ? [...rows.values()] : rows.get(id));
  }));
  return { rows, writes };
}
it.each(['all', 'b56', 'b57', 'b58-data'] as const)('persists %s order only in a59 and reads it back', async group => {
  const { rows, writes } = fixture();
  await reorderRelatedNotes('6413', group, ['202', '201'], 'session');
  expect(writes).toHaveLength(2);
  expect(writes.every(body => Object.keys(body).join() === 'a59')).toBe(true);
  const notes = await readRelatedNotes('6413', 'session');
  expect(notes.find(note => note.id === '202')?.order?.[`6413|${group}`]).toBe(1);
  const saved = JSON.parse(String(rows.get('202')?.['a59']));
  expect(saved.inspectorMarks).toEqual([{ a: 0, b: 5, c: 1 }]);
  expect(saved.other).toBe('keep');
  expect(rows.get('202')?.['a56']).toBe('untouched');
});
it('persists position order in matching a59 bindings without modifying a64', async () => {
  const { rows, writes } = fixture();
  const notes = await reorderPositionNotes('page|/dashboard', 'b55', ['202', '201'], 'session');
  expect(notes.map(note => note.id)).toEqual(['202', '201']);
  expect(writes.every(body => Object.keys(body).join() === 'a59')).toBe(true);
  expect(rows.get('202')?.[String(WP.cct['324'].f['笔记标签顺序'])]).toBe('2');
});