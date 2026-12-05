import { expect, it } from "vitest";
import { filterNoteCategory } from "./note-category";

const notes = ["a55", "a56", "a57", "a58", "a59", "a60", "a61"].map((category, index) => ({ id: String(index + 1), category }));
it.each(["a55", "a56", "a57", "a58", "a59", "a60", "a61"])("filters category %s without including any other category", (category) => {
  expect(filterNoteCategory(notes, category)).toEqual(notes.filter((note) => note.category === category));
});
it("includes unclassified notes only under other, and all returns every note", () => {
  const unclassified: { id: string; category?: string } = { id: "6" };
  const rows = [...notes, unclassified];
  expect(filterNoteCategory(rows, "a58").map((note) => note.id)).toEqual(["4", "6"]);
  expect(filterNoteCategory(rows, "all")).toEqual(rows);
});