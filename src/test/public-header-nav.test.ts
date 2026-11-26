import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import { buildPublicNav } from "@/config/nav";

const t = ((key: string) => key) as TFunction;
const site = {
  id: "challenged",
  family: "challenged",
  features: { paidCaregivers: true, facilities: false, community: false },
  navLabels: { careGroups: "Care Teams", caredOnes: "Cared Ones" },
};

describe("public header navigation", () => {
  it("keeps the five branded guides in the resources row in order", () => {
    const items = buildPublicNav({ site, t, isChinese: false });
    expect(items.filter((item) => item.group === "resources").map((item) => item.url)).toEqual([
      "/awared",
      "/cared",
      "/coped",
      "/safed",
      "/accompanied",
      "/articles",
    ]);
  });

  it("provides the two companion-search destinations and the standalone AI destination", () => {
    const items = buildPublicNav({ site, t, isChinese: false });
    expect(items.find((item) => item.url === "/search-local-caregiver")?.title).toBe("nav.findLocalCompanion");
    expect(items.find((item) => item.url === "/search-remote-caregiver")?.title).toBe("nav.findRemoteCompanion");
    expect(items.find((item) => item.url === "/ai-companion")?.title).toBe("nav.aiCompanion");
  });

  it("provides the care-team page used by find and create menu actions", () => {
    const items = buildPublicNav({ site, t, isChinese: false });
    expect(items.find((item) => item.url === "/care-circle")?.title).toBe("Care Teams");
  });
});
