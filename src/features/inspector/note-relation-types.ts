export type NoteRelationType = "b55" | "b56" | "b57" | "b58";

/** REL325 a55 is a JetEngine checkbox, including PHP-serialized REST values. */
export function noteRelationTypes(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string") {
    if (value.startsWith("a:")) return [...value.matchAll(/s:\d+:"([^"]+)";/g)].map((match) => match[1] || "");
    try { return noteRelationTypes(JSON.parse(value)); } catch { return value ? [value] : []; }
  }
  if (value && typeof value === "object") return Object.entries(value).filter(([, checked]) => checked === true || checked === "true" || checked === "1").map(([key]) => key);
  return [];
}