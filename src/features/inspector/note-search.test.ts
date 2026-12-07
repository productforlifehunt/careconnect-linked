import { expect, test } from 'vitest';
import { referenceMatchesQuery, searchNoteBody } from './note-search';

test('body search returns every literal match with exact original offsets and lines', () => {
  const text = '数据类型\r\n卡片列表：数据类型\nDATA TYPE / data type';
  expect(searchNoteBody(text, '数据类型').map(({ start, end, line }) => ({ start, end, line }))).toEqual([
    { start: 0, end: 4, line: 1 }, { start: 11, end: 15, line: 2 },
  ]);
  expect(searchNoteBody(text, 'data type').map(match => text.slice(match.start, match.end))).toEqual(['DATA TYPE', 'data type']);
  expect(searchNoteBody('CCT[151] CCT151', 'CCT[151]')).toHaveLength(1);
  expect(searchNoteBody(text, '  ')).toEqual([]);
});

test('reference search accepts a partial ID, hash ID, or title, not body-only terms', () => {
  const ref = { id: '12077', title: '用户App内用户名' };
  expect(referenceMatchesQuery(ref, '207')).toBe(true);
  expect(referenceMatchesQuery(ref, '#12077')).toBe(true);
  expect(referenceMatchesQuery(ref, 'app')).toBe(true);
  expect(referenceMatchesQuery(ref, '用户名')).toBe(true);
  expect(referenceMatchesQuery(ref, '列表卡片')).toBe(false);
});