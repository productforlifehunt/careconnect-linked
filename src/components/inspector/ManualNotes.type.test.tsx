import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  list: vi.fn(),
  update: vi.fn(),
  category: vi.fn(),
  session: "test-session-0",
}));

vi.mock("@/lib/inspector-ai.functions", () => ({ explainReadWrite: vi.fn() }));
vi.mock("@/lib/inspector-notes.functions", () => ({
  loadInspectorNotes: mocks.load,
  listInspectorPositionNotes: mocks.list,
  updateBoundInspectorNote: mocks.update,
  setInspectorNoteCategory: mocks.category,
  saveInspectorNote: vi.fn(),
  selectInspectorNote: vi.fn(),
  duplicateInspectorNoteVersion: vi.fn(),
}));
vi.mock("@/services/wp-auth", () => ({ getWPToken: () => mocks.session }));
vi.mock("@/features/inspector/notes-cache", () => ({
  inspectorNotesCache: { put: vi.fn(), reset: vi.fn() },
}));
vi.mock("./NoteSearchList", () => ({ NoteSearchList: () => null }));
vi.mock("./RelatedNotes", () => ({ RelatedNotes: () => null }));

import { ManualNotes } from "./ManualNotes";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.session = `test-session-${Number(mocks.session.slice("test-session-".length)) + 1}`;
});

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

it("uses the position list returned with the initial note read", async () => {
  const note = {
    key: "page|/care-circle-performance",
    id: "100",
    title: "群组注释",
    text: "已有内容",
    noteType: "b55",
    tabOrder: 1,
    updatedAt: "2026-11-08T00:00:00Z",
  };
  mocks.load.mockResolvedValue({ notes: [note], positionNotes: [note] });

  render(
    <ManualNotes
      noteKey="page|/care-circle-performance"
      scope="page"
      page="/care-circle-performance"
      label="群组"
    />,
  );

  await screen.findByDisplayValue("已有内容");
  expect(mocks.list).not.toHaveBeenCalled();
});

it.each(["b55", "b56"])("filters and changes the category of an unselected %s position note without changing the editor draft", async (noteType) => {
  const first = { key: `page|/category-list-${noteType}`, id: "1001", title: "当前笔记", text: "保留草稿", noteType, category: "a55", updatedAt: "2026-11-29" };
  const second = { ...first, id: "1002", title: "其他笔记", text: "不改正文", category: "a56" };
  mocks.load.mockResolvedValue({ notes: [first], positionNotes: [first, second] });
  mocks.category.mockResolvedValue({ note: { ...second, category: "a59" } });
  render(<ManualNotes noteKey={first.key} scope="page" page="/category-list" label="类别" />);
  await screen.findByDisplayValue("保留草稿");
  fireEvent.change(screen.getByRole("textbox", { name: "注释内容" }), { target: { value: "未保存的原笔记草稿" } });
  const filterName = `页面${noteType === "b55" ? "说明" : "关联"}注释类型筛选`;
  fireEvent.click(screen.getByRole("combobox", { name: filterName }));
  fireEvent.click(await screen.findByRole("option", { name: "数据类型" }));
  expect(screen.queryByRole("button", { name: /1\. #1001/ })).toBeNull();
  expect(screen.getByRole("button", { name: /2\. #1002/ })).toBeDefined();
  fireEvent.click(screen.getByRole("combobox", { name: "笔记 #1002 类型" }));
  fireEvent.click(await screen.findByRole("option", { name: "复合总功能逻辑" }));
  await waitFor(() => expect(mocks.category).toHaveBeenCalledWith({ data: { id: "1002", category: "a59" } }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /2\. #1002/ })).toBeNull());
  expect(screen.getByRole("textbox", { name: "注释内容" })).toHaveValue("未保存的原笔记草稿");
  expect(mocks.update).not.toHaveBeenCalled();
});

it("changes only a note's category without rewriting its content or note type", async () => {
  const note = { key: "page|/category", id: "6858", title: "护理任务", text: "保留正文", noteType: "b56", category: "a55", updatedAt: "2026-11-29" };
  mocks.load.mockResolvedValue({ notes: [note], positionNotes: [note] });
  mocks.category.mockResolvedValue({ note: { ...note, category: "a56" } });
  render(<ManualNotes noteKey={note.key} scope="page" page="/category" label="类别" />);
  await screen.findByDisplayValue("保留正文");
  fireEvent.click(screen.getByRole("combobox", { name: "笔记类别" }));
  fireEvent.click(await screen.findByRole("option", { name: "数据类型" }));
  await waitFor(() => expect(mocks.category).toHaveBeenCalledWith({ data: { id: "6858", category: "a56" } }));
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.getByRole("combobox", { name: "注释分类" })).toHaveTextContent("B56");
  expect(screen.getByRole("textbox", { name: "注释内容" })).toHaveValue("保留正文");
});

it("saves composite feature logic as a59 and switches back without rewriting the note", async () => {
  const note = { key: "page|/dashboard", id: "6413", title: "控制面板", text: "保留正文", noteType: "b55", category: "a57", updatedAt: "2026-11-29" };
  mocks.load.mockResolvedValue({ notes: [note], positionNotes: [note] });
  mocks.category.mockImplementation(({ data }: { data: { category: string } }) => ({ note: { ...note, category: data.category } }));
  render(<ManualNotes noteKey={note.key} scope="page" page="/dashboard" label="控制面板" />);
  await screen.findByDisplayValue("保留正文");
  fireEvent.click(screen.getByRole("combobox", { name: "笔记类别" }));
  fireEvent.click(await screen.findByRole("option", { name: "复合总功能逻辑" }));
  await waitFor(() => expect(mocks.category).toHaveBeenCalledWith({ data: { id: "6413", category: "a59" } }));
  fireEvent.click(screen.getByRole("combobox", { name: "笔记类别" }));
  fireEvent.click(await screen.findByRole("option", { name: "动态读写元素" }));
  await waitFor(() => expect(mocks.category).toHaveBeenLastCalledWith({ data: { id: "6413", category: "a57" } }));
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.getByRole("textbox", { name: "注释内容" })).toHaveValue("保留正文");
});

it("copies the selected note ID without saving or changing its title", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const note = { key: "page|/copy-id", id: "10590", title: "护理群组", text: "原文", noteType: "b55", updatedAt: "2026-11-20" };
  mocks.load.mockResolvedValue({ notes: [note], positionNotes: [note] });
  render(<ManualNotes noteKey={note.key} scope="page" page="/copy-id" label="群组" />);
  await screen.findByDisplayValue("原文");
  fireEvent.click(screen.getByRole("button", { name: "复制笔记编号" }));
  expect(writeText).toHaveBeenCalledWith("#10590");
  expect(screen.getByRole("textbox", { name: "注释名字" })).toHaveValue("护理群组");
  expect(mocks.update).not.toHaveBeenCalled();
});

it("saves a selected note under the chosen type and moves it to that type's tabs", async () => {
  const note = {
    key: "page|/care-circle",
    id: "101",
    title: "群组注释",
    text: "已有内容",
    noteType: "b55",
    tabOrder: 2,
    updatedAt: "2026-11-08T00:00:00Z",
  };
  mocks.load.mockResolvedValue({ notes: [note] });
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.update.mockImplementation(
    ({ data }: { data: Record<string, unknown> }) => ({
      note: { ...note, ...data },
    }),
  );

  render(
    <ManualNotes
      noteKey="page|/care-circle"
      scope="page"
      page="/care-circle"
      label="群组"
    />,
  );

  await screen.findByDisplayValue("已有内容");
  fireEvent.click(screen.getByRole("combobox", { name: "注释分类" }));
  expect(await screen.findByRole("listbox")).toHaveClass("z-[10001]");
  fireEvent.click(
    await screen.findByRole("option", { name: "页面关联注释（B56）" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "保存注释" }));

  await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
  expect(mocks.update).toHaveBeenCalledWith({
    data: expect.objectContaining({ id: "101", noteType: "b56", tabOrder: 1 }),
  });
  expect(await screen.findByText("页面关联注释 · 1 条")).toBeDefined();
  expect(screen.getByRole("combobox", { name: "注释分类" })).toHaveTextContent(
    "页面关联注释（B56）",
  );
});

it("keeps category selection inside the inspector in select mode", async () => {
  const note = {
    key: "page|/care-circle",
    id: "102",
    title: "群组注释",
    text: "已有内容",
    noteType: "b55",
    tabOrder: 1,
    updatedAt: "2026-11-08T00:00:00Z",
  };
  mocks.load.mockResolvedValue({ notes: [note] });
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.update.mockImplementation(
    ({ data }: { data: Record<string, unknown> }) => ({
      note: { ...note, ...data },
    }),
  );

  const selectedPageElement = vi.fn();
  const selectModeClick = (event: Event) => {
    const target = event.target;
    if (target instanceof Element && target.closest("[data-rw-inspector]"))
      return;
    event.preventDefault();
    event.stopPropagation();
    selectedPageElement();
  };
  document.addEventListener("click", selectModeClick, true);

  try {
    render(
      <div data-rw-inspector>
        <ManualNotes
          noteKey="page|/care-circle"
          scope="page"
          page="/care-circle"
          label="群组"
        />
      </div>,
    );

    await screen.findByDisplayValue("已有内容");
    fireEvent.click(screen.getByRole("combobox", { name: "注释分类" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "页面关联注释（B56）" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "保存注释" }));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
    expect(selectedPageElement).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: "102",
        noteType: "b56",
        tabOrder: 1,
      }),
    });
  } finally {
    document.removeEventListener("click", selectModeClick, true);
  }
});
