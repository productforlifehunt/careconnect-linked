import { expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({ list: vi.fn(), link: vi.fn(), unlink: vi.fn(), update: vi.fn() }));
vi.mock("./inspector-notes.functions.server", () => ({ listRelatedNotes: calls.list, linkRelatedNote: calls.link, unlinkRelatedNote: calls.unlink, updateRelatedNote: calls.update }));
import { runServerAction } from "./server-actions.server";
it.each([ ["listRelatedNotes", "list"], ["linkRelatedNote", "link"], ["unlinkRelatedNote", "unlink"], ["updateRelatedNote", "update"] ] as const)("dispatches %s to the researcher-protected action", async (name, key) => {
  const request = new Request("http://localhost/api/server-actions");
  const data = { id: "10565", relationType: "b57" };
  calls[key].mockResolvedValue({ notes: [] });
  expect(await runServerAction(name, data, request)).toEqual({ notes: [] });
  expect(calls[key]).toHaveBeenCalledWith(data, request);
});