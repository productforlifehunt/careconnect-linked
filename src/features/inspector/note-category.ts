export const NOTE_CATEGORIES = [
  ["a55", "单项总功能逻辑"],
  ["a59", "复合总功能逻辑"],
  ["a56", "数据类型"],
  ["a60", "页面"],
  ["a57", "动态读写元素"],
  ["a61", "静态读写元素"],
  ["a58", "其他"],
] as const;

export function filterNoteCategory<T extends { category?: string | undefined }>(notes: T[], category: string): T[] {
  return category === "all" ? notes : notes.filter((note) => (note.category || "a58") === category);
}

export const NOTE_APP_SCOPES = [
  ["b55", "通用"],
  ["b56", "Notch系独有"],
  ["b57", "Care系独有"],
] as const;

export const NOTE_CATEGORY_CHANGED = "inspector-note-category-changed";