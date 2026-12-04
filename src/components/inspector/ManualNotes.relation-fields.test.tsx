import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  select: vi.fn(),
  duplicate: vi.fn(),
  put: vi.fn(),
  list: vi.fn(),
}));
vi.mock("@/lib/inspector-ai.functions", () => ({ explainReadWrite: vi.fn() }));
vi.mock("@/lib/inspector-notes.functions", () => ({
  loadAllInspectorNotes: vi.fn(),
  loadInspectorNotes: mocks.load,
  saveInspectorNote: mocks.save,
  updateBoundInspectorNote: mocks.save,
  selectInspectorNote: mocks.select,
  duplicateInspectorNoteVersion: mocks.duplicate,
  listInspectorPositionNotes: mocks.list,
}));
vi.mock("@/services/wp-auth", () => ({ getWPToken: () => "test-session" }));
vi.mock("@/features/inspector/notes-cache", () => ({
  inspectorNotesCache: {
    put: mocks.put,
    reset: vi.fn(),
    peek: vi.fn(),
    load: vi.fn(),
  },
}));
vi.mock("./RelatedNotes", () => ({ RelatedNotes: () => null }));
import { ManualNotes } from "./ManualNotes";

const original = {
  key: "page|/care-circle",
  id: "101",
  title: "群组注释",
  version: "1.0",
  text: "已有内容",
  verified: false,
  relationVerified: true,
  relationDetails: "原有核对依据",
  locked: true,
  updatedAt: "2026-11-08T00:00:00Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("loads and saves the relation review fields when editing a page note", async () => {
  mocks.load.mockResolvedValue({ notes: [original] });
  mocks.list.mockResolvedValue({ notes: [original] });
  mocks.save.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      note: { ...original, ...data },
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

  const detail = await screen.findByRole("textbox", {
    name: "已手动核对笔记关联详情",
  });
  expect(screen.getByText("笔记关联核对")).toBeDefined();
  expect(screen.getByText("关联核对详情")).toBeDefined();
  expect(detail.getAttribute("placeholder")).toBe(
    "记录关联关系的说明或核对依据…",
  );
  expect((detail as HTMLTextAreaElement).value).toBe("原有核对依据");
  expect(
    screen
      .getByRole("switch", { name: "已手动核对笔记关联" })
      .getAttribute("aria-checked"),
  ).toBe("true");

  fireEvent.change(detail, { target: { value: "保存后的核对依据" } });
  const save = screen.getByRole("button", { name: "保存注释" });
  expect(save.hasAttribute("disabled")).toBe(false);
  fireEvent.click(save);

  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.save).toHaveBeenCalledWith({
    data: expect.objectContaining({
      id: "101",
      version: "1.00",
      relationVerified: true,
      relationDetails: "保存后的核对依据",
      text: "已有内容",
    }),
  });
  expect(await screen.findByDisplayValue("保存后的核对依据")).toBeDefined();
  expect(await screen.findByText("「群组注释」已保存并读回确认。")).toBeDefined();
});

it("enables save after one character in the note body and reports failures", async () => {
  mocks.load.mockResolvedValue({ notes: [original] });
  mocks.save.mockResolvedValue({ error: "模拟失败" });
  render(<ManualNotes noteKey="page|/care-circle" scope="page" page="/care-circle" label="群组" />);
  await screen.findByDisplayValue("已有内容");
  fireEvent.change(screen.getByRole("textbox", { name: "注释内容" }), { target: { value: "已有内容!" } });
  const save = screen.getByRole("button", { name: "保存注释" });
  expect(save.hasAttribute("disabled")).toBe(false);
  fireEvent.click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("修改失败：模拟失败");
});

it("copies a new version and switches the current position only after Yes", async () => {
  const copied = { ...original, key: "cct|102", id: "102", version: "2.00" };
  mocks.load.mockResolvedValue({ notes: [original] });
  mocks.list.mockResolvedValue({ notes: [original] });
  mocks.duplicate.mockResolvedValue({ note: copied });
  mocks.select.mockResolvedValue({ note: { ...copied, key: original.key } });
  render(<ManualNotes noteKey="page|/care-circle" scope="page" page="/care-circle" label="群组" />);
  await screen.findByDisplayValue("已有内容");
  fireEvent.click(screen.getByRole("button", { name: /复制为新版本/ }));
  fireEvent.change(screen.getByRole("spinbutton", { name: "新版本号" }), { target: { value: "2.0" } });
  fireEvent.click(screen.getByRole("button", { name: "创建新版本" }));
  await screen.findByText(/是否切换到新版本继续编辑/);
  expect(mocks.duplicate).toHaveBeenCalledWith({ data: { id: "101", version: "2.00" } });
  fireEvent.click(screen.getByRole("button", { name: "是，切换" }));
  await waitFor(() => expect(screen.getByDisplayValue("2.00")).toBeDefined());
  expect(mocks.select).toHaveBeenCalledWith({ data: expect.objectContaining({ key: original.key, id: "102", scope: "page", page: "/care-circle" }) });
});
it.each(['b55', 'b56'] as const)('saves the AI lock without altering the %s note text', async (noteType) => {
  const note = { ...original, key: `page|/lock-${noteType}`, noteType, aiLocked: false };
  mocks.load.mockResolvedValue({ notes: [note], positionNotes: [note] });
  mocks.save.mockImplementation(async ({ data }) => ({ note: { ...note, ...data } }));
  render(<ManualNotes noteKey={note.key} scope="page" page={`/lock-${noteType}`} label="核对" />);
  const lock = await screen.findByRole('switch', { name: '严禁 AI 编辑' });
  expect(lock.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(lock);
  fireEvent.click(screen.getByRole('button', { name: '保存注释' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: expect.objectContaining({ aiLocked: true, text: '已有内容', title: '群组注释', noteType }) }));
  expect(await screen.findByText('「群组注释」已保存并读回确认。')).toBeDefined();
});

it("enables main-note Save when only a selected character changes color", async () => {
  const note = { ...original, key: "page|/color-save", id: "404", marks: [] };
  mocks.load.mockResolvedValue({ notes: [note] });
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.save.mockImplementation(async ({ data }) => ({ note: { ...note, ...data } }));
  render(<ManualNotes noteKey={note.key} scope="page" page="/color-save" label="颜色" />);
  const ta = await screen.findByRole("textbox", { name: "注释内容" }) as HTMLTextAreaElement;
  const save = screen.getByRole("button", { name: "保存注释" });
  expect(save.hasAttribute("disabled")).toBe(true);
  ta.setSelectionRange(1, 2);
  fireEvent.click(screen.getByRole("button", { name: /^美元绿 / }));
  expect(save.hasAttribute("disabled")).toBe(false);
  fireEvent.click(save);
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: expect.objectContaining({ id: "404", text: "已有内容", marks: [{ a: 1, b: 2, c: 3 }] }) }));
  await screen.findByText("「群组注释」已保存并读回确认。");
});

it('Word paste saves the plain body and rich table together on the main note', async () => {
  const note = { ...original, key: 'page|/word-save', id: '405', marks: [] };
  mocks.load.mockResolvedValue({ notes: [note] });
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.save.mockImplementation(async ({ data }) => ({ note: { ...note, ...data } }));
  render(<ManualNotes noteKey={note.key} scope="page" page="/word-save" label="Word" />);
  const ta = await screen.findByRole('textbox', { name: '注释内容' }) as HTMLTextAreaElement;
  ta.setSelectionRange(0, ta.value.length);
  fireEvent.paste(ta, { clipboardData: { getData: (type: string) => type === 'text/html' ? '<table><tr><td><span style="color:#ff0000">Word原文</span></td></tr></table>' : '' } });
  await waitFor(() => expect(document.querySelector('td')?.textContent).toBe('Word原文'));
  fireEvent.click(screen.getByRole('button', { name: '保存注释' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: expect.objectContaining({ text: expect.stringContaining('Word原文'), marks: expect.arrayContaining([expect.objectContaining({ c: -1, document: expect.objectContaining({ type: 'doc' }) })]) }) }));
});
