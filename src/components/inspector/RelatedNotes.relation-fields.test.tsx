import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
  update: vi.fn(),
  duplicate: vi.fn(),
  search: vi.fn(),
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
}));
import { RelatedNotes } from "./RelatedNotes";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("links a picked note immediately, shows progress, and updates the list after success", async () => {
  const linked = { id: "202", title: "已有关联说明", version: "1.0", text: "正文", side: "child" as const, todo: false, verified: false, relationVerified: true, relationDetails: "" };
  mocks.list.mockResolvedValue({ notes: [] });
  mocks.search.mockResolvedValue({ notes: [{ id: "202", title: "已有关联说明", version: "1.0", verified: false }] });
  let finishLink!: (result: { notes: typeof linked[] }) => void;
  mocks.link.mockReturnValue(new Promise((resolve) => { finishLink = resolve; }));

  render(<RelatedNotes noteId="101" />);
  await screen.findByText("关联注释 · 0 条");
  fireEvent.click(screen.getByRole("button", { name: "关联已有注释" }));
  fireEvent.click(await screen.findByRole("button", { name: /已有关联说明.*#202/ }));
  expect(await screen.findByText("正在关联「已有关联说明」…")).toBeDefined();
  expect(mocks.link).toHaveBeenCalledWith({ data: { id: "101", otherId: "202" } });

  finishLink({ notes: [linked] });
  expect(await screen.findByRole("button", { name: /#202 · 已有关联说明/ })).toBeDefined();
  expect(await screen.findByText("关联成功，列表已更新。")).toBeDefined();
});

it("creates a linked note with relation review fields", async () => {
  mocks.list.mockResolvedValue({ notes: [] });
  mocks.link.mockResolvedValue({
    notes: [
      {
        id: "303",
        title: "并列说明",
        text: "新内容",
        side: "child",
        verified: false,
        relationVerified: true,
        relationDetails: "共同指向同一来源。",
      },
    ],
  });

  render(<RelatedNotes noteId="101" />);
  await screen.findByText("关联注释 · 0 条");
  expect(screen.queryByText(/REL325/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "新建关联注释" }));
  fireEvent.change(screen.getByPlaceholderText("名字"), {
    target: { value: "并列说明" },
  });
  fireEvent.change(screen.getByPlaceholderText("内容"), {
    target: { value: "新内容" },
  });
  fireEvent.click(screen.getByRole("switch", { name: "新关联注释待完成" }));
  fireEvent.click(
    screen.getByRole("switch", { name: "新关联注释已手动核对笔记关联" }),
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "新关联注释已手动核对笔记关联详情" }),
    { target: { value: "共同指向同一来源。" } },
  );
  expect(screen.getAllByText("笔记关联核对")).toHaveLength(1);
  expect(screen.getAllByText("关联核对详情")).toHaveLength(1);
  expect(
    screen
      .getByRole("textbox", {
        name: "新关联注释已手动核对笔记关联详情",
      })
      .getAttribute("placeholder"),
  ).toBe("记录关联关系的说明或核对依据…");
  fireEvent.click(screen.getByRole("button", { name: "保存并关联" }));

  await waitFor(() => expect(mocks.link).toHaveBeenCalledOnce());
  expect(mocks.link).toHaveBeenCalledWith({
    data: {
      id: "101",
      create: {
        marks: [],
        title: "并列说明",
        version: "",
        text: "新内容",
        todo: true,
        relationVerified: true,
        relationDetails: "共同指向同一来源。",
      },
    },
  });
  expect(await screen.findByText(/关联已核对/)).toBeDefined();
});

it("loads and edits relation review fields on an existing linked note", async () => {
  mocks.list.mockResolvedValue({
    notes: [
      {
        id: "202",
        title: "关联说明",
        version: "",
        text: "旧内容",
        side: "child",
        todo: false,
        verified: false,
        relationVerified: true,
        relationDetails: "旧依据",
      },
    ],
  });
  mocks.update.mockResolvedValue({
    notes: [
      {
        id: "202",
        title: "关联说明",
        version: "",
        text: "旧内容",
        side: "child",
        todo: false,
        verified: false,
        relationVerified: false,
        relationDetails: "新依据",
      },
    ],
  });

  render(<RelatedNotes noteId="101" />);
  const item = await screen.findByRole("button", { name: /#202 · 关联说明/ });
  fireEvent.click(item);
  const detail = await screen.findByRole("textbox", {
    name: "关联注释已手动核对笔记关联详情",
  });
  expect(screen.getByText("笔记关联核对")).toBeDefined();
  expect(screen.getByText("关联核对详情")).toBeDefined();
  expect((detail as HTMLTextAreaElement).value).toBe("旧依据");
  fireEvent.click(
    screen.getByRole("switch", { name: "关联注释已手动核对笔记关联" }),
  );
  fireEvent.change(detail, { target: { value: "新依据" } });
  const save = screen.getByRole("button", { name: "保存" });
  expect(save.hasAttribute("disabled")).toBe(false);
  fireEvent.click(save);

  await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
  expect(mocks.update).toHaveBeenCalledWith({
    data: {
      id: "101",
      otherId: "202",
      marks: [],
      title: "关联说明",
      aiLocked: false,
      version: "",
      text: "旧内容",
      todo: false,
      verified: false,
      relationVerified: false,
      relationDetails: "新依据",
    },
  });
  await waitFor(() => expect(screen.getByText(/关联未核对/)).toBeDefined());
  expect(await screen.findByText("修改成功")).toBeDefined();
});

it("shows and saves a related note's to-do status", async () => {
  const note = { id: "202", title: "进行中的说明", version: "", text: "草稿内容", side: "child" as const, todo: false, verified: false, relationVerified: false, relationDetails: "" };
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.update.mockResolvedValue({ notes: [{ ...note, todo: true }] });

  render(<RelatedNotes noteId="101" />);
  fireEvent.click(await screen.findByRole("button", { name: /#202 · 进行中的说明/ }));
  fireEvent.click(await screen.findByRole("switch", { name: "关联注释 202 待完成" }));
  fireEvent.click(screen.getByRole("button", { name: "保存" }));

  await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
  expect(mocks.update).toHaveBeenCalledWith({
    data: {
      id: "101",
      otherId: "202",
      marks: [],
      title: "进行中的说明",
      aiLocked: false,
      version: "",
      text: "草稿内容",
      todo: true,
      verified: false,
      relationVerified: false,
      relationDetails: "",
    },
  });
  expect(await screen.findByRole("button", { name: /待完成/ })).toBeDefined();
});

it("copies a related note with its version and opens the copy for editing on Yes", async () => {
  const original = { id: "202", title: "关联说明", version: "1.0", text: "正文", side: "child" as const, todo: false, verified: true, relationVerified: true, relationDetails: "依据" };
  const copied = { id: "303", title: "关联说明", version: "2.00", text: "正文", todo: false, verified: true, relationVerified: true, relationDetails: "依据", key: "cct|303" };
  mocks.list.mockResolvedValueOnce({ notes: [original] }).mockResolvedValueOnce({ notes: [original, { ...original, id: "303", version: "2.00" }] });
  mocks.duplicate.mockResolvedValue({ note: copied });
  render(<RelatedNotes noteId="101" />);
  await screen.findByRole("button", { name: /#202 · 关联说明/ });
  fireEvent.click(screen.getByRole("button", { name: "复制版本" }));
  fireEvent.change(screen.getByRole("spinbutton", { name: "关联注释 202 新版本号" }), { target: { value: "2.0" } });
  fireEvent.click(screen.getByRole("button", { name: "创建新版本" }));
  await screen.findByText(/是否打开新版本继续编辑/);
  expect(mocks.duplicate).toHaveBeenCalledWith({ data: { id: "202", version: "2.00" } });
  fireEvent.click(screen.getByRole("button", { name: "是，打开新版本" }));
  expect(screen.getByRole("button", { name: /#303 · 关联说明/ }).getAttribute("aria-expanded")).toBe("true");
  expect(await screen.findByRole("spinbutton", { name: "关联注释版本" })).toHaveValue(2);
});

it("color-only edits save exact ranges and reload from the note", async () => {
  const note = { id: "202", title: "标色测试", version: "", text: "同词同词", side: "child" as const, todo: false, verified: false, relationVerified: false, relationDetails: "", marks: [] };
  mocks.list.mockResolvedValue({ notes: [note] });
  mocks.update.mockImplementation(async ({ data }) => ({ notes: [{ ...note, marks: data.marks }] }));
  const r = render(<RelatedNotes noteId="101" />);
  fireEvent.click(await screen.findByRole("button", { name: /#202 · 标色测试/ }));
  const input = screen.getByLabelText("关联注释内容") as HTMLTextAreaElement;
  input.setSelectionRange(2, 4);
  fireEvent.click(screen.getByRole("button", { name: /^警灯红 / }));
  fireEvent.click(screen.getByRole("button", { name: /^保存$/ }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ data: expect.objectContaining({ text: "同词同词", marks: [{ a: 2, b: 4, c: 0 }] }) }));
  await screen.findByText("修改成功");
  expect(r.container.querySelectorAll('[aria-hidden] span')[0]?.textContent).toBe("同词");
});

it("new related notes submit their selected colors with the first save", async () => {
  mocks.list.mockResolvedValue({ notes: [] });
  mocks.link.mockResolvedValue({ notes: [] });
  render(<RelatedNotes noteId="101" />);
  await screen.findByText("关联注释 · 0 条");
  fireEvent.click(screen.getByRole("button", { name: "新建关联注释" }));
  fireEvent.change(screen.getByPlaceholderText("名字"), { target: { value: "新标色" } });
  const ta = screen.getByPlaceholderText("内容") as HTMLTextAreaElement;
  fireEvent.change(ta, { target: { value: "同同" } });
  ta.setSelectionRange(1, 2);
  fireEvent.click(screen.getByRole("button", { name: /^红牛蓝 / }));
  fireEvent.click(screen.getByRole("button", { name: "保存并关联" }));
  await waitFor(() => expect(mocks.link).toHaveBeenCalledWith({ data: { id: "101", create: expect.objectContaining({ text: "同同", marks: [{ a: 1, b: 2, c: 4 }] }) } }));
});

it('Word paste into a new related note does not lose formatting when body and marks update together', async () => {
  mocks.list.mockResolvedValue({ notes: [] }); mocks.link.mockResolvedValue({ notes: [] });
  render(<RelatedNotes noteId="101" />);
  await screen.findByText('关联注释 · 0 条');
  fireEvent.click(screen.getByRole('button', { name: '新建关联注释' }));
  fireEvent.change(screen.getByPlaceholderText('名字'), { target: { value: 'Word' } });
  fireEvent.paste(screen.getByPlaceholderText('内容'), { clipboardData: { getData: (type: string) => type === 'text/html' ? '<p><span style="color:#ff0000">Word关联原文</span></p>' : '' } });
  await waitFor(() => expect(document.querySelector('.note-rich-content')?.textContent).toContain('Word关联原文'));
  fireEvent.click(screen.getByRole('button', { name: '保存并关联' }));
  await waitFor(() => expect(mocks.link).toHaveBeenCalledWith({ data: { id: '101', create: expect.objectContaining({ text: 'Word关联原文', marks: expect.arrayContaining([expect.objectContaining({ document: expect.objectContaining({ type: 'doc' }) })]) }) } }));
});
