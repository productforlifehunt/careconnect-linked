import { expect, it } from 'vitest';
import { referenceOccurrences, referenceAt, referenceIsLinked } from './note-references';

it('retains repeated references with their updated text positions', () => {
  const text = '第一行 #10800(页面)\n第二行 #10800(页面)';
  expect(referenceOccurrences(text).map(ref => [ref.id, ref.start])).toEqual([['10800', 4], ['10800', 19]]);
  expect(referenceOccurrences('新增\n' + text).map(ref => ref.start)).toEqual([7, 22]);
  expect(referenceOccurrences(text.replaceAll('#10800(页面)', '无引用'))).toEqual([]);
});
it('keeps full titles including nested parentheses and identifies clicked references', () => {
  const text = '#10789(CCT183 (One to many) 数据类型)';
  expect(referenceOccurrences(text)).toEqual([{ id: '10789', title: 'CCT183 (One to many) 数据类型', start: 0, end: text.length }]);
  expect(referenceAt(text, 15)).toBe('10789');
  expect(referenceOccurrences('#11788(元素 #11788)')).toEqual([{ id: '11788', title: '元素 #11788', start: 0, end: 17 }]);
  expect(referenceOccurrences('url/#123 file_#123 #456')).toEqual([{ id: '456', title: '', start: 19, end: 23 }]);
});
it('content association uses existing REL325 content types, never version-only links or plain citations', () => {
  expect(referenceIsLinked([{ id: '10800', relationTypes: ['b55'] }], '10800')).toBe(false);
  for (const type of ['b56', 'b57', 'b58']) expect(referenceIsLinked([{ id: '10800', relationTypes: [type] }], '10800')).toBe(true);
  expect(referenceIsLinked([], '10800')).toBe(false);
});