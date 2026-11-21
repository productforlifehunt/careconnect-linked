import { expect, it } from "vitest";
import { appAvatarUrl } from "./app-avatar";
import { APP_PROFILE_F } from "./app-profile-fields";

it("uses the user-specified CCT151 column a99", () => {
  expect(APP_PROFILE_F.AVATAR).toBe("a99");
  expect(appAvatarUrl({ a99: "https://example.com/avatar.png", avatar_urls: { "96": "global.png" } })).toBe("https://example.com/avatar.png");
});
it("does not fall back to a shared WordPress avatar when a99 is empty", () => {
  expect(appAvatarUrl({ a99: "", avatar_urls: { "96": "global.png" } })).toBeNull();
});