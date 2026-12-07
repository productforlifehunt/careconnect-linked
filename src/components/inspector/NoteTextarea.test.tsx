import { render, fireEvent } from "@testing-library/react";
import { NoteTextarea, markedParts, colorGroups } from "@/components/inspector/NoteTextarea";
import { test, expect, vi } from "vitest";
test("no automatic color; only user-marked words", () => {
  const t = "红段\n二行\n\n黄段";
  expect(markedParts(t, []).every((p) => p.color === undefined)).toBe(true);
  expect(markedParts(t, [{ a: 7, b: 9, c: 1 }]).find((p) => p.color === 1)).toMatchObject({ start: 7, end: 9 });
  const twice = "段段";
  expect(markedParts(twice, [{ a: 1, b: 2, c: 0 }]).map((p) => p.color)).toEqual([undefined, 0]);
  const onMarksChange = vi.fn();
  const r = render(<NoteTextarea aria-label="x" markKey="t" onMarksChange={onMarksChange} value={t} onChange={() => {}} />);
  const ta = r.getByLabelText("x") as HTMLTextAreaElement;
  ta.setSelectionRange(0, 2);
  fireEvent.click(r.getByText("警灯红"));
  expect(onMarksChange).toHaveBeenCalledWith([{ a: 0, b: 2, c: 0 }]);
  expect(localStorage.getItem("inspector-note-marks:t")).toBeNull();
  expect(r.container.textContent).toContain("共 4 行");
});

test("colour jump lists each coloured run with its line", () => {
  const t = "甲乙\n丙丁\n戊己";
  const g = colorGroups(t, markedParts(t, [{ a: 0, b: 1, c: 0 }, { a: 3, b: 4, c: 0 }, { a: 6, b: 7, c: 4 }]));
  expect(g.map((x) => [x.color, x.items.map((i) => [i.line, i.snippet])])).toEqual([[0, [[1, "甲"], [2, "丙"]]], [4, [[3, "戊"]]]]);
  const r = render(<NoteTextarea aria-label="y" markKey="j" marks={[{ a: 0, b: 1, c: 0 }, { a: 3, b: 4, c: 0 }]} value={t} onChange={() => {}} />);
  expect(r.container.textContent).toContain("警灯红 2");
});

test("colour buttons end with care.com green after 草莓粉", () => {
  const r = render(<NoteTextarea aria-label="o" markKey="o" value="x" onChange={() => {}} />);
  const bar = r.getByLabelText("标色");
  const names = Array.from(bar.querySelectorAll("button")).map((b) => b.querySelector("span")?.textContent ?? "").filter(Boolean);
  expect(names).toEqual(["警灯红", "兰博基尼橙", "黄页黄", "美元绿", "推特青", "红牛蓝", "老年痴呆紫", "草莓粉", "care.com绿", "care.com浅绿", "Sensor Tower绿"]);
});

test('static visibility toggling never sends filtered text to a save handler', () => {
  const onChange = vi.fn(), onMarksChange = vi.fn();
  const r = render(<NoteTextarea aria-label="static-body" marks={[]} value="动态。%完整静态句。%继续。" onChange={onChange} onMarksChange={onMarksChange} />);
  fireEvent.click(r.getByRole('button', { name: '隐藏静态读写元素' }));
  expect(r.getByLabelText('static-body')).toHaveValue('动态。继续。');
  fireEvent.click(r.getByRole('button', { name: '显示静态读写元素' }));
  expect(r.getByLabelText('static-body')).toHaveValue('动态。%完整静态句。%继续。');
  expect(onChange).not.toHaveBeenCalled();
  expect(onMarksChange).not.toHaveBeenCalled();
});

test('body search jumps to every occurrence without saving text or colors', () => {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ top: 0 }) });
  const onChange = vi.fn(), onMarksChange = vi.fn();
  const text = '数据类型\n卡片列表\n数据类型';
  const r = render(<NoteTextarea aria-label="search-body" marks={[]} value={text} onChange={onChange} onMarksChange={onMarksChange} />);
  const input = r.getByLabelText('search-body') as HTMLTextAreaElement;
  fireEvent.change(r.getByRole('searchbox', { name: '搜索当前正文' }), { target: { value: '数据类型' } });
  fireEvent.click(r.getByRole('button', { name: '第 3 行 数据类型' }));
  expect(input.selectionStart).toBe(10);
  expect(input.selectionEnd).toBe(14);
  fireEvent.click(r.getByRole('button', { name: '下一个匹配' }));
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(4);
  expect(onChange).not.toHaveBeenCalled();
  expect(onMarksChange).not.toHaveBeenCalled();
});
