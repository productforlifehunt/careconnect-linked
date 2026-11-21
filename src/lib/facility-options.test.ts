import { expect, test } from "vitest";
import { toCodeList } from "./facility-options";
test("jetengine checkbox object", () => {
  expect(toCodeList({ b55: "true", b56: "false" })).toEqual(["b55"]);
  expect(toCodeList({ b55: "false" })).toEqual([]);
});
