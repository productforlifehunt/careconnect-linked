import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  wordpressCCTFetch: vi.fn(),
  wordpressFetch: vi.fn(),
  fetchWPUserPublicProfilesBatch: vi.fn(),
}));

vi.mock("@/features/shared/wordpress-client", () => ({
  wordpressCCTFetch: mocks.wordpressCCTFetch,
  wordpressFetch: mocks.wordpressFetch,
}));

vi.mock("@/features/shared/wp-users", () => ({
  fetchWPUserPublicProfilesBatch: mocks.fetchWPUserPublicProfilesBatch,
}));

vi.mock("@/services/wp-auth", () => ({
  getStoredWPUser: () => ({ user_id: 70 }),
}));

import {
  fetchHelpTaskPostersWordPress,
  fetchHelpTaskRowsWordPress,
  fetchHelpTasksWordPress,
  shareTaskWordPress,
  unshareTaskWordPress,
} from "./tasks-needing-help";
import { T } from "@/integrations/wp-schema";

const taskRow = {
  id: "17",
  cct_author_id: "42",
  [T.careTask.f.TITLE]: "Morning visit",
  [T.careTask.f.TASK_HELP_STATUS]:
    T.careTask.opt.TASK_HELP_STATUS.TASK_NEEDS_HELP,
  [T.careTask.f.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD]: "b55",
};

describe("shared care task reads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.wordpressCCTFetch.mockResolvedValue([taskRow]);
    mocks.fetchWPUserPublicProfilesBatch.mockResolvedValue({
      profiles: new Map([[42, { full_name: "Care partner", avatar_url: "avatar.png", location: "Beijing" }]]),
      relationErrors: new Map(),
    });
  });

  it("returns task rows without waiting for poster profile reads", async () => {
    const tasks = await fetchHelpTaskRowsWordPress();

    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.title).toBe("Morning visit");
    expect(tasks[0]?.poster).toBeUndefined();
    expect(mocks.fetchWPUserPublicProfilesBatch).not.toHaveBeenCalled();
  });

  it("batches duplicate poster IDs and returns profiles keyed by user ID", async () => {
    const posters = await fetchHelpTaskPostersWordPress([42, "wp-42", 42]);

    expect(mocks.fetchWPUserPublicProfilesBatch).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWPUserPublicProfilesBatch).toHaveBeenCalledWith([42]);
    expect(posters["42"]).toMatchObject({
      full_name: "Care partner",
      avatar_url: "avatar.png",
    });
  });

  it("keeps the enriched read available to callers that need poster details", async () => {
    const tasks = await fetchHelpTasksWordPress();

    expect(tasks[0]?.poster).toMatchObject({
      id: "wp-42",
      full_name: "Care partner",
      avatar_url: "avatar.png",
      location: "Beijing",
    });
  });

  it("shows a70=b55 for every help status, excluding No and missing sharing values", async () => {
    mocks.wordpressCCTFetch.mockResolvedValue([
      ...["b55", "b56", "b57"].map((status) => ({ ...taskRow, id: status, a65: status, a70: "b55" })),
      { ...taskRow, id: "private", a65: "b56", a70: "b56" },
      { ...taskRow, id: "legacy", a65: "b57", a70: "" },
    ]);
    const tasks = await fetchHelpTaskRowsWordPress();
    expect(tasks.map((task) => task.id)).toEqual(["b55", "b56", "b57"]);
    expect(tasks.map((task) => task.status)).toEqual(["no_help_needed", "open", "filled"]);
    const params = mocks.wordpressCCTFetch.mock.calls[0]?.[1]?.params;
    expect(JSON.parse(params?._filters ?? "[]")).toEqual([{ field: "a70", operator: "=", value: "b55" }]);
  });

  it("sharing writes a70=b55 without changing a65", async () => {
    await shareTaskWordPress("17");
    expect(mocks.wordpressCCTFetch).toHaveBeenCalledWith("care_task", {
      id: "17", method: "PUT", body: { a70: "b55", a68: "b56", a69: "" },
    });
  });

  it("unsharing writes only a70=b56, preserving help status and payment", async () => {
    await unshareTaskWordPress("17");
    expect(mocks.wordpressCCTFetch).toHaveBeenCalledWith("care_task", {
      id: "17", method: "PUT", body: { a70: "b56" },
    });
  });
});
