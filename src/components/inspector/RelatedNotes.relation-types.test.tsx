import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
  update: vi.fn(),
  duplicate: vi.fn(),
  search: vi.fn(),
  category: vi.fn(),
}));

vi.mock("@/lib/inspector-ai.functions", () => ({ explainReadWrite: vi.fn() }));
vi.mock("@/lib/inspector-notes.functions", () => ({
  listRelatedNotes: mocks.list,
  linkRelatedNote: mocks.link,
  unlinkRelatedNote: mocks.unlink,
  updateRelatedNote: mocks.update,
  duplicateInspectorNoteVersion: mocks.duplicate,
  searchInspectorNotes: mocks.search,
  listInspectorNoteVersions: vi.fn(async () => ({ versions: [] })),
  setInspectorNoteCategory: mocks.category,
}));

import { RelatedNotes } from "./RelatedNotes";

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

it.each([
  ["b56", "优先核对笔记"],
  ["b57", "引用笔记"],
] as const)("filters and recategorises %s child notes by their own ID without changing relations", async (relationType, label) => {
  const base = { version: "", side: "child" as const, todo: false, verified: false, relationVerified: false, relationDetails: "", relationTypes: [relationType] };
  const first = { ...base, id: "201", title: "功能", text: "原文", category: "a55" };
  const second = { ...base, id: "202", title: "数据", text: "不改正文", category: "a56" };
  mocks.list.mockResolvedValue({ notes: [first, second] });
  mocks.category.mockResolvedValue({ note: { ...second, category: "a59" } });
  render(<RelatedNotes noteId="101" relationType={relationType} />);
  await screen.findByText(`${label} · 2 条`);
  fireEvent.click(screen.getByRole("combobox", { name: `${label}类型筛选` }));
  fireEvent.click(await screen.findByRole("option", { name: "数据类型" }));
  expect(screen.queryByRole("button", { name: /#201 · 功能/ })).toBeNull();
  expect(screen.getByRole("button", { name: /#202 · 数据/ })).toBeDefined();
  fireEvent.click(screen.getByRole("combobox", { name: "笔记 #202 类型" }));
  fireEvent.click(await screen.findByRole("option", { name: "复合总功能逻辑" }));
  await waitFor(() => expect(mocks.category).toHaveBeenCalledExactlyOnceWith({ data: { id: "202", category: "a59" } }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /#202 · 数据/ })).toBeNull());
  expect(mocks.link).not.toHaveBeenCalled();
  expect(mocks.unlink).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});

it("keeps the prior category when saving fails", async () => {
  const note = { id: "202", title: "数据", text: "原文", category: "a56", version: "", side: "child" as const, todo: false, verified: false, relationVerified: false, relationDetails: "", relationTypes: ["b58"] };
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.category.mockRejectedValue(new Error("无法保存"));
  render(<RelatedNotes noteId="101" relationType="b58" />);
  const control = await screen.findByRole("combobox", { name: "笔记 #202 类型" });
  fireEvent.click(control);
  fireEvent.click(await screen.findByRole("option", { name: "其他" }));
  await screen.findByText("无法保存");
  expect(control).toHaveTextContent("数据类型");
});

it.each([
  ["b56", "优先核对笔记"],
  ["b57", "引用笔记"],
  ["b58", "相关动态读写元素笔记"],
] as const)("filters the full %s list by partial title, ID and case-insensitive body without changing links", async (relationType, label) => {
  const notes = ["201", "202", "203", "204"].map((id, index) => ({
    id, title: `页面 ${index + 1}`, text: index === 2 ? "CCT210 护理计划" : "其他正文",
    version: "", side: "child" as const, todo: false, verified: false,
    relationVerified: false, relationDetails: "", relationTypes: [relationType],
  }));
  mocks.list.mockResolvedValue({ notes });
  render(<RelatedNotes noteId="101" relationType={relationType} />);
  await screen.findByText(`${label} · 4 条`);
  const input = screen.getByRole("searchbox", { name: `搜索${label}` });
  fireEvent.change(screen.getByRole("searchbox", { name: `搜索${label}正文` }), { target: { value: "cct21 护理" } });
  fireEvent.change(input, { target: { value: "cct21" } });
  expect(screen.getByText("没有匹配的笔记")).toBeDefined();
  fireEvent.change(input, { target: { value: "" } });
  expect(screen.getByRole("button", { name: /#203 · 页面 3/ })).toBeDefined();
  expect(screen.queryByRole("button", { name: /#201 · 页面 1/ })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox", { name: `搜索${label}正文` }), { target: { value: "" } });
  fireEvent.change(input, { target: { value: "#204" } });
  expect(screen.getByRole("button", { name: /#204 · 页面 4/ })).toBeDefined();
  fireEvent.change(input, { target: { value: "面 2" } });
  expect(screen.getByRole("button", { name: /#202 · 页面 2/ })).toBeDefined();
  fireEvent.change(input, { target: { value: "不存在" } });
  expect(screen.getByText("没有匹配的笔记")).toBeDefined();
  fireEvent.change(input, { target: { value: "" } });
  expect(screen.getByRole("button", { name: /#201 · 页面 1/ })).toBeDefined();
  expect(screen.queryByRole("button", { name: /#203 · 页面 3/ })).toBeNull();
  expect(mocks.list).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.link).not.toHaveBeenCalled();
  expect(mocks.unlink).not.toHaveBeenCalled();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('broadcasts the owner after removing a reference so inline membership refreshes immediately', async () => {
  const note = { id: '202', title: '引用目标', text: '原文', version: '', side: 'child' as const, todo: false, verified: false, relationVerified: false, relationDetails: '', relationTypes: ['b57'] };
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.unlink.mockImplementation(async () => {
    mocks.list.mockResolvedValue({ notes: [] });
    return { notes: [] };
  });
  const changed = vi.fn();
  window.addEventListener('inspector-note-corrected', changed);
  try {
    render(<RelatedNotes noteId='101' relationType='b57' />);
    fireEvent.click(await screen.findByRole('button', { name: '取消链接' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect((changed.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ id: '101', notes: [] });
    expect(mocks.unlink).toHaveBeenCalledWith({ data: { id: '101', parent: '101', child: '202', relationType: 'b57' } });
  } finally {
    window.removeEventListener('inspector-note-corrected', changed);
  }
});

it("shows only the first two page/element notes until expanding, then collapses back to two", async () => {
  const notes = ["201", "202", "203", "204"].map((id, index) => ({
    id,
    title: `页面元素 ${index + 1}`,
    version: "",
    text: `正文 ${index + 1}`,
    side: "child" as const,
    todo: false,
    verified: false,
    relationVerified: false,
    relationDetails: "",
    relationTypes: ["b58"],
  }));
  mocks.list.mockResolvedValue({ notes });
  render(<RelatedNotes noteId="101" relationType="b58" />);

  expect(await screen.findByText("相关动态读写元素笔记 · 4 条")).toBeDefined();
  expect(screen.getByRole("button", { name: /#201 · 页面元素 1/ })).toBeDefined();
  expect(screen.getByRole("button", { name: /#202 · 页面元素 2/ })).toBeDefined();
  expect(screen.queryByRole("button", { name: /#203 · 页面元素 3/ })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "展开全部（共 4 条）" }));
  expect(screen.getByRole("button", { name: /#203 · 页面元素 3/ })).toBeDefined();
  expect(screen.getByRole("button", { name: /#204 · 页面元素 4/ })).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "收起，只显示前 2 条" }));
  expect(screen.queryByRole("button", { name: /#203 · 页面元素 3/ })).toBeNull();
});

it("links and creates b58 page/element notes without mixing relation types", async () => {
  mocks.list.mockResolvedValue({ notes: [] });
  mocks.search.mockResolvedValue({ notes: [{ id: "202", title: "已有页面说明", version: "1", verified: false }] });
  mocks.link.mockResolvedValue({ notes: [] });
  render(<RelatedNotes noteId="101" relationType="b58" />);
  await screen.findByText("相关动态读写元素笔记 · 0 条");

  fireEvent.click(screen.getByRole("button", { name: "关联相关动态读写元素笔记" }));
  fireEvent.click(await screen.findByRole("button", { name: /已有页面说明.*#202/ }));
  await waitFor(() => expect(mocks.link).toHaveBeenCalledWith({ data: { id: "101", otherId: "202", relationType: "b58" } }));

  fireEvent.click(screen.getByRole("button", { name: "新建相关动态读写元素笔记" }));
  fireEvent.change(screen.getByPlaceholderText("名字"), { target: { value: "新页面说明" } });
  fireEvent.click(screen.getByRole("button", { name: "保存并关联" }));
  await waitFor(() => expect(mocks.link).toHaveBeenCalledWith({ data: { id: "101", relationType: "b58", create: expect.objectContaining({ title: "新页面说明" }) } }));
});

it.each(["b56", "b57", "b58"] as const)("saves an expanded %s note to its own ID, never the current parent", async (relationType) => {
  const note = {
    id: "202",
    title: "被展开的笔记",
    version: "1",
    text: "原正文",
    side: "child" as const,
    todo: false,
    verified: false,
    relationVerified: false,
    relationDetails: "",
    relationTypes: [relationType],
  };
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.update.mockResolvedValue({ notes: [{ ...note, text: "只改子笔记" }] });
  render(<RelatedNotes noteId="101" relationType={relationType} />);

  fireEvent.click(await screen.findByRole("button", { name: /#202 · 被展开的笔记/ }));
  fireEvent.change(screen.getByRole("textbox", { name: "关联注释内容" }), { target: { value: "只改子笔记" } });
  fireEvent.click(screen.getByRole("button", { name: "保存" }));

  await waitFor(() => expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
    data: expect.objectContaining({ id: "101", otherId: "202", text: "只改子笔记" }),
  }));
  expect(mocks.update.mock.calls[0]?.[0].data.otherId).not.toBe(mocks.update.mock.calls[0]?.[0].data.id);
});

 it("splits data above elements with one read and moves category changes without rewriting relations", async () => {
  const base = { version: "", side: "child" as const, todo: false, verified: false, relationVerified: false, relationDetails: "", relationTypes: ["b58"] };
  const data = { ...base, id: "201", title: "数据笔记", text: "数据原文", category: "a56" };
  const element = { ...base, id: "202", title: "元素笔记", text: "元素原文", category: "a57" };
  mocks.list.mockResolvedValue({ notes: [data, element] });
  mocks.category.mockResolvedValue({ note: { ...data, category: "a57" } });
  const { container } = render(<RelatedNotes noteId="101" relationType="b58" />);
  await screen.findByText("相关数据类型笔记 · 1 条");
  const panels = container.querySelectorAll("[data-note-section]");
  expect(panels[0]?.getAttribute("data-note-section")).toBe("data");
  expect(panels[2]?.getAttribute("data-note-section")).toBe("elements");
  expect(panels[1]?.getAttribute("data-note-section")).toBe("pages");
  expect(panels[0]?.textContent).toContain("数据笔记");
  expect(panels[0]?.textContent).not.toContain("元素笔记");
  expect(panels[2]?.textContent).toContain("元素笔记");
  expect(panels[2]?.textContent).not.toContain("数据笔记");
  fireEvent.change(screen.getByRole("searchbox", { name: "搜索相关数据类型笔记" }), { target: { value: "不存在" } });
  expect(screen.getByRole("button", { name: /#202 · 元素笔记/ })).toBeDefined();
  fireEvent.change(screen.getByRole("searchbox", { name: "搜索相关数据类型笔记" }), { target: { value: "" } });
  fireEvent.click(screen.getByRole("combobox", { name: "笔记 #201 类型" }));
  fireEvent.click(await screen.findByRole("option", { name: "动态读写元素" }));
  await screen.findByText("相关数据类型笔记 · 0 条");
  expect(panels[2]?.textContent).toContain("数据笔记");
  expect(mocks.list).toHaveBeenCalledTimes(1);
  expect(mocks.link).not.toHaveBeenCalled();
  expect(mocks.unlink).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});

it("lists static read-write element notes only in their own panel, apart from dynamic ones", async () => {
  const base = { version: "", side: "child" as const, todo: false, verified: false, relationVerified: false, relationDetails: "", relationTypes: ["b58"] };
  const dynamic = { ...base, id: "301", title: "动态元素", text: "读取 CCT", category: "a57" };
  const fixed = { ...base, id: "302", title: "静态元素", text: "固定文字", category: "a61" };
  mocks.list.mockResolvedValue({ notes: [dynamic, fixed] });
  const { container } = render(<RelatedNotes noteId="101" relationType="b58" />);
  await screen.findByText("相关静态读写元素笔记 · 1 条");
  await screen.findByText("相关动态读写元素笔记 · 1 条");
  const panels = container.querySelectorAll("[data-note-section]");
  expect(panels[3]?.getAttribute("data-note-section")).toBe("static");
  expect(panels[3]?.textContent).toContain("静态元素");
  expect(panels[2]?.textContent).not.toContain("静态元素");
});
