import { expect, it, vi } from "vitest";
import { HUB_ARTICLES } from "@/data/hub-articles";
import { ISUPPORT_MODULES, loadLessonContent } from "@/data/isupport-modules";
import { contentUrl, HUB_PATHS, resourcePath, sectionKey } from "./content-url";
import { fetchContentAnchor } from "./url-anchor";
import { wordpressCCTFetch } from "@/features/shared/wordpress-client";
vi.mock("@/features/shared/wordpress-client", () => ({ wordpressCCTFetch: vi.fn() }));

it("every article, module, lesson and child lesson has its own URL", async () => {
  const urls = HUB_ARTICLES.map(a => contentUrl(`${HUB_PATHS[a.hub]}/${a.key}`));
  for (const module of ISUPPORT_MODULES) {
    urls.push(contentUrl(resourcePath(module.key)));
    for (const lesson of module.lessons) {
      urls.push(contentUrl(resourcePath(module.key, lesson.key)));
      const content = await loadLessonContent(module.key, lesson.key);
      for (const section of content?.sections ?? []) urls.push(contentUrl(resourcePath(module.key, lesson.key, sectionKey(section.heading))));
    }
  }
  expect(urls).toHaveLength(224);
  expect(new Set(urls).size).toBe(224);
});

it("matches only CCT217 a55 URL, not title, row order or hardcoded IDs", async () => {
  const url = "https://careconnect-linked.lovable.app/resources/introduction/intro-to-dementia?__site=challenged";
  vi.mocked(wordpressCCTFetch).mockResolvedValue([{ _ID: 900, a55: url }, { _ID: 6, a55: "Introduction to dementia" }]);
  expect(await fetchContentAnchor(url)).toBe(900);
  expect(wordpressCCTFetch).toHaveBeenLastCalledWith("challenged_content", { params: { a55: url, _limit: 2 } });
  vi.mocked(wordpressCCTFetch).mockResolvedValue([{ _ID: 6, a55: "Introduction to dementia" }]);
  await expect(fetchContentAnchor(url)).rejects.toThrow("CCT217 a55");
});