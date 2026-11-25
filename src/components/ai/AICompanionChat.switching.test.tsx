import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ load: vi.fn(), create: vi.fn(), append: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "zh" } }) }));
vi.mock("@/contexts/SiteContext", () => ({ useSite: () => ({ id: "challenged", family: "dementia" }) }));
vi.mock("@/lib/family-voices", () => ({}));
vi.mock("@/lib/ai", () => ({
  trimMessagesToCharLimit: (messages: unknown[]) => messages,
  parseAIJson: () => null,
  streamChatTextOnly: (_messages: unknown, handlers: { onTextDelta: (delta: string, full: string) => void }) => {
    handlers.onTextDelta("OK", "OK");
    return { abort: () => {}, result: Promise.resolve("OK") };
  },
}));
vi.mock("@/lib/ai-dynamic-knowledge", () => ({ ASSISTANT_CONVERSATION_SKILL: "assistant-conversations", runAssistantConversationSkill: (_skill: string, operation: string, input?: { id: string }) => {
  if (operation === "create") return state.create();
  if (operation === "append") return state.append(input);
  if (operation === "touch") return Promise.resolve();
  return state.load(input?.id);
} }));
vi.mock("@/lib/ai-static-knowledge", () => ({ appGuideEntries: () => [] }));
vi.mock("@/components/ai/CareTipContextPicker", () => ({ CareTipContextPicker: () => null }));
vi.mock("@/components/ai-elements/conversation", () => ({ Conversation: ({ children }: any) => <div>{children}</div>, ConversationContent: ({ children }: any) => <div>{children}</div>, ConversationScrollButton: () => null }));
vi.mock("@/components/ai-elements/message", () => ({ Message: ({ children }: any) => <div>{children}</div>, MessageContent: ({ children }: any) => <div>{children}</div>, MessageResponse: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/ai-elements/prompt-input", () => ({ PromptInput: ({ children, onSubmit }: any) => <form onSubmit={(event) => { event.preventDefault(); onSubmit({ text: event.currentTarget.querySelector("textarea")?.value || "" }); }}>{children}</form>, PromptInputBody: ({ children }: any) => <div>{children}</div>, PromptInputFooter: ({ children }: any) => <div>{children}</div>, PromptInputTextarea: (props: any) => <textarea {...props} />, PromptInputSubmit: () => null }));
vi.mock("@/components/ai-elements/shimmer", () => ({ Shimmer: ({ children }: any) => <span>{children}</span> }));

import { AICompanionChat } from "./AICompanionChat";

afterEach(() => { cleanup(); state.load.mockReset(); state.create.mockReset(); state.append.mockReset(); });
function mount(id: string) {
  const client = new QueryClient();
  const chat = (threadId: string) => <QueryClientProvider client={client}><AICompanionChat active threadId={threadId} /></QueryClientProvider>;
  const result = render(chat(id));
  return { ...result, select: (nextId: string) => result.rerender(chat(nextId)) };
}

it("replaces the first conversation's user and assistant messages when selecting another conversation", async () => {
  state.load.mockImplementation(async (id: string) => [{ role: "user", content: `问题-${id}` }, { role: "assistant", content: `回答-${id}` }]);
  const chat = mount("101");
  await screen.findByText("回答-101");
  chat.select("102");
  await screen.findByText("回答-102");
  expect(screen.queryByText("问题-101")).toBeNull();
  expect(screen.queryByText("回答-101")).toBeNull();
});

it("does not let a late history response replace the conversation selected last", async () => {
  let finishFirst: ((rows: { role: string; content: string }[]) => void) | undefined;
  state.load.mockImplementation((id: string) => id === "101" ? new Promise((resolve) => { finishFirst = resolve; }) : Promise.resolve([{ role: "assistant", content: "最后选择的对话" }]));
  const chat = mount("101");
  await waitFor(() => expect(state.load).toHaveBeenCalledWith("101"));
  chat.select("102");
  await screen.findByText("最后选择的对话");
  await act(async () => { finishFirst?.([{ role: "assistant", content: "迟到的旧对话" }]); });
  expect(screen.queryByText("迟到的旧对话")).toBeNull();
  expect(screen.getByText("最后选择的对话")).toBeInTheDocument();
});

it("keeps the first user turn and reply while adopting its newly created saved thread", async () => {
  state.create.mockResolvedValue("446");
  state.append.mockImplementation(() => new Promise(() => {}));
  state.load.mockResolvedValue([]);
  const client = new QueryClient();
  const chat = (threadId?: string) => <QueryClientProvider client={client}><AICompanionChat active {...(threadId ? { threadId } : {})} request={{ contextPrompt: "Reply briefly." }} /></QueryClientProvider>;
  const rendered = render(chat());
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Reply with the word OK." } });
  const form = input.closest("form");
  if (!form) throw new Error("Missing message form");
  fireEvent.submit(form);
  await screen.findByText("OK");
  await waitFor(() => expect(state.create).toHaveBeenCalledTimes(1));
  rendered.rerender(chat("446"));
  expect(screen.getByText("Reply with the word OK.")).toBeInTheDocument();
  expect(screen.getByText("OK")).toBeInTheDocument();
  expect(state.load).not.toHaveBeenCalled();
});