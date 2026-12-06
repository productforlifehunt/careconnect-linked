import { z } from "zod";
import { normalizeNoteVersion, noteVersionOptions } from "@/features/inspector/note-filters";
const versionSchema = z.string().trim().refine(value => !value || /^\d+(?:\.\d{1,2})?$/.test(value), "版本须为非负数字，最多两位小数。").transform(normalizeNoteVersion);

/** Researcher-only: read manual notes for an element and its page. */
/** Researcher-only: read every saved note in one call (the inspector caches them in the browser). */
/** Researcher-only: save (overwrite) the manual note for one element or page. */
const marksSchema = z.array(z.object({ a: z.number().int().nonnegative(), b: z.number().int().nonnegative(), c: z.number().int().min(-1).max(10), document: z.object({ type: z.literal('doc'), content: z.array(z.record(z.string(), z.unknown())) }).optional() })).optional();
const noteId = z.string().regex(/^\d+$/);
/** Explicit user submission to one existing record; never creates bindings or relations. */
function wpToken(request: Request): string | undefined {
  return request.headers.get("X-WP-Token") || undefined;
}
async function researcherOnly(request: Request): Promise<string | undefined> {
  const { verifyResearcher } = await import('./inspector-ai.server');
  try { await verifyResearcher(wpToken(request) || ""); return undefined; } catch (e) { return e instanceof Error ? e.message : 'Forbidden'; }
}

/** Researcher-only: notes linked to one CCT324 note through REL325. */
/** Researcher-only: link an existing note (or a newly created one) to the current note through REL325. */
/** Researcher-only: edit a related note (name, content, manual-check flag) and return the refreshed REL325 list. */

export async function loadInspectorNotes(rawData: unknown, request: Request) {
  const data = z.object({
    keys: z.array(z.string().min(1).max(600)).min(1).max(5),
    fingerprint: z.string().max(600).optional(),
    tag: z.string().max(60).optional(),
    page: z.string().max(400).optional(),
    priorKey: z.string().min(1).max(600).optional(),
    priorLabel: z.string().max(400).optional(),
    legacy: z.union([
      z.object({ key: z.string().min(1).max(600), label: z.string().max(400) }),
      z.array(z.object({ key: z.string().min(1).max(600), label: z.string().max(400) })).min(1).max(8),
    ]).optional(),
    alias: z.string().max(600).optional(),
  }).parse(rawData);
  const token = wpToken(request);
  const { verifyResearcher } = await import("./inspector-ai.server");
  try {
    await verifyResearcher(token || "");
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Forbidden", notes: [] };
  }

  const notesService = await import("./inspector-notes.server");
  const {
    readNoteForKey,
    readNoteForFingerprint,
    readNotesForPosition,
  } = notesService;
  try {
    const positionNotesByKey = await Promise.all(
      data.keys.map((key) => readNotesForPosition(key, token)),
    );
    const positionNotes = positionNotesByKey[0] || [];
    const notes: NonNullable<Awaited<ReturnType<typeof readNoteForKey>>>[] =
      data.keys.flatMap((key, index) => {
        const candidates = positionNotesByKey[index] || [];
        const exact = candidates.filter((note) => note.key === key);
        const matches = exact.length ? exact : candidates;
        const selected = [...matches].sort(
          (a, b) => Number(a.id) - Number(b.id),
        )[0];
        return selected ? [selected] : [];
      });
    const { matchingLegacyLabel } = await import("@/features/inspector/legacy-match");
    let warning: string | undefined;
    const migrationCandidates: Array<{ key: string; id: string; title: string; label: string; reason: string }> = [];
    const seen = new Set<string>();
    const listCandidate = (note: Awaited<ReturnType<typeof readNoteForKey>>, key: string, label: string, reason: string) => {
      if (!note?.id) return;
      const signature = `${note.id}|${key}`;
      if (seen.has(signature)) return;
      seen.add(signature);
      migrationCandidates.push({ key, id: note.id, title: note.title || "（无标题）", label, reason });
    };
    // Old positions are only offered for explicit linking; reading never writes a binding,
    // so an element cleared elsewhere stays empty and no note is attached without a click.
    const rebind = async (
      note: NonNullable<Awaited<ReturnType<typeof readNoteForKey>>>,
      label: string,
    ) => {
      listCandidate(note, note.key || data.keys[0]!, label, "旧位置记录，未自动关联；确认后点「关联此条」");
    };

    if (!notes.length && data.priorKey && data.page) {
      const previous = await readNoteForKey(data.priorKey, token);
      if (previous?.scope === "element" && data.priorLabel && matchingLegacyLabel(previous.label, data.priorLabel)) {
        await rebind(previous, data.priorLabel);
      } else if (previous) {
        listCandidate(previous, data.priorKey, data.priorLabel || "", "旧可见位置存在笔记，但标签未能核对一致");
      }
    }
    if (!notes.length && data.legacy) {
      const entries = Array.isArray(data.legacy) ? data.legacy : [data.legacy];
      const candidateMap = new Map<string, { key: string; label: string; strong: boolean }>();
      for (const entry of entries) {
        candidateMap.set(entry.key, { key: entry.key, label: entry.label, strong: true });
        const parts = entry.key.split("|");
        if (parts[0] === "el" && parts.length > 3) {
          const fallbackKey = parts.slice(0, -1).join("|");
          if (!candidateMap.has(fallbackKey)) candidateMap.set(fallbackKey, { key: fallbackKey, label: entry.label, strong: false });
        }
      }
      const candidates = [...candidateMap.values()];
      const oldRows = (await Promise.all(candidates.map((candidate) => readNoteForKey(candidate.key, token))))
        .flatMap((note, index) => note ? [{ note, candidate: candidates[index]! }] : []);
      const matches = oldRows.filter(({ note, candidate }) => matchingLegacyLabel(note.label, candidate.label));
      const strongMatches = matches.filter(({ candidate }) => candidate.strong);
      const preferredMatches = strongMatches.length ? strongMatches : matches;
      const matchIds = new Set(preferredMatches.map(({ note }) => note.id));
      if (matchIds.size === 1) {
        const match = preferredMatches[0]!;
        await rebind(match.note, match.candidate.label);
      } else if (matchIds.size > 1) {
        warning = `发现多个旧元素绑定符合当前标签（${[...matchIds].map((id) => `CCT324 #${id}`).join("、")}），未自动绑定。请在“选择其他注释”中明确选择。`;
        for (const { note, candidate } of preferredMatches) listCandidate(note, candidate.key, candidate.label, "多个旧位置同时符合，未自动猜绑");
      } else if (oldRows.length) {
        warning = "发现旧元素绑定，但没有一个能与当前可见标签唯一核对一致，未自动绑定。";
        for (const { note, candidate } of preferredMatches.length ? preferredMatches : oldRows) listCandidate(note, candidate.key, candidate.label, "旧绑定标签未核对一致");
      }
    }
    if (!notes.length && data.fingerprint && data.tag && data.page) {
      const currentLabel = Array.isArray(data.legacy) ? data.legacy[0]?.label : data.legacy?.label;
      const recovered = await readNoteForFingerprint(data.keys[0]!, data.fingerprint, data.tag, data.page, currentLabel, token);
      if (recovered) await rebind(recovered, recovered.label || "");
    }
    const currentPositionNotes = positionNotes;
    return {
      notes,
      positionNotes: currentPositionNotes,
      ...(warning ? { warning } : {}),
      ...(migrationCandidates.length ? { migrationCandidates } : {}),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "读取失败", notes: [] };
  }
}

export async function listInspectorPositionNotes(rawData: unknown, request: Request) {
  const data = z.object({ key: z.string().min(1).max(600) }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied, notes: [] };
  try {
    const { readNotesForPosition } = await import("./inspector-notes.server");
    return { notes: await readNotesForPosition(data.key, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "读取失败", notes: [] };
  }
}

export async function unlinkInspectorPositionNote(rawData: unknown, request: Request) {
  const data = z.object({ key: z.string().min(1).max(600), id: noteId }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied, removedKeys: [] };
  try {
    const { unlinkNoteFromPosition } = await import("./inspector-notes.server");
    return { removedKeys: await unlinkNoteFromPosition(data.key, data.id, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "解除关联失败", removedKeys: [] };
  }
}

export async function deleteInspectorNote(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { deleteInspectorNote: removeNote } = await import("./inspector-notes.server");
    return { deleted: await removeNote(data.id, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "删除注释失败" };
  }
}

export async function reorderInspectorPositionNotes(rawData: unknown, request: Request) {
  const data = z.object({
    key: z.string().min(1).max(600),
    noteType: z.enum(["b55", "b56"]),
    ids: z.array(noteId),
  }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied, notes: [] };
  try {
    const { reorderPositionNotes } = await import("./inspector-notes.server");
    return { notes: await reorderPositionNotes(data.key, data.noteType, data.ids, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "顺序保存失败", notes: [] };
  }
}

export async function setInspectorNoteCategory(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId, category: z.enum(["a55", "a56", "a57", "a58", "a59", "a60", "a61"]) }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { setNoteCategory } = await import("./inspector-notes.server");
    return { note: await setNoteCategory(data.id, data.category, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "类别保存失败" };
  }
}

export async function listInspectorCategoryNotes(rawData: unknown, request: Request) {
  const data = z.object({ category: z.enum(['a56', 'a57', 'a61', 'a60']) }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied, notes: [] };
  try {
    const { readCategoryNotes } = await import('./inspector-notes.server');
    return { notes: await readCategoryNotes(data.category, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : '读取失败', notes: [] };
  }
}

export async function loadAllInspectorNotes(rawData: unknown, request: Request) {
  const data = rawData as Record<string, any> | undefined;
  const token = wpToken(request);

    const { verifyResearcher } = await import("./inspector-ai.server");
    try { await verifyResearcher(token || ""); } catch (e) { return { error: e instanceof Error ? e.message : "Forbidden", notes: [] }; }
    const { readAllNotes } = await import("./inspector-notes.server");
    const { encodeNotes } = await import('@/features/inspector/notes-transport');
    try { return { compressedNotes: await encodeNotes(await readAllNotes(token)) }; } catch (e) { return { error: e instanceof Error ? e.message : "读取失败", notes: [] }; }
  
}

export async function searchInspectorNotes(rawData: unknown, request: Request) {
  const data = z.object({ q: z.string().max(200), body: z.string().max(200).default(""), version: z.string().default(""), appScope: z.enum(["", "b55", "b56", "b57"]).default(""), status: z.enum(["all", "verified", "unverified"]) }).parse(rawData);
  const token = wpToken(request);
  const { verifyResearcher } = await import("./inspector-ai.server");
  try {
    await verifyResearcher(token || "");
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Forbidden", notes: [] };
  }
  try {
    const { searchNotes } = await import("./inspector-notes.server");
    return { notes: await searchNotes(data.q, data.status, token, data.body, data.version, data.appScope) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "搜索失败", notes: [] };
  }
}

export async function saveInspectorNote(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ key: z.string().min(1).max(600), scope: z.enum(["element", "page", "site"]), page: z.string().max(400), label: z.string().max(400), title: z.string().min(1).max(240), marks: marksSchema, version: versionSchema.optional(), noteType: z.enum(["b55", "b56"]).optional(), tabOrder: z.number().int().positive().optional(), id: z.string().regex(/^\d+$/).optional(), create: z.boolean().optional(), verified: z.boolean().optional(), aiLocked: z.boolean().optional(), relationVerified: z.boolean().optional(), relationDetails: z.string().max(100_000).optional(), text: z.string().max(100_000), source: z.object({ file: z.string().min(1).max(300), line: z.number().int().positive(), endLine: z.number().int().positive(), tag: z.string().min(1).max(60), digest: z.string().regex(/^[0-9a-f]{64}$/) }).optional(), alias: z.string().max(600).optional() }).parse(input));
  const data = validate(rawData);

    const { verifyResearcher } = await import("./inspector-ai.server");
    const token = wpToken(request);
    try { await verifyResearcher(token || ""); } catch (e) { return { error: e instanceof Error ? e.message : "Forbidden" }; }
    const { writeNote } = await import("./inspector-notes.server");
    try { return { note: await writeNote(data, token) }; } catch (e) { return { error: e instanceof Error ? e.message : "保存失败" }; }
  
}

export async function updateBoundInspectorNote(rawData: unknown, request: Request) {
  const data = z.object({
    key: z.string().min(1).max(600),
    id: noteId,
    title: z.string().min(1).max(240),
    text: z.string().max(100_000),
    version: versionSchema,
    noteType: z.enum(["b55", "b56"]),
    tabOrder: z.number().int().positive(),
    verified: z.boolean(),
    relationVerified: z.boolean(),
    relationDetails: z.string().max(100_000),
    aiLocked: z.boolean().optional(),
    marks: marksSchema,
  }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { updateBoundNote } = await import("./inspector-notes.server");
    return { note: await updateBoundNote(data.key, data.id, data, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "保存失败" };
  }
}

export async function selectInspectorNote(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ key: z.string().min(1).max(600), id: z.string().regex(/^\d+$/), scope: z.enum(['element', 'page', 'site']), page: z.string().max(400), label: z.string().max(400), noteType: z.enum(['b55', 'b56']).optional(), tabOrder: z.number().int().positive().optional(), source: z.object({ file: z.string().min(1).max(300), line: z.number().int().positive(), endLine: z.number().int().positive(), tag: z.string().min(1).max(60), digest: z.string().regex(/^[0-9a-f]{64}$/) }).optional(), alias: z.string().max(600).optional() }).parse(input));
  const data = validate(rawData);

    const { verifyResearcher } = await import('./inspector-ai.server');
    const token = wpToken(request);
    try { await verifyResearcher(token || ""); } catch (e) { return { error: e instanceof Error ? e.message : 'Forbidden' }; }
    const { selectNote } = await import('./inspector-notes.server');
    try { return { note: await selectNote(data, token) }; } catch (e) { return { error: e instanceof Error ? e.message : '保存失败' }; }
  
}

export async function submitNoteCorrection(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ id: noteId, title: z.string().trim().min(1).max(240), text: z.string().min(1).max(100_000), expected: z.object({ title: z.string(), text: z.string(), verified: z.boolean() }), confirmVerified: z.boolean() }).parse(input));
  const data = validate(rawData);

    const denied = await researcherOnly(request); if (denied) return { error: denied };
    const token = wpToken(request);
    try {
      const s = await import('./inspector-notes.server');
      const { assertUnchangedNote } = await import('@/features/inspector/corrections');
      const current = await s.readNoteById(data.id, token);
      if (current.aiLocked) throw new Error('这条笔记已开启严禁 AI 编辑，不允许提交 AI 修改，也不能通过确认绕过。');
      assertUnchangedNote(current, data.expected);
      if (current.verified && !data.confirmVerified) throw new Error('这条笔记已手动核对，请先明确确认修改。');
      await s.updatePlainNote(data.id, {
        title: data.title,
        text: data.text,
        verified: current.verified,
        relationVerified: current.relationVerified,
        relationDetails: current.relationDetails,
      }, token, "ai");
      return { note: await s.readNoteById(data.id, token) };
    } catch (e) { return { error: e instanceof Error ? e.message : '提交失败，未确认保存。' }; }
  
}

export async function readInspectorNoteById(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId }).parse(rawData);
  const denied = await researcherOnly(request); if (denied) return { error: denied };
  const { readNoteById } = await import('./inspector-notes.server');
  try { const n = await readNoteById(data.id, wpToken(request)); return { note: { id: n.id, title: n.title, text: n.text, marks: n.marks } }; } catch (e) { return { error: e instanceof Error ? e.message : '读取失败' }; }
}

export async function listRelatedNotes(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ id: noteId }).parse(input));
  const data = validate(rawData);

    const denied = await researcherOnly(request); if (denied) return { error: denied, notes: [] };
    const token = wpToken(request);
    const { readRelatedNotes } = await import('./inspector-notes.server');
    try { return { notes: await readRelatedNotes(data.id, token) }; } catch (e) { return { error: e instanceof Error ? e.message : '读取失败', notes: [] }; }
  
}

export async function linkRelatedNote(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ id: noteId, relationType: z.enum(["b56", "b57", "b58"]).optional(), otherId: noteId.optional(), create: z.object({ marks: marksSchema, title: z.string().min(1).max(240), text: z.string().max(100_000), version: versionSchema.optional(), todo: z.boolean().optional(), relationVerified: z.boolean().optional(), relationDetails: z.string().max(100_000).optional() }).optional() }).refine(v => !!v.otherId !== !!v.create).parse(input));
  const data = validate(rawData);

    const denied = await researcherOnly(request); if (denied) return { error: denied };
    const token = wpToken(request);
    const s = await import('./inspector-notes.server');
    try {
      const [currentTitle, otherId] = await Promise.all([
        s.noteTitle(data.id, token),
        data.otherId || s.createPlainNote({
          title: data.create!.title,
          ...(data.create?.marks === undefined ? {} : { marks: data.create.marks }),
          text: data.create!.text,
          todo: data.create!.todo ?? false,
          ...(data.create!.version === undefined ? {} : { version: data.create!.version }),
          relationVerified: data.create!.relationVerified ?? false,
          relationDetails: data.create!.relationDetails ?? "",
        }, token),
      ]);
      const otherTitle = data.otherId ? await s.noteTitle(otherId, token) : data.create!.title;
      const { parent, child } = s.relationDirection({ id: data.id, title: currentTitle }, { id: otherId, title: otherTitle });
      try {
        if (data.relationType) {
          const related = await s.readRelatedNotes(data.id, token);
          const existing = related.find((note) => note.id === otherId);
          const types = [...new Set([...(existing?.relationTypes || []), data.relationType])];
          await s.linkNotes(existing?.side === "parent" ? otherId : parent, existing?.side === "parent" ? data.id : child, token, { a55: types });
        } else await s.linkNotes(parent, child, token);
      }
      catch (e) { if (data.create) throw new Error(`新注释 #${otherId} 已保存，但关联失败：${e instanceof Error ? e.message : String(e)}`); throw e; }
      return { notes: await s.readRelatedNotes(data.id, token) };
    } catch (e) { return { error: e instanceof Error ? e.message : '关联失败' }; }
  
}

export async function unlinkRelatedNote(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ id: noteId, relationType: z.enum(["b56", "b57", "b58"]).optional(), parent: noteId, child: noteId }).refine(v => v.id === v.parent || v.id === v.child).parse(input));
  const data = validate(rawData);

    const denied = await researcherOnly(request); if (denied) return { error: denied };
    const token = wpToken(request);
    const s = await import('./inspector-notes.server');
    try {
      const related = data.relationType ? await s.readRelatedNotes(data.id, token) : [];
      const edge = related.find((note) => note.id === (data.id === data.parent ? data.child : data.parent));
      const remaining = (edge?.relationTypes || []).filter((type) => type !== data.relationType);
      if (data.relationType && remaining.length) await s.linkNotes(data.parent, data.child, token, { a55: remaining });
      else await s.unlinkNotes(data.parent, data.child, token);
      return { notes: await s.readRelatedNotes(data.id, token) };
    } catch (e) { return { error: e instanceof Error ? e.message : '取消关联失败' }; }
  
}

export async function updateRelatedNote(rawData: unknown, request: Request) {
  const validate = ((input: unknown) => z.object({ id: noteId, otherId: noteId, marks: marksSchema, title: z.string().min(1).max(240), text: z.string().max(100_000), version: versionSchema.optional(), todo: z.boolean().optional(), aiLocked: z.boolean().optional(), verified: z.boolean(), relationVerified: z.boolean(), relationDetails: z.string().max(100_000) }).parse(input));
  const data = validate(rawData);

    const denied = await researcherOnly(request); if (denied) return { error: denied };
    const token = wpToken(request);
    const s = await import('./inspector-notes.server');
    try { await s.updatePlainNote(data.otherId, { title: data.title, text: data.text, ...(data.marks === undefined ? {} : { marks: data.marks }), ...(data.version === undefined ? {} : { version: data.version }), ...(data.todo === undefined ? {} : { todo: data.todo }), ...(data.aiLocked === undefined ? {} : { aiLocked: data.aiLocked }), verified: data.verified, relationVerified: data.relationVerified, relationDetails: data.relationDetails }, token); return { notes: await s.readRelatedNotes(data.id, token) }; } catch (e) { return { error: e instanceof Error ? e.message : '保存失败' }; }
  
}

export async function duplicateInspectorNoteVersion(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId, version: versionSchema.refine(value => !!value, "请填写新版本号。") }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  const token = wpToken(request);
  try {
    const { duplicateNoteVersion } = await import("./inspector-notes.server");
    return { note: await duplicateNoteVersion(data.id, data.version, token) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "新版本创建失败" };
  }
}

export async function reorderInspectorRelatedNotes(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId, group: z.enum(['all', 'b56', 'b57', 'b58-data', 'b58-pages', 'b58-elements', 'b58-static']), ids: z.array(noteId) }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { reorderRelatedNotes } = await import('./inspector-notes.server');
    return { notes: await reorderRelatedNotes(data.id, data.group, data.ids, wpToken(request)) };
  } catch (error) { return { error: error instanceof Error ? error.message : '顺序保存失败' }; }
}

export async function setInspectorNoteAppScope(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId, appScope: z.enum(["b55", "b56", "b57"]) }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { setNoteAppScope } = await import("./inspector-notes.server");
    return { note: await setNoteAppScope(data.id, data.appScope, wpToken(request)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "App分类保存失败" };
  }
}

export async function listInspectorNoteVersions(_rawData: unknown, request: Request) {
  const denied = await researcherOnly(request);
  if (denied) return { error: denied, versions: [] };
  try {
    const { readNoteVersions } = await import("./inspector-notes.server");
    return { versions: noteVersionOptions((await readNoteVersions(wpToken(request))).map(version => ({ version }))) };
  } catch (error) { return { error: error instanceof Error ? error.message : "版本读取失败", versions: [] }; }
}

/** Category creation deliberately has no position binding or note relation. */
export async function createInspectorCatalogueNote(rawData: unknown, request: Request) {
  const data = z.object({ category: z.enum(['a56', 'a57', 'a61', 'a60']), appScope: z.enum(['b55', 'b56', 'b57']), title: z.string().min(1).max(240), text: z.string().max(100_000), version: versionSchema, marks: marksSchema }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { createPlainNote } = await import('./inspector-notes.server');
    return { id: await createPlainNote({ ...data, relationVerified: false, relationDetails: '' }, wpToken(request)) };
  } catch (error) { return { error: error instanceof Error ? error.message : '新建笔记失败' }; }
}

export async function setInspectorNoteUniqueness(rawData: unknown, request: Request) {
  const data = z.object({ id: noteId, uniqueness: z.enum(["b55", "b56"]) }).parse(rawData);
  const denied = await researcherOnly(request);
  if (denied) return { error: denied };
  try {
    const { setNoteUniqueness } = await import("./inspector-notes.server");
    return { note: await setNoteUniqueness(data.id, data.uniqueness, wpToken(request)) };
  } catch (error) { return { error: error instanceof Error ? error.message : "唯一性核对保存失败" }; }
}
