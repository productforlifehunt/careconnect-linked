import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  list: vi.fn(),
  actions: vi.fn(),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" } }) }));
vi.mock("@/contexts/SiteContext", () => ({ useSite: () => ({ id: "challenged" }) }));
vi.mock("@/lib/ai-dynamic-knowledge", () => ({
  ASSISTANT_CONVERSATION_SKILL: "conversation",
  runAssistantConversationSkill: (...args: unknown[]) => {
    state.actions(...args);
    return args[1] === "list" ? state.list() : new Promise(() => {});
  },
}));
vi.mock("@/components/ai/AICompanionChat", () => ({
  AICompanionChat: ({ threadId, onThreadCreated }: { threadId?: string; onThreadCreated: (id: string) => void }) => (
    <div>
      <output data-testid="thread">{threadId ?? "unsaved"}</output>
      <input aria-label="test message" />
      <button onClick={() => onThreadCreated("446")}>Persist turn</button>
    </div>
  ),
}));
import { AICompanionChatDialog } from "./AICompanionChatDialog";

beforeEach(() => {
  localStorage.clear();
  state.actions.mockClear();
  state.list.mockReset();
  state.list.mockResolvedValue([{ id: "445", title: "Existing", updatedAt: "2026-11-25" }]);
  localStorage.setItem("ai-active-thread", "445");
});
afterEach(cleanup);

it("switches immediately without waiting for WordPress and keeps a typed turn when it is saved", async () => {
  render(<AICompanionChatDialog open onOpenChange={() => {}} />);
  await waitFor(() => expect(screen.getByTestId("thread")).toHaveTextContent("445"));
  state.actions.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  expect(screen.getByTestId("thread")).toHaveTextContent("unsaved");
  expect(state.actions).not.toHaveBeenCalled();
  expect(localStorage.getItem("ai-active-thread")).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "test message" }), { target: { value: "Reply with the word OK." } });
  fireEvent.click(screen.getByRole("button", { name: "Persist turn" }));
  expect(screen.getByTestId("thread")).toHaveTextContent("446");
  expect(screen.getByRole("textbox", { name: "test message" })).toHaveValue("Reply with the word OK.");
});

it("does not restore old history over a new chat while its initial list read is pending", async () => {
  let resolveList: ((rows: unknown[]) => void) | undefined;
  state.list.mockImplementation(() => new Promise((resolve) => { resolveList = resolve; }));
  render(<AICompanionChatDialog open onOpenChange={() => {}} />);
  await screen.findByTestId("thread");
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  if (!resolveList) throw new Error("List read did not start");
  resolveList([{ id: "445", title: "Existing", updatedAt: "2026-11-25" }]);
  await waitFor(() => expect(screen.getByTestId("thread")).toHaveTextContent("unsaved"));
});