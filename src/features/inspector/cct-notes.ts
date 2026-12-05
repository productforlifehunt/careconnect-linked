import type { SourceAnnotation } from './source-notes';

/** Location bindings are inspector configuration, not WordPress business relations. */
export interface NoteBinding {
  tabOrder?: number | undefined;
  key: string;
  id: string;
  scope: 'element' | 'page' | 'site';
  page: string;
  label: string;
  locked?: boolean | undefined;
  source?: SourceAnnotation['source'];
  alias?: string | undefined;
}
export interface CCTNote extends SourceAnnotation {
  id: string;
  title: string;
  version?: string | undefined;
  noteType?: "b55" | "b56" | undefined;
  tabOrder?: number | undefined;
  /** CCT324 a67 笔记类别：a55 总功能逻辑 / a56 数据类型 / a57 动态读写元素 / a58 其他 / a59 复合总功能逻辑 / a60 页面 / a61 静态读写元素。 */
  category?: string | undefined;
  /** CCT324 a57 App分类：b55 通用 / b56 Notch系独有 / b57 Care系独有。 */
  appScope?: string | undefined;
  /** CCT324 a68: b55 已核对 / b56 未核对; independent of content/relation checks. */
  uniqueness?: string | undefined;
  locked?: boolean | undefined;
  /** CCT324 a65: note is still being edited. */
  todo?: boolean | undefined;
  /** CCT324 a66: prohibit AI changes; human editing remains available. */
  aiLocked?: boolean | undefined;
  /** CCT324 已手动核对 (a58): b55 是 / b56 否。 */
  verified?: boolean | undefined;
  /** CCT324 a60/a61: whether the note's REL325 connections were reviewed and the review details. */
  relationVerified?: boolean | undefined;
  relationDetails?: string | undefined;
}
export function bindCCTNotes(rows: CCTNote[], bindings: NoteBinding[]): CCTNote[] {
  const byId = new Map(rows.map(row => [row.id, row]));
  return [...rows, ...bindings.map(binding => {
    const row = byId.get(binding.id);
    if (!row) throw new Error(`注释 #${binding.id} 不存在，不能显示其他注释代替。`);
    return { ...row, ...binding };
  })];
}
export function noteCatalogue(notes: Map<string, SourceAnnotation>): CCTNote[] {
  const unique = new Map<string, CCTNote>();
  notes.forEach(note => { if (note.id && note.title !== undefined) unique.set(note.id, note as CCTNote); });
  return [...unique.values()].sort((a,b) => a.title.localeCompare(b.title, 'zh') || Number(a.id) - Number(b.id));
}
export function replaceCCTNote(notes: Map<string, SourceAnnotation>, updated: CCTNote) {
  const next = new Map(notes);
  next.forEach((note, key) => {
    if (note.id === updated.id)
      next.set(key, {
        ...note,
        text: updated.text,
        marks: updated.marks,
        title: updated.title,
        version: updated.version,
        noteType: updated.noteType,
        tabOrder: updated.tabOrder,
        category: updated.category,
        uniqueness: updated.uniqueness,
        todo: updated.todo,
        aiLocked: updated.aiLocked,
        updatedAt: updated.updatedAt,
        verified: updated.verified,
        relationVerified: updated.relationVerified,
        relationDetails: updated.relationDetails,
      } as CCTNote);
  });
  next.set(updated.key, updated);
  return next;
}
