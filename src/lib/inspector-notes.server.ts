import type { CatalogueCategory } from '@/features/inspector/note-catalogue';
import { relatedNoteOrder, writeRelatedNoteOrder, type NoteOrderGroup } from '@/features/inspector/note-order';
import { type Mark, readNoteMarks, writeNoteMarks } from "@/features/inspector/note-marks";
import { createClient } from "@supabase/supabase-js";
import {
  bindCCTNotes,
  type CCTNote,
  type NoteBinding,
} from "@/features/inspector/cct-notes";
import {
  findPositionBindings,
  isOldFormOf,
  positionBindings,
  samePosition,
  updatePositionBindings,
} from "@/features/inspector/position-bindings";
import { WP } from "@/integrations/wp-schema";
import { displayNoteVersion, noteVersionOptions, searchTerms } from '@/features/inspector/note-filters';

/** Legacy Cloud archives are inactive backups; active position bindings live only in CCT324 a59. */
const BUCKET = "inspector-notes";
export interface InspectorNote {
  key: string;
  scope: "element" | "page" | "site";
  page: string;
  label: string;
  text: string;
  updatedAt: string;
  id?: string | undefined;
  title?: string | undefined;
  version?: string | undefined;
  noteType?: "b55" | "b56" | undefined;
  tabOrder?: number | undefined;
  locked?: boolean | undefined;
  verified?: boolean | undefined;
  aiLocked?: boolean | undefined;
  relationVerified?: boolean | undefined;
  relationDetails?: string | undefined;
  marks?: Mark[] | undefined;
  source?:
    | {
        file: string;
        line: number;
        endLine: number;
        tag: string;
        digest: string;
      }
    | undefined;
  alias?: string | undefined;
}

function client() {
  const url = process.env["SUPABASE_URL"] || "";
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"] || "";
  if (!url || !key)
    throw new Error("注释存储未配置 / Notes storage is not configured.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (
          key.startsWith("sb_") &&
          headers.get("Authorization") === `Bearer ${key}`
        )
          headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

export async function readNotes(keys: string[]): Promise<InspectorNote[]> {
  const c = client();
  const out = await Promise.all(
    keys.map(async (k) => {
      const { data, error } = await c.storage
        .from(BUCKET)
        .download(`notes/${await hash(k)}.json`);
      if (error || !data) return null;
      try {
        return JSON.parse(await data.text()) as InspectorNote;
      } catch {
        return null;
      }
    }),
  );
  return out.filter((n): n is InspectorNote => !!n && n.text.trim().length > 0);
}

const ALL = "notes/all.json";
/** Every note in one file, so the inspector loads them all with a single read. */
export async function readArchivedNotes(): Promise<InspectorNote[]> {
  const { data, error } = await client().storage.from(BUCKET).download(ALL);
  if (error || !data) throw new Error("注释读取失败，请重试。");
  const manual = JSON.parse(await data.text()) as InspectorNote[];
  // Source annotations are separately compressed; manual edits keep their original independent files.
  const bundle = await client()
    .storage.from(BUCKET)
    .download("notes/source.json.gz");
  if (!bundle.data) return manual.filter((n) => n.text.trim().length > 0);
  const stream = bundle.data
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const source = JSON.parse(
    await new Response(stream).text(),
  ) as InspectorNote[];
  return [
    ...new Map([...source, ...manual].map((n) => [n.key, n])).values(),
  ].filter((n) => n.text.trim().length > 0);
}

type CCTRow = {
  _ID: string | number;
  a55: string;
  a56: string;
  a57?: string;
  a58?: string;
  a59?: string;
  a60?: string;
  a61?: string;
  a62?: string;
  a63?: string;
  a64?: string | number | null;
  a65?: string | boolean | number | null;
  a66?: string | boolean | number | null;
  a67?: string | null;
  a68?: string | null;
  cct_modified?: string;
};
const NOTE_FIELDS = WP.cct["324"].f;
const NOTE_RELATION_VERIFIED = WP.cct["324"].opt["NOTE_RELATION_VERIFIED"];
function noteTodo(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}
function storedNoteTodo(value: boolean): string {
  return value ? "true" : "false";
}
const CCT_BASE =
  "https://app.challenged-dementia.com/afresh/wp-json/jet-cct/manual_notes";
async function wp(
  path = "",
  method = "GET",
  body?: unknown,
  token?: string,
): Promise<unknown> {
  const user = process.env["WP_ADMIN_USER"];
  const password = process.env["WP_ADMIN_APP_PASSWORD"];
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (user && password)
    headers["Authorization"] = `Basic ${btoa(`${user}:${password}`)}`;
  else if (token) headers["Authorization"] = `Bearer ${token}`;
  const response = await fetch(CCT_BASE + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok)
    throw new Error(`注释读取或保存失败（${response.status}），请重试。`);
  if (response.status === 204) return null;
  return response.json();
}
function mapRow(row: CCTRow): CCTNote {
  const rawTabOrder = row[NOTE_FIELDS["笔记标签顺序"]];
  const tabOrder = rawTabOrder === undefined || rawTabOrder === null || rawTabOrder === ""
    ? undefined
    : Number(rawTabOrder);
  return {
    key: `cct|${row._ID}`,
    id: String(row._ID),
    title: row.a55,
    text: row.a56,
    marks: readNoteMarks(row.a59),
    version: row[NOTE_FIELDS["版本"]] || "",
    noteType: row[NOTE_FIELDS["笔记类型"]] === WP.cct["324"].opt["NOTE_TYPE"]["PAGE_ASSOCIATION"]
      ? "b56"
      : row[NOTE_FIELDS["笔记类型"]] === WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"]
        ? "b55"
        : undefined,
    tabOrder: tabOrder !== undefined && Number.isFinite(tabOrder) ? tabOrder : undefined,
    category: row[NOTE_FIELDS["笔记类别"]] || undefined,
    appScope: row.a57 || undefined,
    uniqueness: row.a68 || "b56",
    todo: noteTodo(row[NOTE_FIELDS["待完成"]]),
    aiLocked: noteTodo(row[NOTE_FIELDS["严禁ai编辑"]]),
    verified: row.a58 === "b55",
    relationVerified:
      row[NOTE_FIELDS["已手动核对笔记关联"]] ===
      NOTE_RELATION_VERIFIED["YES"],
    relationDetails: row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "",
    updatedAt: row.cct_modified
      ? row.cct_modified.replace(" ", "T") + "+08:00"
      : "",
  };
}
/** Filter on the existing a59 field; never download the entire note catalogue for one element. */
async function bindingRows(key: string, token?: string): Promise<CCTRow[]> {
  const { routePattern } = await import("@/features/inspector/route-key");
  const { pageBindingNeedle } = await import("@/features/inspector/position-bindings");
  // Legacy record-specific keys retain their exact spelling. Query their full anchor then verify
  // the complete key, rather than rewriting or guessing a different element's binding.
  const pattern = routePattern(key);
  const parts = key.split("|");
  const needles = key.startsWith("page|")
    ? pageBindingNeedle(key)
    : [JSON.stringify(pattern || key.includes("/:id") ? parts.slice(2).join("|") : key).slice(1, -1)];
  const read = async (needle: string) => {
    const rows: CCTRow[] = [];
    for (let offset = 0; ; offset += 100) {
      const filters = [{ field: "a59", operator: "LIKE", value: needle }];
      const result = await wp(
        `?_limit=100&_offset=${offset}&_orderby=_ID&_order=asc&_filters=${encodeURIComponent(JSON.stringify(filters))}`,
        "GET",
        undefined,
        token,
      );
      if (!Array.isArray(result)) throw new Error("位置绑定读取异常。");
      rows.push(...(result as CCTRow[]));
      if (result.length < 100) break;
    }
    return rows;
  };
  const seen = new Set<string>();
  return (await Promise.all(needles.map(read))).flat().filter((row) => {
    const id = String(row._ID);
    if (seen.has(id)) return false;
    seen.add(id);
    return positionBindings(row.a59, id).some((b) => samePosition(b.key, key));
  });
}
async function storedBindingRow(
  key: string,
  token?: string,
): Promise<{ binding: NoteBinding; row: CCTRow } | undefined> {
  const rows = await bindingRows(key, token);
  const entries = rows.flatMap((row) =>
    positionBindings(row.a59, String(row._ID)).map((binding) => ({
      binding,
      row,
    })),
  );
  return (
    entries.find(({ binding }) => binding.key === key) ||
    entries.find(({ binding }) => samePosition(binding.key, key))
  );
}
async function storedBinding(
  key: string,
  token?: string,
): Promise<NoteBinding | undefined> {
  return (await storedBindingRow(key, token))?.binding;
}

async function notesBoundToPosition(
  key: string,
  token?: string,
): Promise<(CCTNote & NoteBinding)[]> {
  const rows = await bindingRows(key, token);
  return rows
    .flatMap((row) => {
      const binding = positionBindings(row.a59, String(row._ID)).find((entry) =>
        samePosition(entry.key, key),
      );
      return binding ? [{ ...mapRow(row), ...binding }] : [];
    })
    .sort(
      (a, b) =>
        (a.tabOrder ?? Number.MAX_SAFE_INTEGER) -
          (b.tabOrder ?? Number.MAX_SAFE_INTEGER) ||
        Number(a.id) - Number(b.id),
    );
}

async function writeNoteTypeAndOrder(
  id: string,
  noteType: "b55" | "b56",
  tabOrder: number,
  token?: string,
) {
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  const typeField = NOTE_FIELDS["笔记类型"];
  const orderField = NOTE_FIELDS["笔记标签顺序"];
  if (row[typeField] === noteType && Number(row[orderField]) === tabOrder) return;
  await wp(
    `/${id}`,
    "POST",
    { [typeField]: noteType, [orderField]: String(tabOrder) },
    token,
  );
  const saved = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (
    String(saved._ID) !== id ||
    saved[typeField] !== noteType ||
    String(saved[orderField]) !== String(tabOrder)
  )
    throw new Error(`笔记 #${id} 的类型或标签顺序保存后核对不一致。`);
}

/** Backfill a63/a64 for notes already bound to this position in a59. */
export async function readNotesForPosition(
  key: string,
  token?: string,
): Promise<(CCTNote & NoteBinding)[]> {
  const notes = await notesBoundToPosition(key, token);
  const nextOrder: Record<"b55" | "b56", number> = { b55: 1, b56: 1 };
  const backfills: Promise<void>[] = [];
  for (const note of notes) {
    const noteType = note.noteType || "b55";
    const tabOrder = note.tabOrder ?? nextOrder[noteType];
    nextOrder[noteType] = Math.max(nextOrder[noteType], tabOrder + 1);
    if (note.noteType !== noteType || note.tabOrder !== tabOrder)
      backfills.push(writeNoteTypeAndOrder(note.id, noteType, tabOrder, token));
  }
  if (!backfills.length) return notes;
  await Promise.all(backfills);
  return notesBoundToPosition(key, token);
}

export async function reorderPositionNotes(
  key: string,
  noteType: "b55" | "b56",
  ids: string[],
  token?: string,
): Promise<CCTNote[]> {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new Error("笔记顺序包含重复编号。");
    seen.add(id);
  }
  const linkedRows = await bindingRows(key, token);
  const rows = new Map(linkedRows.map((row) => [String(row._ID), row]));
  await Promise.all(ids.map(async (id, index) => {
    const row = rows.get(id);
    if (!row || row[NOTE_FIELDS["笔记类型"]] !== noteType)
      throw new Error(`笔记 #${id} 已不属于当前分类或位置，请重新读取。`);
    const bindings = positionBindings(row.a59, id);
    if (!bindings.some(binding => samePosition(binding.key, key)))
      throw new Error(`笔记 #${id} 已不属于当前位置。`);
    const updated = bindings.map(binding => samePosition(binding.key, key) ? { ...binding, tabOrder: index + 1 } : binding);
    if (JSON.stringify(updated) !== JSON.stringify(bindings)) await writeBindingsOnly(row, updated, token);
  }));
  return readNotesForPosition(key, token);
}
export async function readNoteVersions(token?: string): Promise<string[]> {
  const filters = [{ field: NOTE_FIELDS['版本'], operator: '!=', value: '' }];
  const rows = await wp(`?_limit=-1&_filters=${encodeURIComponent(JSON.stringify(filters))}`, 'GET', undefined, token) as CCTRow[];
  if (!Array.isArray(rows)) throw new Error('版本列表读取失败。');
  return [...new Set(rows.map(row => row[NOTE_FIELDS['版本']] || '').filter(Boolean))];
}
/** Separate title/ID and body queries intersect in WordPress before the result limit. */
export async function searchNotes(
  q: string,
  status: "all" | "verified" | "unverified",
  token?: string,
  body = '',
  version = '',
  appScope = '',
): Promise<
  { id: string; title: string; version: string; verified: boolean; uniqueness: string }[]
> {
  const words = searchTerms(q);
  const shared: { field: string; operator: string; value: string | string[] }[] = searchTerms(body).map(value => ({ field: 'a56', operator: 'LIKE', value }));
  if (status !== 'all') shared.push({ field: 'a58', operator: '=', value: status === 'verified' ? 'b55' : 'b56' });
  if (appScope) shared.push({ field: 'a57', operator: '=', value: appScope });
  if (version === 'unversioned') shared.push({ field: NOTE_FIELDS['版本'], operator: '=', value: '' });
  else if (version) {
    const versions = (await readNoteVersions(token)).filter(raw => displayNoteVersion(raw) === displayNoteVersion(version));
    if (!versions.length) return [];
    shared.push({ field: NOTE_FIELDS['版本'], operator: 'IN', value: versions });
  }
  const titleFilters = words.map(value => ({ field: 'a55', operator: 'LIKE', value }));
  const numeric = words.length === 1 ? words[0]?.replace(/^#/, '') : undefined;
  const branches = numeric && /^\d+$/.test(numeric) ? [titleFilters, [{ field: '_ID', operator: 'LIKE', value: numeric }]] : [titleFilters];
  const queryRows = await Promise.all(
    branches.map(async branch => {
      const filters = [...shared, ...branch];
      const qs = `?_limit=60&_orderby=_ID&_order=desc${filters.length ? `&_filters=${encodeURIComponent(JSON.stringify(filters))}` : ""}`;
      const rows = (await wp(qs, "GET", undefined, token)) as CCTRow[];
      return Array.isArray(rows) ? rows : [];
    }),
  );
  const rowsById = new Map<string, CCTRow>();
  for (const rows of queryRows)
    for (const row of rows) rowsById.set(String(row._ID), row);
  const rows = [...rowsById.values()];
  const normalizedWords = words;
  rows.sort((a, b) => {
    const titleA = String(a.a55 || "").toLocaleLowerCase();
    const titleB = String(b.a55 || "").toLocaleLowerCase();
    const matchesA = normalizedWords.filter((word) =>
      titleA.includes(word),
    ).length;
    const matchesB = normalizedWords.filter((word) =>
      titleB.includes(word),
    ).length;
    return matchesB - matchesA || Number(b._ID) - Number(a._ID);
  });
  return rows.slice(0, 60).map((r) => ({
    id: String(r._ID),
    title: r.a55 || "",
    uniqueness: r.a68 || "b56",
    version: r[NOTE_FIELDS["版本"]] || "",
    verified: r.a58 === "b55",
  }));
}
export async function readNoteForKey(
  key: string,
  token?: string,
): Promise<InspectorNote | null> {
  const stored = await storedBindingRow(key, token);
  if (!stored?.binding.id) return null;
  const { binding, row } = stored;
  if (String(row._ID) !== binding.id) throw new Error("绑定的注释不存在。");
  return { ...mapRow(row), ...binding, key };
}

/** Recover a source-verified legacy binding only when its fingerprint identifies one note. */
export async function readNoteForFingerprint(
  key: string,
  fingerprint: string,
  tag: string,
  page: string,
  currentLabel?: string,
  token?: string,
): Promise<InspectorNote | null> {
  const match = fingerprint.match(/^([^:]+):(\d+):(\d+):([0-9a-f]{64}):1$/);
  if (!match) return null;
  const [, file, , , digest] = match;
  const rows: CCTRow[] = [];
  for (let offset = 0; ; offset += 100) {
    const filters = [{ field: "a59", operator: "LIKE", value: file }];
    const result = await wp(
      `?_limit=100&_offset=${offset}&_orderby=_ID&_order=asc&_filters=${encodeURIComponent(JSON.stringify(filters))}`,
      "GET",
      undefined,
      token,
    );
    if (!Array.isArray(result)) throw new Error("旧注释读取异常。");
    rows.push(...(result as CCTRow[]));
    if (result.length < 100) break;
  }
  const { samePosition: samePage } =
    await import("@/features/inspector/position-bindings");
  const matches = rows.flatMap((row) =>
    positionBindings(row.a59, String(row._ID))
      .filter(
        (b) =>
          (!b.page ||
            samePage(`el|${b.page}|x`, `el|${page}|x`) ||
            (key.startsWith("el|*|") && b.key.startsWith("el|*|"))) &&
          b.source?.file === file &&
          b.source?.tag.toLowerCase() === tag.toLowerCase() &&
          b.source?.digest === digest,
      )
      .map((b) => ({ row, binding: b })),
  );
  if (new Set(matches.map((m) => m.binding.id)).size !== 1) return null;
  const found = matches[0];
  if (!found) return null;
  const note = { ...mapRow(found.row), ...found.binding, key };
  if (currentLabel) {
    const { matchingLegacyLabel } =
      await import("@/features/inspector/legacy-match");
    if (!matchingLegacyLabel(note.label, currentLabel)) return null;
  }
  return note;
}

/** Add the newly resolved stable position to a CCT note without changing its text or check state. */
export async function rebindRecoveredNote(
  note: InspectorNote,
  key: string,
  scope: "element" | "page" | "site",
  page: string,
  label: string,
  alias?: string,
  token?: string,
): Promise<InspectorNote> {
  if (!note.id) throw new Error("恢复的注释缺少 CCT 编号，未修改关联。");
  const binding: NoteBinding = {
    key,
    id: note.id,
    scope,
    page,
    label,
    ...(note.source ? { source: note.source } : {}),
    ...(alias || note.alias ? { alias: alias || note.alias } : {}),
    locked: true,
  };
  await storeBinding(binding, token, true);
  return { ...note, ...binding };
}
async function writeBindingsOnly(
  row: CCTRow,
  bindings: NoteBinding[],
  token?: string,
): Promise<void> {
  const a59 = updatePositionBindings(row.a59, bindings);
  await wp(`/${row._ID}`, "POST", { a59 }, token);
  const saved = (await wp(`/${row._ID}`, "GET", undefined, token)) as CCTRow;
  if (
    saved.a59 !== a59 ||
    saved.a55 !== row.a55 ||
    saved.a56 !== row.a56 ||
    (saved.a58 || "") !== (row.a58 || "")
  )
    throw new Error("位置绑定保存后核对不一致，未确认保存。");
}
async function storeBinding(binding: NoteBinding, token?: string, replaceOld = false) {
  const target = (await wp(`/${binding.id}`, "GET", undefined, token)) as CCTRow;
  if (String(target._ID) !== binding.id) throw new Error("所选注释不存在。");
  const retained = positionBindings(target.a59, binding.id).filter((b) => !replaceOld || !isOldFormOf(b, binding));
  const existing = retained.findIndex((b) => b.key === binding.key);
  if (existing < 0) retained.push(binding);
  else retained[existing] = binding;
  await writeBindingsOnly(target, retained, token);
}

export async function unlinkNoteFromPosition(
  key: string,
  id: string,
  token?: string,
): Promise<string[]> {
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(row._ID) !== id) throw new Error("所选注释不存在。");
  const bindings = positionBindings(row.a59, id);
  const removed = findPositionBindings(bindings, key);
  if (!removed.length) throw new Error("此注释未关联到当前位置。");
  const retained = bindings.filter((binding) => !samePosition(binding.key, key));
  await writeBindingsOnly(row, retained, token);
  return removed.map((binding) => binding.key);
}
/**
 * Reads every CCT324 row in a few large pages fetched side by side.
 * The old loop asked for 500 rows at a time, one after another (20+ round trips in a row),
 * which kept the small WordPress server busy for half a minute on every inspector load.
 */
const PAGE = 1000;
const PARALLEL = 3;
async function readPage(
  offset: number,
  token?: string,
  category?: CatalogueCategory,
): Promise<{ rows: CCTRow[]; total: number | null }> {
  const user = process.env["WP_ADMIN_USER"];
  const password = process.env["WP_ADMIN_APP_PASSWORD"];
  const headers: Record<string, string> = {};
  if (user && password)
    headers["Authorization"] = `Basic ${btoa(`${user}:${password}`)}`;
  else if (token) headers["Authorization"] = `Bearer ${token}`;
  const response = await fetch(
    `${CCT_BASE}?_limit=${PAGE}&_offset=${offset}&_orderby=_ID&_order=asc${category ? `&_filters=${encodeURIComponent(JSON.stringify([{ field: NOTE_FIELDS['笔记类别'], operator: '=', value: category }]))}` : ''}`,
    { headers },
  );
  if (!response.ok)
    throw new Error(`注释读取或保存失败（${response.status}），请重试。`);
  const result = await response.json();
  if (!Array.isArray(result)) throw new Error("注释列表返回异常。");
  const header = Number(response.headers.get("Jet-Query-Total"));
  return {
    rows: result as CCTRow[],
    total: Number.isFinite(header) && header > 0 ? header : null,
  };
}
async function readAllRows(token?: string, category?: CatalogueCategory): Promise<CCTRow[]> {
  const first = await readPage(0, token, category);
  if (first.rows.length < PAGE) return first.rows;
  const rows: CCTRow[] = [...first.rows];
  if (first.total) {
    const offsets: number[] = [];
    for (let o = PAGE; o < first.total; o += PAGE) offsets.push(o);
    for (let i = 0; i < offsets.length; i += PARALLEL) {
      const pages = await Promise.all(
        offsets.slice(i, i + PARALLEL).map((offset) => readPage(offset, token, category)),
      );
      for (const p of pages) rows.push(...p.rows);
    }
    // Rows added while reading land past the counted total; pick them up so nothing is missed.
    for (let o = Math.ceil(first.total / PAGE) * PAGE; ; o += PAGE) {
      const tail = await readPage(o, token, category);
      rows.push(...tail.rows);
      if (tail.rows.length < PAGE) break;
    }
  } else {
    for (let o = PAGE; ; o += PAGE) {
      const page = await readPage(o, token, category);
      rows.push(...page.rows);
      if (page.rows.length < PAGE) break;
    }
  }
  return [...new Map(rows.map((r) => [String(r._ID), r])).values()];
}

export async function readCategoryNotes(category: CatalogueCategory, token?: string): Promise<CCTNote[]> {
  return (await readAllRows(token, category)).map(mapRow);
}

export async function readAllNotes(token?: string): Promise<InspectorNote[]> {
  const rows = await readAllRows(token);
  const bindings = rows.flatMap((row) =>
    positionBindings(row.a59, String(row._ID)),
  );
  return bindCCTNotes(rows.map(mapRow), bindings).map((note) => ({
    scope: "element",
    page: "",
    label: note.title,
    ...note,
  }));
}
export async function selectNote(
  binding: NoteBinding & { noteType?: "b55" | "b56" | undefined; tabOrder?: number | undefined },
  token?: string,
): Promise<InspectorNote> {
  let row = (await wp(`/${binding.id}`, "GET", undefined, token)) as CCTRow;
  if (String(row._ID) !== binding.id) throw new Error("所选注释不存在。");
  // Uniqueness: one description note per position, and one element note per element.
  if ((binding.noteType || "b55") === "b55" && binding.scope !== "site") {
    const taken = (await notesBoundToPosition(binding.key, token)).find((note) => note.id !== binding.id && (note.noteType || "b55") === "b55");
    if (taken) throw new Error(`该位置已有说明注释 #${taken.id}，请先解除。`);
  }
  if (binding.scope === "element" && (row.a67 === "a57" || row.a67 === "a61")) {
    const other = positionBindings(row.a59, binding.id).find((b) => b.scope === "element" && !samePosition(b.key, binding.key) && !isOldFormOf(b, binding));
    if (other) throw new Error(`元素笔记 #${binding.id} 已关联到另一个元素「${other.label}」，请先在那里解除。`);
  }
  if (binding.noteType && binding.tabOrder !== undefined) {
    await updatePlainNote(binding.id, {
      title: row.a55 || "",
      text: row.a56 || "",
      marks: readNoteMarks(row.a59),
      verified: row.a58 === "b55",
      relationVerified: row[NOTE_FIELDS["已手动核对笔记关联"]] === NOTE_RELATION_VERIFIED["YES"],
      relationDetails: row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "",
      version: row[NOTE_FIELDS["版本"]] || "",
      noteType: binding.noteType,
      tabOrder: binding.tabOrder,
    }, token);
    row = (await wp(`/${binding.id}`, "GET", undefined, token)) as CCTRow;
  }
  const { noteType, tabOrder, ...positionBinding } = binding;
  await storeBinding({ ...positionBinding, locked: true }, token, true);
  return {
    ...mapRow(row),
    ...positionBinding,
    ...(noteType === undefined ? {} : { noteType }),
    ...(tabOrder === undefined ? {} : { tabOrder }),
    locked: true,
  };
}
export async function writeNote(
  note: Omit<InspectorNote, "updatedAt"> & { create?: boolean | undefined },
  token?: string,
): Promise<InspectorNote> {
  const current = note.create ? undefined : await storedBinding(note.key, token);
  let id = note.create ? undefined : note.id || current?.id;
  const isNew = !id;
  if (!id) {
    const result = (await wp("", "POST", {
      a55: note.title || note.label,
      a56: note.text,
      a57: "b55",
      ...(note.marks === undefined ? {} : { a59: writeNoteMarks(undefined, note.marks) }),
      [NOTE_FIELDS["版本"]]: note.version || "",
      [NOTE_FIELDS["笔记类型"]]: note.noteType || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"],
      [NOTE_FIELDS["笔记标签顺序"]]: String(note.tabOrder ?? 1),
      a58: note.verified ? "b55" : "b56",
      [NOTE_FIELDS["严禁ai编辑"]]: storedNoteTodo(note.aiLocked ?? false),
      [NOTE_FIELDS["已手动核对笔记关联"]]: note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"],
      [NOTE_FIELDS["已手动核对笔记关联详情"]]: note.relationDetails || "",
      cct_status: "publish",
    }, token)) as number | string | { item_id?: number; _ID?: number };
    id = String(
      typeof result === "number" || typeof result === "string"
        ? result
        : result.item_id || result._ID || "",
    );
    if (!/^\d+$/.test(id))
      throw new Error("没有返回新注释编号，请重新读取列表，勿重复新建。");
  } else {
    const markRow = note.marks === undefined ? undefined : (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
    await wp(`/${id}`, "POST", {
      ...(note.marks === undefined ? {} : { a59: writeNoteMarks(markRow?.a59, note.marks) }),
      a55: note.title || note.label,
      a56: note.text,
      [NOTE_FIELDS["版本"]]: note.version || "",
      [NOTE_FIELDS["笔记类型"]]: note.noteType || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"],
      [NOTE_FIELDS["笔记标签顺序"]]: String(note.tabOrder ?? 1),
      a58: note.verified ? "b55" : "b56",
      ...(note.aiLocked === undefined ? {} : { [NOTE_FIELDS["严禁ai编辑"]]: storedNoteTodo(note.aiLocked) }),
      [NOTE_FIELDS["已手动核对笔记关联"]]: note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"],
      [NOTE_FIELDS["已手动核对笔记关联详情"]]: note.relationDetails || "",
    }, token);
  }
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (
    row.a56 !== note.text ||
    row.a55 !== (note.title || note.label) ||
    (note.marks !== undefined && JSON.stringify(readNoteMarks(row.a59)) !== JSON.stringify(note.marks)) ||
    (note.aiLocked !== undefined && noteTodo(row[NOTE_FIELDS["严禁ai编辑"]]) !== note.aiLocked) ||
    (isNew && row.a57 !== "b55") ||
    (row[NOTE_FIELDS["版本"]] || "") !== (note.version || "") ||
    (row[NOTE_FIELDS["笔记类型"]] || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"]) !==
      (note.noteType || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"]) ||
    (row[NOTE_FIELDS["笔记标签顺序"]] || "1") !== String(note.tabOrder ?? 1) ||
    (row.a58 === "b55") !== !!note.verified ||
    row[NOTE_FIELDS["已手动核对笔记关联"]] !==
      (note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"]) ||
    (row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "") !==
      (note.relationDetails || "")
  )
    throw new Error("保存后的内容核对不一致。");
  const binding: NoteBinding = {
    key: note.key,
    id,
    scope: note.scope,
    page: note.page,
    label: note.label,
    ...(note.source ? { source: note.source } : {}),
    ...(note.alias ? { alias: note.alias } : {}),
    locked: true,
  };
  await storeBinding(binding, token);
  return { ...mapRow(row), ...binding };
}

/** Update a note already associated with a position, without changing its a59 bindings. */
export async function updateBoundNote(
  key: string,
  id: string,
  note: { title: string; text: string; version: string; noteType: "b55" | "b56"; tabOrder: number; verified: boolean; aiLocked?: boolean | undefined; relationVerified: boolean; relationDetails: string; marks?: Mark[] | undefined },
  token?: string,
): Promise<CCTNote> {
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(row._ID) !== id || !positionBindings(row.a59, id).some((binding) => samePosition(binding.key, key)))
    throw new Error("此笔记未关联到当前元素、页面或全站。");
  await updatePlainNote(id, note, token);
  const fresh = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  const binding = positionBindings(fresh.a59, id).find((entry) => samePosition(entry.key, key));
  if (!binding) throw new Error("笔记关联回读不一致。");
  return { ...mapRow(fresh), ...binding };
}

/** Fresh CCT324 note for one exact position, including a site scope, stored in a59; null when unbound. */
export async function readCCTNoteForKey(key: string, token?: string): Promise<{
  id: string;
  title: string;
  text: string;
  todo: boolean;
  aiLocked: boolean;
  verified: boolean;
  relationVerified: boolean;
  relationDetails: string;
  version: string;
  marks?: Mark[] | undefined;
} | null> {
  const stored = await storedBindingRow(key, token);
  if (!stored?.binding.id) return null;
  const { binding, row } = stored;
  if (String(row._ID) !== binding.id) return null;
  return {
    id: binding.id,
    title: row.a55 || "",
    text: row.a56 || "",
    marks: readNoteMarks(row.a59),
    todo: noteTodo(row[NOTE_FIELDS["待完成"]]),
    aiLocked: noteTodo(row[NOTE_FIELDS["严禁ai编辑"]]),
    verified: row.a58 === "b55",
    relationVerified:
      row[NOTE_FIELDS["已手动核对笔记关联"]] ===
      NOTE_RELATION_VERIFIED["YES"],
    relationDetails: row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "",
    version: row[NOTE_FIELDS["版本"]] || "",
  };
}

/** REL325 "One manual note can have many related manual notes" (CCT324 → CCT324, Many to many). */
const NOTE_REL = 325;
const REL_BASE =
  "https://app.challenged-dementia.com/afresh/wp-json/jet-rel/" + NOTE_REL;
async function rel(
  path = "",
  method = "GET",
  body?: unknown,
  token?: string,
): Promise<unknown> {
  const user = process.env["WP_ADMIN_USER"];
  const password = process.env["WP_ADMIN_APP_PASSWORD"];
  if (!user && !password && !token) throw new Error("注释关联未配置。");
  const authorization =
    user && password
      ? `Basic ${btoa(`${user}:${password}`)}`
      : `Bearer ${token}`;
  const response = await fetch(REL_BASE + path, {
    method,
    headers: {
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok)
    throw new Error(`注释关联读取或保存失败（${response.status}），请重试。`);
  return response.json();
}
export interface RelatedNote {
  order?: Record<string, number>;
  id: string;
  category?: string | undefined;
  appScope?: string | undefined;
  uniqueness?: string | undefined;
  title: string;
  version: string;
  text: string;
  side: "parent" | "child";
  todo: boolean;
  aiLocked: boolean;
  verified: boolean;
  relationVerified: boolean;
  relationDetails: string;
  marks?: Mark[] | undefined;
  relationTypes?: string[] | undefined;
}
async function relIds(
  side: "parents" | "children",
  id: string,
  token?: string,
): Promise<string[]> {
  const rows = await rel(`/${side}/${id}`, "GET", undefined, token);
  if (!Array.isArray(rows)) throw new Error("注释关联返回异常。");
  return rows
    .map((r: { parent_object_id?: unknown; child_object_id?: unknown }) =>
      String(side === "parents" ? r.parent_object_id : r.child_object_id),
    )
    .filter((v) => /^\d+$/.test(v));
}
async function readCCTRowsByIds(
  ids: string[],
  token?: string,
): Promise<Map<string, CCTRow>> {
  const clean = [...new Set(ids.filter((id) => /^\d+$/.test(id)))];
  const rowsById = new Map<string, CCTRow>();
  const batches: string[][] = [];
  for (let offset = 0; offset < clean.length; offset += 100)
    batches.push(clean.slice(offset, offset + 100));
  await Promise.all(
    batches.map(async (batch) => {
      const path =
        `?_limit=${batch.length}&_filters=${encodeURIComponent(
              JSON.stringify([
                { field: "_ID", operator: "IN", value: batch, type: "integer" },
              ]),
            )}`;
      const result = await wp(path, "GET", undefined, token);
      const rows = Array.isArray(result) ? (result as CCTRow[]) : [];
      const allowed = new Set(batch);
      for (const row of rows) {
        const rowId = String(row?._ID ?? "");
        if (!allowed.has(rowId))
          throw new Error("关联注释批量读取返回了无关记录。");
        rowsById.set(rowId, row);
      }
    }),
  );
  return rowsById;
}
/** Parent (REL325 父) and children (REL325 子) of one CCT324 note, read fresh with their a55/a56. */
export async function readRelatedNotes(
  id: string,
  token?: string,
): Promise<RelatedNote[]> {
  const [parentRows, childRows] = await Promise.all([
    rel(`/parents/${id}`, "GET", undefined, token),
    rel(`/children/${id}`, "GET", undefined, token),
  ]);
  if (!Array.isArray(parentRows) || !Array.isArray(childRows)) throw new Error("注释关联返回异常。");
  const { noteRelationTypes } = await import("@/features/inspector/note-relation-types");
  const parents = parentRows.map((row) => String(row.parent_object_id)).filter((value) => /^\d+$/.test(value));
  const children = childRows.map((row) => String(row.child_object_id)).filter((value) => /^\d+$/.test(value));
  const entries: [string, "parent" | "child"][] = [
    ...parents.map((p) => [p, "parent"] as [string, "parent"]),
    ...children.map((c) => [c, "child"] as [string, "child"]),
  ];
  const rows = await readCCTRowsByIds(
    entries.map(([nid]) => nid),
    token,
  );
  return entries.filter(([nid]) => rows.has(nid)).map(([nid, side]) => {
    const row = rows.get(nid);
    if (!row) throw new Error(`注释 #${nid} 不存在。`);
    return {
      order: relatedNoteOrder(row.a59),
      id: nid,
      category: row[NOTE_FIELDS["笔记类别"]] || undefined,
      appScope: row.a57 || undefined,
    uniqueness: row.a68 || "b56",
      title: row.a55 || "",
      text: row.a56 || "",
      marks: readNoteMarks(row.a59),
      side,
      relationTypes: noteRelationTypes((side === "parent" ? parentRows : childRows).find((edge) => String(side === "parent" ? edge.parent_object_id : edge.child_object_id) === nid)?.meta?.a55),
      todo: noteTodo(row[NOTE_FIELDS["待完成"]]),
      aiLocked: noteTodo(row[NOTE_FIELDS["严禁ai编辑"]]),
      verified: row.a58 === "b55",
      relationVerified:
        row[NOTE_FIELDS["已手动核对笔记关联"]] ===
        NOTE_RELATION_VERIFIED["YES"],
      relationDetails: row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "",
      version: row[NOTE_FIELDS["版本"]] || "",
    };
  });
}
/** Display configuration only: REL325 and note content are never changed. */
export async function reorderRelatedNotes(id: string, group: NoteOrderGroup, ids: string[], token?: string): Promise<RelatedNote[]> {
  const related = await readRelatedNotes(id, token);
  const allowed = related.filter(note => group === 'all' || (group === 'b58-data' ? note.relationTypes?.includes('b58') && note.category === 'a56' : group === 'b58-pages' ? note.relationTypes?.includes('b58') && note.category === 'a60' : group === 'b58-static' ? note.relationTypes?.includes('b58') && note.category === 'a61' : group === 'b58-elements' ? note.relationTypes?.includes('b58') && note.category !== 'a56' && note.category !== 'a60' && note.category !== 'a61' : note.relationTypes?.includes(group)));
  if (new Set(ids).size !== ids.length || ids.some(nid => !allowed.some(note => note.id === nid))) throw new Error('顺序包含不属于当前栏目的笔记。');
  await Promise.all(ids.map(async (nid, index) => {
    const row = (await wp(`/${nid}`, 'GET', undefined, token)) as CCTRow;
    const a59 = writeRelatedNoteOrder(row.a59, id, group, index + 1);
    if (a59 === row.a59) return;
    await wp(`/${nid}`, 'POST', { a59 }, token);
    const saved = (await wp(`/${nid}`, 'GET', undefined, token)) as CCTRow;
    if (saved.a59 !== a59) throw new Error(`笔记 #${nid} 顺序保存后核对不一致。`);
  }));
  return readRelatedNotes(id, token);
}
/** Edit a related CCT324 note's a55/a56/a58 in place; never touches element/page bindings. */
export async function updatePlainNote(
  id: string,
  note: {
    marks?: Mark[] | undefined;
    title: string;
    text: string;
    verified: boolean;
    relationVerified: boolean;
    relationDetails: string;
    version?: string | undefined;
    noteType?: "b55" | "b56" | undefined;
    tabOrder?: number | undefined;
    todo?: boolean | undefined;
    aiLocked?: boolean | undefined;
  },
  token?: string,
  origin: "human" | "ai" = "human",
): Promise<void> {
  if (origin === "ai") {
    const current = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
    if (noteTodo(current[NOTE_FIELDS["严禁ai编辑"]]))
      throw new Error("这条笔记已开启严禁 AI 编辑，不能修改任何文字，也不能由 AI 解锁。");
  }
  const markRow = note.marks === undefined ? undefined : (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  await wp(
    `/${id}`,
    "POST",
    {
      ...(note.marks === undefined ? {} : { a59: writeNoteMarks(markRow?.a59, note.marks) }),
      a55: note.title,
      a56: note.text,
      a58: note.verified ? "b55" : "b56",
      [NOTE_FIELDS["已手动核对笔记关联"]]: note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"],
      [NOTE_FIELDS["已手动核对笔记关联详情"]]: note.relationDetails,
      ...(note.version === undefined ? {} : { [NOTE_FIELDS["版本"]]: note.version }),
      ...(note.noteType === undefined ? {} : { [NOTE_FIELDS["笔记类型"]]: note.noteType }),
      ...(note.tabOrder === undefined ? {} : { [NOTE_FIELDS["笔记标签顺序"]]: String(note.tabOrder) }),
      ...(note.todo === undefined ? {} : { [NOTE_FIELDS["待完成"]]: storedNoteTodo(note.todo) }),
      ...(note.aiLocked === undefined ? {} : { [NOTE_FIELDS["严禁ai编辑"]]: storedNoteTodo(note.aiLocked) }),
    },
    token,
  );
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (
    String(row._ID) !== id ||
    row.a55 !== note.title ||
    (note.marks !== undefined && JSON.stringify(readNoteMarks(row.a59)) !== JSON.stringify(note.marks)) ||
    row.a56 !== note.text ||
    (row.a58 === "b55") !== note.verified ||
    row[NOTE_FIELDS["已手动核对笔记关联"]] !==
      (note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"]) ||
    (row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "") !==
      note.relationDetails ||
    (note.version !== undefined && (row[NOTE_FIELDS["版本"]] || "") !== note.version) ||
    (note.noteType !== undefined && row[NOTE_FIELDS["笔记类型"]] !== note.noteType) ||
    (note.tabOrder !== undefined && String(row[NOTE_FIELDS["笔记标签顺序"]] || "") !== String(note.tabOrder)) ||
    (note.todo !== undefined && noteTodo(row[NOTE_FIELDS["待完成"]]) !== note.todo) ||
    (note.aiLocked !== undefined && noteTodo(row[NOTE_FIELDS["严禁ai编辑"]]) !== note.aiLocked)
  )
    throw new Error("保存后的内容核对不一致。");
}
/** Many to many: adding a link never removes the note's other links. */
export async function linkNotes(
  parent: string,
  child: string,
  token?: string,
  meta?: Record<string, unknown> | undefined,
): Promise<void> {
  if (parent === child) throw new Error("不能把注释关联到它自己。");
  const [p, c] = await Promise.all([
    wp(`/${parent}`, "GET", undefined, token) as Promise<CCTRow>,
    wp(`/${child}`, "GET", undefined, token) as Promise<CCTRow>,
  ]);
  if (String(p._ID) !== parent || String(c._ID) !== child)
    throw new Error("所选注释不存在。");
  const [before, parentParents] = await Promise.all([
    relIds("parents", child, token),
    relIds("parents", parent, token),
  ]);
  const alreadyLinked = before.includes(parent) || parentParents.includes(child);
  if (!alreadyLinked || meta) {
    await rel(
      "",
      "POST",
      {
        parent_id: Number(parent),
        child_id: Number(child),
        context: "child",
        store_items_type: "update",
        ...(meta ? { meta } : {}),
      },
      token,
    );
  }
  const after = await relIds("parents", child, token);
  if (!after.includes(parent) || before.some((id) => !after.includes(id)))
    throw new Error("关联保存后核对不一致。");
  if (meta) {
    const { noteRelationTypes } = await import("@/features/inspector/note-relation-types");
    const relationData = await rel(
      `/parents/${child}`,
      "GET",
      undefined,
      token,
    );
    if (!Array.isArray(relationData)) throw new Error("关联字段回读异常。");
    const relation = relationData.find(
      (row: { parent_object_id?: unknown }) =>
        String(row["parent_object_id"]) === parent,
    ) as { meta?: Record<string, unknown> } | undefined;
    if (
      !relation ||
      Object.entries(meta).some(
        ([field, value]) =>
          field === "a55"
            ? JSON.stringify(noteRelationTypes(relation.meta?.[field]).sort()) !== JSON.stringify(noteRelationTypes(value).sort())
            : JSON.stringify(relation.meta?.[field]) !== JSON.stringify(value),
      )
    )
      throw new Error("关联类型保存后核对不一致。");
  }
}
export async function unlinkNotes(
  parent: string,
  child: string,
  token?: string,
): Promise<void> {
  await rel(
    "",
    "POST",
    {
      parent_id: Number(parent),
      child_id: Number(child),
      context: "child",
      store_items_type: "disconnect",
    },
    token,
  );
  if ((await relIds("parents", child, token)).includes(parent))
    throw new Error("取消关联后核对不一致。");
}

/** Permanently remove one CCT324 note and its direct REL325 edges after clearing them. */
export async function deleteInspectorNote(
  id: string,
  token?: string,
): Promise<{ id: string; title: string }> {
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(row._ID) !== id) throw new Error("所选注释不存在。");
  const [parents, children] = await Promise.all([
    relIds("parents", id, token),
    relIds("children", id, token),
  ]);
  const edges = [
    ...parents.map((parent) => ({ parent, child: id })),
    ...children.map((child) => ({ parent: id, child })),
  ];
  await Promise.all(
    edges.map((edge) => unlinkNotes(edge.parent, edge.child, token)),
  );
  await wp(`/${id}`, "DELETE", undefined, token);

  try {
    const remaining = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
    if (String(remaining?._ID ?? "") === id)
      throw new Error("删除后仍能读取此注释，未确认删除。");
  } catch (error) {
    if (!(error instanceof Error) || !/[（(]404[）)]/.test(error.message))
      throw error;
  }

  return { id, title: row.a55 || "" };
}

/** REL325 is shown without parent/child, so the current note is stored as parent (titles no longer mark note kinds). */
export function relationDirection(
  current: { id: string; title: string },
  other: { id: string; title: string },
): { parent: string; child: string } {
  return { parent: current.id, child: other.id };
}
export async function readNoteById(
  id: string,
  token?: string,
): Promise<{
  id: string;
  title: string;
  text: string;
  version: string;
  verified: boolean;
  aiLocked: boolean;
  relationVerified: boolean;
  relationDetails: string;
  marks?: Mark[] | undefined;
}> {
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(row._ID) !== id) throw new Error("所选注释不存在。");
  return {
    id,
    title: row.a55 || "",
    text: row.a56 || "",
    marks: readNoteMarks(row.a59),
    version: row[NOTE_FIELDS["版本"]] || "",
    verified: row.a58 === "b55",
    aiLocked: noteTodo(row[NOTE_FIELDS["严禁ai编辑"]]),
    relationVerified:
      row[NOTE_FIELDS["已手动核对笔记关联"]] ===
      NOTE_RELATION_VERIFIED["YES"],
    relationDetails: row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "",
  };
}
export async function noteTitle(id: string, token?: string): Promise<string> {
  return (await readNoteById(id, token)).title;
}
export async function createPlainNote(
  note: { marks?: Mark[] | undefined; title: string; text: string; relationVerified: boolean; relationDetails: string; version?: string | undefined; todo?: boolean | undefined; category?: string | undefined; appScope?: string | undefined },
  token?: string,
): Promise<string> {
  const result = (await wp(
    "",
    "POST",
    {
      a55: note.title,
      ...(note.category === undefined ? {} : { [NOTE_FIELDS['笔记类别']]: note.category }),
      ...(note.appScope === undefined ? {} : { a57: note.appScope }),
      ...(note.marks === undefined ? {} : { a59: writeNoteMarks(undefined, note.marks) }),
      a56: note.text,
      [NOTE_FIELDS["版本"]]: note.version || "",
      [NOTE_FIELDS["已手动核对笔记关联"]]: note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"],
      [NOTE_FIELDS["已手动核对笔记关联详情"]]: note.relationDetails,
      [NOTE_FIELDS["待完成"]]: storedNoteTodo(note.todo ?? false),
      [NOTE_FIELDS["严禁ai编辑"]]: storedNoteTodo(false),
      cct_status: "publish",
    },
    token,
  )) as number | string | { item_id?: number; _ID?: number };
  const id = String(
    typeof result === "number" || typeof result === "string"
      ? result
      : result.item_id || result._ID || "",
  );
  if (!/^\d+$/.test(id))
    throw new Error("没有返回新注释编号，请重新读取列表，勿重复新建。");
  const row = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (
    row.a55 !== note.title ||
    (note.category !== undefined && row[NOTE_FIELDS['笔记类别']] !== note.category) ||
    (note.appScope !== undefined && row.a57 !== note.appScope) ||
    (note.marks !== undefined && JSON.stringify(readNoteMarks(row.a59)) !== JSON.stringify(note.marks)) ||
    row.a56 !== note.text ||
    (row[NOTE_FIELDS["版本"]] || "") !== (note.version || "") ||
    row[NOTE_FIELDS["已手动核对笔记关联"]] !==
      (note.relationVerified
        ? NOTE_RELATION_VERIFIED["YES"]
        : NOTE_RELATION_VERIFIED["NO"]) ||
    (row[NOTE_FIELDS["已手动核对笔记关联详情"]] || "") !==
      note.relationDetails ||
    noteTodo(row[NOTE_FIELDS["待完成"]]) !== (note.todo ?? false)
  )
    throw new Error("保存后的内容核对不一致。");
  return id;
}

/** Clone a note's content and every direct REL325 edge into a new version.
 * Position bindings (a59) are deliberately left on the original until the user chooses to switch.
 */
export async function duplicateNoteVersion(
  sourceId: string,
  version: string,
  token?: string,
): Promise<CCTNote> {
  const source = (await wp(`/${sourceId}`, "GET", undefined, token)) as CCTRow;
  if (String(source._ID) !== sourceId) throw new Error("原笔记不存在，未创建新版本。");
  const [parentRelations, childRelations] = await Promise.all([
    rel(`/parents/${sourceId}`, "GET", undefined, token),
    rel(`/children/${sourceId}`, "GET", undefined, token),
  ]);
  if (!Array.isArray(parentRelations) || !Array.isArray(childRelations)) throw new Error("关联读取失败。");
  const parents = parentRelations.map((edge) => String(edge.parent_object_id));
  const children = childRelations.map((edge) => String(edge.child_object_id));
  const { noteRelationTypes } = await import("@/features/inspector/note-relation-types");
  const result = (await wp(
    "",
    "POST",
    {
      a55: source.a55 || "",
      a56: source.a56 || "",
      ...(readNoteMarks(source.a59) === undefined ? {} : { a59: writeNoteMarks(undefined, readNoteMarks(source.a59) ?? []) }),
      ...(source.a57 ? { a57: source.a57 } : {}),
      a58: source.a58 || "b56",
      [NOTE_FIELDS["版本"]]: version,
      [NOTE_FIELDS["已手动核对笔记关联"]]:
        source[NOTE_FIELDS["已手动核对笔记关联"]] || NOTE_RELATION_VERIFIED["NO"],
      [NOTE_FIELDS["已手动核对笔记关联详情"]]:
        source[NOTE_FIELDS["已手动核对笔记关联详情"]] || "",
      [NOTE_FIELDS["笔记类型"]]: source[NOTE_FIELDS["笔记类型"]] || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"],
      [NOTE_FIELDS["笔记标签顺序"]]: source[NOTE_FIELDS["笔记标签顺序"]] || "1",
      [NOTE_FIELDS["待完成"]]: storedNoteTodo(noteTodo(source[NOTE_FIELDS["待完成"]])),
      [NOTE_FIELDS["严禁ai编辑"]]: storedNoteTodo(noteTodo(source[NOTE_FIELDS["严禁ai编辑"]])),
      cct_status: "publish",
    },
    token,
  )) as number | string | { item_id?: number; _ID?: number };
  const newId = String(
    typeof result === "number" || typeof result === "string"
      ? result
      : result.item_id || result._ID || "",
  );
  if (!/^\d+$/.test(newId))
    throw new Error("新版本已提交，但没有返回编号；请搜索确认后再重试。 ");

  const fresh = (await wp(`/${newId}`, "GET", undefined, token)) as CCTRow;
  if (
    String(fresh._ID) !== newId ||
    fresh.a55 !== (source.a55 || "") ||
    fresh.a56 !== (source.a56 || "") ||
    JSON.stringify(readNoteMarks(fresh.a59)) !== JSON.stringify(readNoteMarks(source.a59)) ||
    (fresh.a57 || "") !== (source.a57 || "") ||
    (fresh.a58 || "b56") !== (source.a58 || "b56") ||
    (fresh[NOTE_FIELDS["版本"]] || "") !== version ||
    (fresh[NOTE_FIELDS["已手动核对笔记关联"]] || NOTE_RELATION_VERIFIED["NO"]) !==
      (source[NOTE_FIELDS["已手动核对笔记关联"]] || NOTE_RELATION_VERIFIED["NO"]) ||
    (fresh[NOTE_FIELDS["已手动核对笔记关联详情"]] || "") !==
      (source[NOTE_FIELDS["已手动核对笔记关联详情"]] || "") ||
    (fresh[NOTE_FIELDS["笔记类型"]] || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"]) !==
      (source[NOTE_FIELDS["笔记类型"]] || WP.cct["324"].opt["NOTE_TYPE"]["PAGE_DESCRIPTION"]) ||
    (fresh[NOTE_FIELDS["笔记标签顺序"]] || "1") !== (source[NOTE_FIELDS["笔记标签顺序"]] || "1") ||
    noteTodo(fresh[NOTE_FIELDS["待完成"]]) !== noteTodo(source[NOTE_FIELDS["待完成"]]) ||
    noteTodo(fresh[NOTE_FIELDS["严禁ai编辑"]]) !== noteTodo(source[NOTE_FIELDS["严禁ai编辑"]])
  )
    throw new Error(`新版本 #${newId} 的内容回读不一致，关联尚未复制。`);

  // Keep every existing association on both notes, then add an explicit
  // source → new-version edge so all versions remain discoverable in REL325.
  const edges = [
    { parent: sourceId, child: newId },
    ...parents.map((parent) => ({ parent, child: newId })),
    ...children.map((child) => ({ parent: newId, child })),
  ];
  const linked: typeof edges = [];
  try {
    for (const edge of edges) {
      linked.push(edge);
      await linkNotes(
        edge.parent,
        edge.child,
        token,
        edge.parent === sourceId && edge.child === newId
          ? { a55: ["b55"] }
          : (() => {
              const originalId = edge.parent === newId ? edge.child : edge.parent;
              const originalEdge = (edge.parent === newId ? childRelations : parentRelations).find((row) => String(edge.parent === newId ? row.child_object_id : row.parent_object_id) === originalId);
              const types = noteRelationTypes(originalEdge?.meta?.a55);
              return types?.length ? { a55: types } : undefined;
            })(),
      );
    }
    const [copiedParents, copiedChildren] = await Promise.all([
      relIds("parents", newId, token),
      relIds("children", newId, token),
    ]);
    if (
      parents.some((id) => !copiedParents.includes(id)) ||
      children.some((id) => !copiedChildren.includes(id)) ||
      !copiedParents.includes(sourceId) ||
      copiedParents.length !== parents.length + 1 ||
      copiedChildren.length !== children.length
    )
      throw new Error("关联回读与原笔记不一致。");
    const [sourceParentsAfter, sourceChildrenAfter] = await Promise.all([
      relIds("parents", sourceId, token),
      relIds("children", sourceId, token),
    ]);
    if (
      sourceParentsAfter.length !== parents.length ||
      parents.some((id) => !sourceParentsAfter.includes(id)) ||
      sourceChildrenAfter.length !== children.length + 1 ||
      children.some((id) => !sourceChildrenAfter.includes(id)) ||
      !sourceChildrenAfter.includes(newId)
    )
      throw new Error("原笔记的关联未完整保留，或版本关联回读不一致。");
  } catch (error) {
    for (const edge of linked.reverse()) {
      try {
        await unlinkNotes(edge.parent, edge.child, token);
      } catch {
        // Keep the primary error; the explicit note ID lets the researcher inspect partial recovery.
      }
    }
    throw new Error(
      `新版本 #${newId} 已创建，但关联未能完整复制：${error instanceof Error ? error.message : String(error)}。请先核对该编号，避免重复创建。`,
    );
  }
  return { ...mapRow(fresh), key: `cct|${newId}` };
}

/** Write CCT324 a67 (note category) for one existing note and read it back. */
export async function setNoteCategory(id: string, category: string, token?: string) {
  const field = NOTE_FIELDS["笔记类别"];
  await wp(`/${id}`, "POST", { [field]: category }, token);
  const saved = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(saved._ID) !== id || saved[field] !== category)
    throw new Error(`笔记 #${id} 的类别保存后核对不一致。`);
  return mapRow(saved);
}

/** Write CCT324 a57 (App分类) for one existing note and read it back. */
export async function setNoteAppScope(id: string, appScope: string, token?: string) {
  await wp(`/${id}`, "POST", { a57: appScope }, token);
  const saved = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(saved._ID) !== id || saved.a57 !== appScope)
    throw new Error(`笔记 #${id} 的App分类保存后核对不一致。`);
  return mapRow(saved);
}

/** Only manual uniqueness classification changes; no content, locks or relations are written. */
export async function setNoteUniqueness(id: string, uniqueness: string, token?: string) {
  const field = NOTE_FIELDS["唯一性核对"];
  await wp(`/${id}`, "POST", { [field]: uniqueness }, token);
  const saved = (await wp(`/${id}`, "GET", undefined, token)) as CCTRow;
  if (String(saved._ID) !== id || saved[field] !== uniqueness)
    throw new Error(`笔记 #${id} 的唯一性核对保存后核对不一致。`);
  return mapRow(saved);
}
