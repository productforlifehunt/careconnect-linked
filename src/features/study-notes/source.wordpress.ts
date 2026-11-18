/**
 * Study notes & lesson-completion tracking.
 * Data dictionary (the only source of truth):
 *   CCT 218 `study_notes` — a55 Title, a56 Content
 *   REL 256: 217. Challenged App Content → 218. User's study notes (1:M, no meta)
 *   REL 257: 217. Challenged App Content → 209. Cared one's care tip (1:M)
 *   Progress, read state and favourites live in the browser (content-local-state.ts).
 */
import { wordpressCCTFetch, wordpressFetch } from "@/features/shared/wordpress-client";
import { readLinkedCCTRows } from "@/features/shared/cct-rows";
import { getCurrentUserIdNumber } from "@/features/shared/current-user";
import { R, T } from "@/integrations/wp-schema";

const SLUG = T.studyNote.slug;
const F = { title: T.studyNote.f.TITLE, content: T.studyNote.f.CONTENT };
const REL_ARTICLE_NOTES = R.contentStudyNotes;


export interface StudyNote {
  id: string;
  title: string;
  content: string;
  article_id: string;
  created_at?: string | null | undefined;
  updated_at?: string | null | undefined;
}

function normalizeArticleId(id: string | number): number {
  return Number(String(id).replace(/^wp-/, ""));
}

export async function fetchStudyNotesForArticle(articleId: string | number): Promise<StudyNote[]> {
  const aid = normalizeArticleId(articleId);
  const userId = getCurrentUserIdNumber();
  if (!aid) throw new Error("Invalid article ID");
    const rels = await wordpressFetch<any[]>(`jet-rel/${REL_ARTICLE_NOTES}/children/${aid}`);
    const noteIds = (Array.isArray(rels) ? rels : []).map((r: any) => Number(r.child_object_id)).filter(Boolean);
    if (noteIds.length === 0) return [];
    const fetched = await readLinkedCCTRows(SLUG, noteIds.map(String));
    const rowsById = new Map(fetched.map((row) => [String(row.id ?? row._ID), row]));
    return noteIds
      .map((noteId) => rowsById.get(String(noteId)))
      .filter((note: any) => note && (!userId || Number(note.author_id) === userId))
      .map((note: any) => ({
        id: String(note.id ?? note._ID),
        title: note[F.title] ?? "",
        content: note[F.content] ?? "",
        article_id: String(articleId),
        created_at: note.created_at ?? null,
        updated_at: note.updated_at ?? null,
      }));
}

export async function createStudyNote(input: {
  article_id: string | number;
  title: string;
  content: string;
}): Promise<StudyNote | null> {
  const aid = normalizeArticleId(input.article_id);
  if (!aid) throw new Error("Invalid article ID");
  const created: any = await wordpressCCTFetch(SLUG, {
    method: "POST",
    body: { [F.title]: input.title, [F.content]: input.content },
  });
  const newId = Number(created?.item_id ?? created?._ID ?? created?.id ?? 0);
  if (!newId) throw new Error("Study note was created without an item ID");
  await wordpressFetch(`jet-rel/${REL_ARTICLE_NOTES}`, {
      method: "POST",
      body: { parent_id: aid, child_id: newId, context: "child", store_items_type: "update" },
  });
  return { id: String(newId), title: input.title, content: input.content, article_id: String(input.article_id) };
}

export async function updateStudyNote(id: string, patch: { title?: string | undefined; content?: string | undefined }): Promise<void> {
  const body: Record<string, any> = {};
  if (patch.title !== undefined) body[F.title] = patch.title;
  if (patch.content !== undefined) body[F.content] = patch.content;
  await wordpressCCTFetch(SLUG, { id, method: "PUT", body });
}

export async function deleteStudyNote(id: string): Promise<void> {
  await wordpressCCTFetch(SLUG, { id, method: "DELETE" });
}

/** Save a study note as a care tip (CCT 209) for one cared one: REL 243 to the cared one, REL 257 to the CCT 217 content row. */
export async function saveStudyNoteAsCareTip(input: { article_id: string | number; cared_one_id: string; title: string; content: string }): Promise<void> {
  const aid = normalizeArticleId(input.article_id);
  const { createCareTipWordPress } = await import("@/features/cared-ones/source.wordpress-extended");
  const tipId = await createCareTipWordPress({ user_id: input.cared_one_id, title: input.title, content: input.content });
  await wordpressFetch(`jet-rel/${R.contentCareTips}`, {
    method: "POST",
    body: { parent_id: aid, child_id: tipId, context: "child", store_items_type: "update" },
  });
}
