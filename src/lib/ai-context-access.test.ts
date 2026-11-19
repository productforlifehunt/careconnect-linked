import { beforeEach, describe, expect, it, vi } from "vitest";

const sources = vi.hoisted(() => ({
  people: vi.fn(), groups: vi.fn(), profile: vi.fn(),
  tips: vi.fn(), tasks: vi.fn(),
}));
vi.mock("@/services/wp-data", () => ({
  wpFetchCareTasks: async () => { sources.tasks(); return []; },
  wpFetchCaredOnes: async () => { sources.people(); return [{ user_id: "46", cared_one: { full_name: "爸爸" } }]; },
  wpFetchCareGroups: async () => { sources.groups(); return [{ id: "7", name: "私人群组" }]; },
}));
vi.mock("@/features/profile/source.wordpress", () => ({ fetchMyProfileWordPress: async () => { sources.profile(); return { general_user_role: ["caring one"] }; } }));
vi.mock("@/features/cared-ones/source.wordpress-extended", () => ({ fetchCareTipsWordPress: async (id: string) => { sources.tips(id); return [{ title: "聊天喜好", content: "喜欢聊花园里的玫瑰" }]; } }));

import { assistantDataNeeds } from "./ai-dynamic-knowledge";

beforeEach(async () => {
  vi.resetModules();
  await Promise.all([
    import("@/services/wp-data"),
    import("@/features/profile/source.wordpress"),
    import("@/features/cared-ones/source.wordpress-extended"),
  ]);
  vi.clearAllMocks();
});

describe("uploaded AI context requirements", () => {
  it("retrieves stored care tips on a companion handoff without a manual selection", async () => {
    expect(assistantDataNeeds("你去陪陪爸爸吧").careTips).toBe(true);
    expect(assistantDataNeeds("keep her company").careTips).toBe(true);
  });

  it("does not look up family data for unrelated ordinary conversation", async () => {
    const needs = assistantDataNeeds("讲个宇宙飞船的故事");
    expect(needs.careTips).toBe(false);
    expect(needs.viewer).toBe(false);
    expect(needs.medicine).toBe(false);
  });

  it("keeps the information-card conversation scoped to its person, not the visitor's tasks or groups", async () => {
    const { resolveAssistantContext } = await import("./ai-dynamic-knowledge");
    const context = await resolveAssistantContext({
      question: "我的任务和我的群组", isChinese: true, sharedCard: true,
      groupId: "7", groupName: "私人群组", sheetContext: { caredOneName: "卡片关联的人" },
    });
    expect(context).toContain("卡片关联的人");
    expect(context).not.toContain("私人群组");
    expect(sources.groups).not.toHaveBeenCalled();
    expect(sources.profile).not.toHaveBeenCalled();
    expect(sources.tasks).not.toHaveBeenCalled();
  });
});