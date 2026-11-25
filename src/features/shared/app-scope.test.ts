import { describe, expect, it } from "vitest";
import { appScopeBody, appScopeParams, isInAppScope, type AppScope } from "./app-scope";

describe("CCT121 Text App scope", () => {
  const apps: Array<[AppScope, string, string]> = [
    ["afresh", "afresh", "b55"], ["adry", "adry", "b56"],
    ["ablocked", "ablocked", "b57"], ["notchsafety", "benotch", "b58"],
    ["challenged", "challenged", "b59"], ["carecnc", "carecnc", "b60"],
  ];
  it.each(apps)("writes %s as lowercase Text", (scope, name) => {
    expect(appScopeBody("chatConversation", scope)).toEqual({ a58: name });
  });
  it.each(apps)("preserves existing %s chats without including another App", (scope, name, legacy) => {
    expect(isInAppScope("chatConversation", { a58: legacy }, scope)).toBe(true);
    expect(isInAppScope("chatConversation", { a58: name }, scope)).toBe(true);
    expect(isInAppScope("chatConversation", { a58: scope === "afresh" ? "carecnc" : "afresh" }, scope)).toBe(false);
  });
  it("queries both current names and existing option-coded chats", () => {
    const filters = appScopeParams("chatConversation", "challenged")["_filters"];
    expect(filters).toBeDefined();
    expect(JSON.parse(filters ?? "[]")).toEqual([{ field: "a58", operator: "IN", value: ["challenged", "b59"] }]);
  });
  it("leaves unrelated notification radio writes unchanged", () => {
    expect(appScopeBody("notification", "challenged")).toEqual({ a60: "b59" });
    expect(appScopeBody("notificationToken", "carecnc")).toEqual({ a61: "b60" });
  });
});