/**
 * Shared care tasks — the marketplace side of JetEngine CCT 204 `care_task`.
 *
 * The 2026-09-04 bible removed CCT 216 "care job": a task IS the job. A task
 * becomes visible to helpers outside the care group only when a70 is b55 (Yes).
 * a65 is help status only and never determines sharing. Paid help uses a68
 * (Needs payment) + a69 (Price).
 *
 * Relations:
 *   232 care_task → users   applicants / assigned caregivers (meta = response)
 *   236 care_task → comment the applicant's message ("cover letter")
 *   253 care_task → care_task  sub-tasks bundled into a shared task
 */
import { wordpressCCTFetch, wordpressFetch } from "@/features/shared/wordpress-client";
import { readLinkedCCTRows } from "@/features/shared/cct-rows";
import { getStoredWPUser } from "@/services/wp-auth";
import { fetchWPUserPublicProfilesBatch } from "@/features/shared/wp-users";
import { R, T, WP } from "@/integrations/wp-schema";

const SLUG = T.careTask.slug;
const F = T.careTask.f;
const O = T.careTask.opt;
const REL232 = WP.rel["232"];
const ASSIGNEE_FIELD = REL232.f.ASSIGNED_CAREGIVER_STATUS;
const REL_TASK_ASSIGNEE = R.careTaskAssignees;

type HelpTaskPosterProfile = {
  full_name: string;
  avatar_url: string | null;
  location?: string | null | undefined;
};

const stripWp = (v: any) => (v == null ? "" : String(v).replace(/^wp-/, ""));
const numId = (v: any) => Number(stripWp(v));

const RESPONSE_CODE: Record<string, string> = {
  pending: REL232.opt.ASSIGNED_CAREGIVER_STATUS.PENDING,
  accepted: REL232.opt.ASSIGNED_CAREGIVER_STATUS.ACCEPTED,
  rejected: REL232.opt.ASSIGNED_CAREGIVER_STATUS.REJECTED,
};
const RESPONSE_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries(RESPONSE_CODE).map(([k, v]) => [v, k]),
);

function mapShared(t: any) {
  const helpCode = String(t[F.TASK_HELP_STATUS] || "");
  return {
    id: String(t.id || t._ID),
    posted_by: t.cct_author_id ?? t.author_id ?? null,
    title: t[F.TITLE] || "",
    description: t[F.DESCRIPTION] || "",
    location: t[F.LOCATION] || "",
    task_date: t[F.DATE_OF_THE_TASK] || null,
    start_time: t[F.TASK_START_TIME] || null,
    end_time: t[F.TASK_END_TIME] || null,
    people_needed: t[F.PEOPLE_NEEDED] ? Number(t[F.PEOPLE_NEEDED]) : null,
    needs_payment: String(t[F.NEEDS_PAYMENT] || "") === O.NEEDS_PAYMENT.YES,
    price: t[F.PRICE] || "",
    help_status: helpCode,
    shared_to_market: String(t[F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD] || "") === O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES,
    /** Help status is independent of public sharing. */
    status: helpCode === O.TASK_HELP_STATUS.TASK_HAS_FOUND_HELP ? "filled" : helpCode === O.TASK_HELP_STATUS.TASK_NEEDS_HELP ? "open" : "no_help_needed",
    finished: String(t[F.TASK_FINISH_STATUS] || "") === O.TASK_FINISH_STATUS.FINISHED,
    created_at: t.cct_created || t.created_at || null,
  };
}

/** Core task rows. This read can render the task list before profile enrichment. */
export async function fetchHelpTaskRowsWordPress(filters?: { paid?: boolean | undefined; status?: "open" | "filled" | undefined; author?: number | undefined }): Promise<any[]> {
  // Public sharing is a70 = Yes; help status does not grant public visibility.
  const rows = await wordpressCCTFetch<any[]>(SLUG, { params: {
    _limit: 100,
    ...(filters?.author ? { cct_author_id: String(filters.author) } : {}),
    _filters: JSON.stringify([{ field: F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD, operator: "=", value: O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES }]),
  } });
  if (!Array.isArray(rows)) throw new Error("Care tasks returned an invalid response");
  const shared = rows
    .filter((t: any) => {
      return String(t[F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD] || "") === O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES;
    })
    .map(mapShared)
    .filter((t) => (filters?.paid === undefined ? true : t.needs_payment === filters.paid))
    .filter((t) => (filters?.status ? t.status === filters.status : true));

  return shared;
}

/** Poster identity is fetched separately so task cards need not wait for it. */
export async function fetchHelpTaskPostersWordPress(
  ids: Array<number | string>,
): Promise<Record<string, HelpTaskPosterProfile | null>> {
  const posterIds = [...new Set(ids.map(numId).filter(Boolean))];
  const { profiles } = await fetchWPUserPublicProfilesBatch(posterIds);
  return Object.fromEntries(
    posterIds.map((id) => [String(id), profiles.get(id) ?? null]),
  );
}

/** Every task its owner shared out for help, including poster details. */
export async function fetchHelpTasksWordPress(filters?: { paid?: boolean | undefined; status?: "open" | "filled" | undefined; author?: number | undefined }): Promise<any[]> {
  const shared = await fetchHelpTaskRowsWordPress(filters);
  const profiles = await fetchHelpTaskPostersWordPress(shared.map((task) => task.posted_by));
  return shared.map((t) => {
    const p = profiles[String(numId(t.posted_by))];
    return {
      ...t,
      poster: p ? { id: `wp-${numId(t.posted_by)}`, full_name: p.full_name, avatar_url: p.avatar_url, location: p.location } : null,
    };
  });
}

/** Shared tasks I posted. */
export async function fetchMyHelpTasksWordPress(): Promise<any[]> {
  const stored = getStoredWPUser();
  if (!stored?.user_id) throw new Error("Not authenticated");
  const me = Number(stored.user_id);
  const all = await fetchHelpTaskRowsWordPress({ author: me });
  return all.filter((t: any) => numId(t.posted_by) === me);
}

/** People who offered to help one shared task — Relation 232 with its status meta. */
export async function fetchTaskApplicantsWordPress(taskId: string): Promise<any[]> {
  const tid = numId(taskId);
  if (!tid) throw new Error("Invalid task id");
  const rels = await wordpressFetch<any[]>(
    `jet-rel/${REL_TASK_ASSIGNEE}/children/${tid}`,
  );
  if (!Array.isArray(rels))
    throw new Error(
      `Relation ${REL_TASK_ASSIGNEE} returned an invalid response`,
    );
  const applicantIds = rels
    .map((row) => numId(row.child_object_id))
    .filter((id) => Number.isFinite(id) && id > 0);
  const { profiles } = await fetchWPUserPublicProfilesBatch(applicantIds);
  return rels.map((r: any) => {
    const meta = r.meta || r.meta_fields || null;
    const profile = profiles.get(numId(r.child_object_id));
    return {
      id: `${tid}:${numId(r.child_object_id)}`,
      task_id: String(tid),
      applicant_id: r.child_object_id ? `wp-${numId(r.child_object_id)}` : null,
      applicant: profile
        ? { full_name: profile.full_name, avatar_url: profile.avatar_url }
        : null,
      status: RESPONSE_LABEL[String(meta?.[ASSIGNEE_FIELD])] || "pending",
      created_at: r.created_at || null,
    };
  });
}

/** Offer to help: Relation 232 link (pending) + the message as a task comment. */
export async function applyToSharedTaskWordPress(taskId: string, message?: string | undefined): Promise<void> {
  const stored = getStoredWPUser();
  const me = stored?.user_id ? Number(stored.user_id) : null;
  if (!me) throw new Error("Not authenticated");
  const tid = numId(taskId);
  if (!tid) throw new Error("Invalid task id");

  await wordpressFetch(`jet-rel/${REL_TASK_ASSIGNEE}`, {
    method: "POST",
    body: {
      parent_id: tid, child_id: me, context: "child", store_items_type: "update",
      meta: { [ASSIGNEE_FIELD]: RESPONSE_CODE["pending"] },
    },
  });

  if (message?.trim()) {
    const { createCommentWordPress } = await import("@/features/comments/source.wordpress");
    const { R } = await import("@/integrations/wp-schema");
    await createCommentWordPress({ relationId: R.careTaskComments, parentId: String(tid), content: message.trim() });
  }

  try {
    const task = await wordpressCCTFetch<any>(SLUG, { id: String(tid) });
    const posterId = task?.cct_author_id ?? task?.author_id;
    if (posterId) {
      const { notifyTaskHelpOffer } = await import("@/features/notifications/notify-events");
      await notifyTaskHelpOffer(posterId, String(task?.[F.TITLE] || ""), String(tid));
    }
  } catch { /* non-blocking */ }
}

/** Shared tasks I offered to help with. */
export async function fetchMyTaskApplicationsWordPress(): Promise<any[]> {
  const stored = getStoredWPUser();
  if (!stored?.user_id) throw new Error("Not authenticated");
  const me = Number(stored.user_id);
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_TASK_ASSIGNEE}/parents/${me}`);
  if (!Array.isArray(rels)) throw new Error(`Relation ${REL_TASK_ASSIGNEE} returned an invalid response`);
  const taskIds = [...new Set(rels.map((r: any) => numId(r.parent_object_id)).filter(Boolean))];
  const taskRows = await readLinkedCCTRows(SLUG, taskIds.map(String));
  const tasksById = new Map(
    taskRows.map((row) => [numId(row.id ?? row._ID), mapShared(row)]),
  );
  return rels
    .map((r: any) => {
      const tid = numId(r.parent_object_id);
      const task = tasksById.get(tid) || null;
      const meta = r.meta || r.meta_fields || null;
      return {
        id: `${tid}:${me}`,
        task_id: String(tid),
        task,
        applicant_id: `wp-${me}`,
        status: RESPONSE_LABEL[String(meta?.[ASSIGNEE_FIELD])] || "pending",
        created_at: r.created_at || null,
      };
    })
    .filter((a) => a.task);
}

/**
 * Task owner decides on a helper. Accepting also moves the task to
 * a65 = b57 "Task has found help"; rejecting unlinks the helper.
 */
export async function decideTaskApplicantWordPress(applicationId: string, status: "accepted" | "rejected"): Promise<void> {
  const [taskId, userId] = applicationId.split(":").map(numId);
  if (!taskId || !userId) throw new Error("An application ID must be taskId:userId");
  if (status === "rejected") {
    await wordpressFetch(`jet-rel/${REL_TASK_ASSIGNEE}`, {
      method: "POST",
      body: { parent_id: taskId, child_id: userId, context: "child", store_items_type: "disconnect" },
    });
    return;
  }
  await wordpressFetch(`jet-rel/${REL_TASK_ASSIGNEE}`, {
    method: "POST",
    body: {
      parent_id: taskId, child_id: userId, context: "child", store_items_type: "update",
      meta: { [ASSIGNEE_FIELD]: RESPONSE_CODE["accepted"] },
    },
  });
  await wordpressCCTFetch(SLUG, {
    id: String(taskId), method: "PUT",
    body: { [F.TASK_HELP_STATUS]: O.TASK_HELP_STATUS.TASK_HAS_FOUND_HELP },
  });
}

/** Share an existing task out for help (optionally paid). */
export async function shareTaskWordPress(taskId: string, opts?: { needs_payment?: boolean | undefined; price?: string | undefined }): Promise<void> {
  const tid = numId(taskId);
  if (!tid) throw new Error("Invalid task id");
  await wordpressCCTFetch(SLUG, {
    id: String(tid), method: "PUT",
    body: {
      [F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD]: O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES,
      [F.NEEDS_PAYMENT]: opts?.needs_payment ? O.NEEDS_PAYMENT.YES : O.NEEDS_PAYMENT.NO,
      [F.PRICE]: opts?.price || "",
    },
  });
}

/** Stop public sharing without changing the task's help status. */
export async function unshareTaskWordPress(taskId: string): Promise<void> {
  const tid = numId(taskId);
  if (!tid) throw new Error("Invalid task id");
  await wordpressCCTFetch(SLUG, {
    id: String(tid), method: "PUT",
    body: { [F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD]: O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.NO },
  });
}
