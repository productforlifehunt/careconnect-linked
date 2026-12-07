import { expect, it } from 'vitest';
import { hideStaticNote, staticNoteRanges } from './static-note';

it('hides complete percent-paired sentences and multiline paragraphs, preserving dynamic text', () => {
  const value = '任务数量。%固定按钮。%实时状态。%静态段落\n第二行。%结尾。';
  expect(hideStaticNote(value).text).toBe('任务数量。实时状态。结尾。');
  expect(value).toBe('任务数量。%固定按钮。%实时状态。%静态段落\n第二行。%结尾。');
});
it('leaves an unpaired percent sign unchanged', () => {
  expect(staticNoteRanges('进度50%')).toEqual([]);
  expect(hideStaticNote('进度50%').text).toBe('进度50%');
});
it('shifts surviving color offsets without mutating saved marks', () => {
  const marks = [{ a: 5, b: 7, c: 0 }];
  expect(hideStaticNote('%固定。%动态', marks).marks).toEqual([{ a: 0, b: 2, c: 0 }]);
  expect(marks).toEqual([{ a: 5, b: 7, c: 0 }]);
});
it('filters rich text across styled nodes and preserves retained formatting', () => {
  const document = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '%静态' }, { type: 'text', text: '说明。%动态', marks: [{ type: 'bold' }] }] }] };
  const result = hideStaticNote('%静态说明。%动态', [{ a: 0, b: 0, c: -1, document }]);
  expect(result.marks[0]?.document?.content?.[0]?.content).toEqual([{ type: 'text', text: '动态', marks: [{ type: 'bold' }] }]);
  expect(document.content[0]?.content[0]?.text).toBe('%静态');
});