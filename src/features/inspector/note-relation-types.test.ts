import { expect, it } from "vitest";
import { noteRelationTypes } from "./note-relation-types";

it("reads priority b56, reference b57 and page/element b58 from JetEngine checkbox REST metadata", () => {
  expect(noteRelationTypes('a:3:{i:0;s:3:"b56";i:1;s:3:"b57";i:2;s:3:"b58";}')).toEqual(["b56", "b57", "b58"]);
  expect(noteRelationTypes({ b55: "true", b56: "false", b57: true, b58: "1" })).toEqual(["b55", "b57", "b58"]);
  expect(noteRelationTypes(["b58"])).toEqual(["b58"]);
});