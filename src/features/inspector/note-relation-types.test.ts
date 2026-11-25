import { expect, it } from "vitest";
import { noteRelationTypes } from "./note-relation-types";

it("reads priority b56 and reference b57 from JetEngine checkbox REST metadata", () => {
  expect(noteRelationTypes('a:2:{i:0;s:3:"b56";i:1;s:3:"b57";}')).toEqual(["b56", "b57"]);
  expect(noteRelationTypes({ b55: "true", b56: "false", b57: true })).toEqual(["b55", "b57"]);
  expect(noteRelationTypes(["b57"])).toEqual(["b57"]);
});