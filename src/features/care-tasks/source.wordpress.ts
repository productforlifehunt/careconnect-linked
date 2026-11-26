import { wordpressCCTFetch, wordpressFetch } from "@/features/shared/wordpress-client";
import { getStoredWPUser } from "@/services/wp-auth";
import { fetchMyCareGroupIdsWordPress } from "@/features/care-groups/source.wordpress";
import { prepareTaskVisibilityFilter } from "@/features/care-groups/visibility";
import { fetchUserCaredOneIdsWordPress } from "@/features/cared-ones/source.wordpress";
import { readLinkedCCTRows } from "@/features/shared/cct-rows";
import { R, T, WP } from "@/integrations/wp-schema";


/**
 * Care Task — JetEngine CCT 204 `care_task`
 *   fields:
 *     a55 = Title, a56 = Description, a57 = Task type, a58 = People needed
 *     a59 = Location, a60 = Photo, a61 = Date, a62 = Start, a63 = End
 *     a64 = Completed at, a65 = Help status, a66 = Finish status
 *
 * Relations (per data model):
 *   REL 231 → cared ones; REL 232 → assigned caregivers
 *   REL 233 → care groups; REL 234 → private groups
 *   REL 235 → visible users; REL 236 → comments
 *   REL 263 → 187. User's calendar event
 */

const CCT_SLUG = T.careTask.slug;
const F = T.careTask.f;
const O = T.careTask.opt;
const REL232 = WP.rel["232"];
const ASSIGNEE_FIELD = REL232.f.ASSIGNED_CAREGIVER_STATUS;

const REL_GROUP_TASK = R.careGroupTasks;          // M:M  care_group ↔ care_task
// Dictionary name "108. assigned caregivers" — live ID 164 (old 108 was deleted & recreated)
const REL_TASK_ASSIGNEE = R.careTaskAssignees;      // 1:M  care_task → users (assigned caregivers)
const REL_TASK_COMMENT = R.careTaskComments;
const REL_TASK_USERS = R.careTaskVisibleUsers;          // M:M  care_task ↔ users (visibility)
const REL_TASK_PRIVATE_GROUPS = R.careTaskPrivateMemberGroups;// 1:M  care_task → private_member_group
const REL_TASK_CARED_ONE = R.careTaskCaredOnes;     // 1:M  care_task → users (cared ones)
const REL_TASK_CALENDAR = R.careTaskCalendarEvents;
import { fetchLinkedSchedulesByTaskId, applyLinkedSchedule, fetchLinkedEventIds } from "./linked-schedule";

function normalizeWpObjectId(value: string | number | null | undefined): number {
  return Number(String(value ?? "").replace(/^wp-/, ""));
}

// ── Help / Finish status mapping ────────────────────────────────
const HELP_STATUS_TO_LABEL: Record<string, string> = {
  [O.TASK_HELP_STATUS.TASK_DOESN_T_NEED_HELP]: "no_help_needed",
  [O.TASK_HELP_STATUS.TASK_NEEDS_HELP]: "needs_help",
  [O.TASK_HELP_STATUS.TASK_HAS_FOUND_HELP]: "found_help",
};
const FINISH_STATUS_TO_LABEL: Record<string, string> = {
  [O.TASK_FINISH_STATUS.NOT_FINISHED]: "pending",
  [O.TASK_FINISH_STATUS.FINISHED]: "completed",
};
const ASSIGNEE_STATUS_TO_CODE: Record<string, string> = {
  pending: REL232.opt.ASSIGNED_CAREGIVER_STATUS.PENDING,
  accepted: REL232.opt.ASSIGNED_CAREGIVER_STATUS.ACCEPTED,
  rejected: REL232.opt.ASSIGNED_CAREGIVER_STATUS.REJECTED,
};
const ASSIGNEE_CODE_TO_STATUS = Object.fromEntries(Object.entries(ASSIGNEE_STATUS_TO_CODE).map(([status, code]) => [code, status]));
function helpStatusCode(v: any): string {
  const value = String(v);
  if (!HELP_STATUS_TO_LABEL[value]) throw new Error(`Invalid care-task help status: ${value}`);
  return value;
}
function finishStatusFromLegacy(status: any): string {
  return status === "completed" ? "b56" : "b55";
}


/** Returns array of { user_id: "wp-N", response: "pending"|"accepted"|"rejected" } */
function mapAssigneeRows(rows: Array<{ childId: string; meta: Record<string, any> | null }>) {
  return rows
    .map((r) => {
      const id = normalizeWpObjectId(r.childId);
      if (!id) return null;
       const response = ASSIGNEE_CODE_TO_STATUS[String(r.meta?.[ASSIGNEE_FIELD])];
       if (!response) throw new Error(`Invalid task-assignee response code for user ${id}`);
      return { user_id: `wp-${id}`, response };
    })
    .filter(Boolean) as Array<{ user_id: string; response: string }>;
}

async function fetchAssignees(taskId: string): Promise<Array<{ user_id: string; response: string }>> {
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_TASK_ASSIGNEE}/children/${normalizeWpObjectId(taskId)}`);
  if (!Array.isArray(rels)) throw new Error(`Relation ${REL_TASK_ASSIGNEE} returned an invalid response`);
  return mapAssigneeRows(rels.map((r: any) => ({ childId: String(r.child_object_id), meta: r.meta || r.meta_fields || null })));
}

async function fetchCaredOneId(taskId: string): Promise<string | null> {
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_TASK_CARED_ONE}/children/${normalizeWpObjectId(taskId)}`);
  if (!Array.isArray(rels)) throw new Error(`Relation ${REL_TASK_CARED_ONE} returned an invalid response`);
  const id = rels.map((r: any) => normalizeWpObjectId(r.child_object_id)).find(Boolean);
  return id ? `wp-${id}` : null;
}

function fetchAssigneesByTaskId(taskIds: string[]) {
  return Promise.all(
    taskIds.map(async (taskId) => ({ taskId, assignees: await fetchAssignees(taskId) })),
  ).then((rows) => new Map(rows.map(({ taskId, assignees }) => [taskId, assignees])));
}

function fetchCaredOneIdsByTaskId(taskIds: string[]) {
  return Promise.all(
    taskIds.map(async (taskId) => ({ taskId, caredOneId: await fetchCaredOneId(taskId) })),
  ).then((rows) => new Map(rows.map(({ taskId, caredOneId }) => [taskId, caredOneId])));
}


function mapTask(t: any, groupId?: string | null | undefined) {
  const id = String(t._ID || t.id || "");
  const finishCode = String(t[F.TASK_FINISH_STATUS]);
  const helpCode = helpStatusCode(t[F.TASK_HELP_STATUS]);
  if (!FINISH_STATUS_TO_LABEL[finishCode]) throw new Error(`Invalid care-task finish status: ${finishCode}`);
  const taskTypeRaw = t[F.TASK_TYPE];
  const taskType = Array.isArray(taskTypeRaw) ? taskTypeRaw.join(", ") : String(taskTypeRaw ?? "");
  return {
    id,
    care_group_id: groupId || null,
    title: t[F.TITLE] || "",
    description: t[F.DESCRIPTION] || "",
    task_type: taskType,
    people_needed: t[F.PEOPLE_NEEDED] ? Number(t[F.PEOPLE_NEEDED]) : null,
    location: t[F.LOCATION] || "",
    // a60 is a JetEngine Gallery field: "173,174,175" (WP media IDs).
    photo: t[F.PHOTO] || "",
    photo_ids: String(t[F.PHOTO] ?? "")
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0),
    task_date: t[F.DATE_OF_THE_TASK] || null,
    start_time: t[F.TASK_START_TIME] || null,
    end_time: t[F.TASK_END_TIME] || null,
    completed_at: t[F.TASK_COMPLETED_AT] || null,
    due_date_time: t[F.DUE_DATE] || null,
    shared_to_market: String(t[F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD] || "") === O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES,
    // a70 controls public sharing; a68/a69 describe payment only.
    needs_payment: String(t[F.NEEDS_PAYMENT] || "") === O.NEEDS_PAYMENT.YES,
    price: t[F.PRICE] || "",
    help_status: helpCode,
    help_status_label: HELP_STATUS_TO_LABEL[helpCode],
    finish_status: finishCode,
    // Legacy `status` field for existing UI: completed | pending
    status: FINISH_STATUS_TO_LABEL[finishCode],
    due_date: t[F.DATE_OF_THE_TASK] || null,
    created_by: t.cct_author_id || t.author_id || null,
    created_at: t.cct_created || t.created_at || null,
    updated_at: t.cct_modified || t.updated_at || t.cct_created || null,
  };
}

export async function fetchUserAssignedCareTaskIdsWordPress(): Promise<string[]> {
  const userId = getStoredWPUser()?.user_id;
  if (!userId) return [];
  const rows = await wordpressFetch<any[]>(`jet-rel/${REL_TASK_ASSIGNEE}/parents/${userId}`);
  return [...new Set(
    (Array.isArray(rows) ? rows : [])
      .map((row) => normalizeWpObjectId(row?.parent_object_id))
      .filter((id) => Number.isFinite(id) && id > 0)
      .map(String),
  )];
}

async function fetchCaredOneScopedTasks(
  userId: string | number,
  options: { includeAssignees: boolean; includeAssignmentStatus: boolean; visibleToCurrentUser: boolean },
): Promise<any[]> {
  const caredOneIds = await fetchUserCaredOneIdsWordPress();
  if (caredOneIds.length === 0) return [];

  let applyVisibilityFilter: ReturnType<typeof prepareTaskVisibilityFilter> | undefined;
  const caredOneTaskLinks = await Promise.all(
    caredOneIds.map(async (caredOneId) => {
      const rows = await wordpressFetch<any[]>(
        `jet-rel/${REL_TASK_CARED_ONE}/parents/${normalizeWpObjectId(caredOneId)}`,
      );
      return { caredOneId, rows };
    }),
  );

  const caredOneByTaskId = new Map<string, string>();
  for (const { caredOneId, rows } of caredOneTaskLinks) {
    for (const row of Array.isArray(rows) ? rows : []) {
      const taskId = normalizeWpObjectId(row?.parent_object_id);
      if (taskId > 0 && !caredOneByTaskId.has(String(taskId))) {
        caredOneByTaskId.set(String(taskId), `wp-${normalizeWpObjectId(caredOneId)}`);
      }
    }
  }
  const taskIds = [...caredOneByTaskId.keys()];
  if (taskIds.length === 0) return [];

  if (options.visibleToCurrentUser && !applyVisibilityFilter) {
    applyVisibilityFilter = prepareTaskVisibilityFilter(taskIds);
  }
  // Task IDs are already scoped through the current user's cared-one links.
  // Start their relation reads alongside task details so the list does not
  // wait for the CCT round trip before it can load assignees.
  const assigneesPromise = options.includeAssignees
    ? fetchAssigneesByTaskId(taskIds)
    : Promise.resolve(new Map<string, Array<{ user_id: string; response: string }>>());
  const [rows, assigned, assigneesByTaskId, schedulesByTaskId] = await Promise.all([
    readLinkedCCTRows(CCT_SLUG, taskIds),
    options.includeAssignmentStatus && !options.includeAssignees
      ? wordpressFetch<any[]>(`jet-rel/${REL_TASK_ASSIGNEE}/parents/${userId}`)
      : Promise.resolve([]),
    assigneesPromise,
    fetchLinkedSchedulesByTaskId(taskIds),
  ]);
  const assignedTaskIds = new Set(
    (Array.isArray(assigned) ? assigned : [])
      .map((row) => String(normalizeWpObjectId(row?.parent_object_id)))
      .filter((id) => id !== "0"),
  );
  const mapped = rows.map((task: any) => {
    const own = mapTask(task);
    const base = applyLinkedSchedule(own, schedulesByTaskId.get(String(normalizeWpObjectId(own.id))));
    const assignees = assigneesByTaskId.get(base.id) || [];
    const assignedIds = options.includeAssignees
      ? assignees.map((assignee) => assignee.user_id)
      : options.includeAssignmentStatus && assignedTaskIds.has(String(normalizeWpObjectId(base.id)))
        ? [`wp-${normalizeWpObjectId(userId)}`]
        : [];
    return {
      ...base,
      assigned_to: assignedIds[0] || null,
      assigned_to_ids: assignedIds,
      assignees,
      cared_one_id: caredOneByTaskId.get(String(normalizeWpObjectId(base.id))) || null,
    };
  });

  return applyVisibilityFilter ? applyVisibilityFilter(mapped) : mapped;
}

export async function fetchCareTasksWordPress(
  groupId?: string | null | undefined,
  options: {
    includeAssignees?: boolean | undefined;
    includeAssignmentStatus?: boolean | undefined;
    visibleToCurrentUser?: boolean | undefined;
    caredOneOnly?: boolean | undefined;
  } = {},
): Promise<any[]> {
    const userId = getStoredWPUser()?.user_id;
    if (!userId) return [];
    const includeAssignees = options.includeAssignees !== false;
    const includeAssignmentStatus = options.includeAssignmentStatus !== false;
    const visibleToCurrentUser = options.visibleToCurrentUser === true;
    if (options.caredOneOnly) {
      return fetchCaredOneScopedTasks(userId, {
        includeAssignees,
        includeAssignmentStatus,
        visibleToCurrentUser,
      });
    }
    let taskIds: string[] = [];
    let ownRows: any[] = [];
    let assignedTaskIds = new Set<string>();
    const caredOneByTaskId = new Map<string, string>();
    let applyVisibilityFilter: ReturnType<typeof prepareTaskVisibilityFilter> | undefined;
    const prepareVisibilityWhenTasksArrive = (ids: unknown[]) => {
      if (
        options.visibleToCurrentUser &&
        !applyVisibilityFilter &&
        ids.some((id) => normalizeWpObjectId(String(id ?? "")) > 0)
      ) {
        applyVisibilityFilter = prepareTaskVisibilityFilter();
      }
    };
    if (groupId) {
      const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_TASK}/children/${normalizeWpObjectId(groupId)}`);
      taskIds = (Array.isArray(rels) ? rels : []).map((r) => String(r.child_object_id || "")).filter(Boolean);
    } else {
      // Resolve existing JetEngine relations first; never download all tasks.
      // Start the second relation hop as soon as each membership list arrives;
      // don't make it wait for the unrelated authored/assigned task requests.
      const groupIdsPromise = fetchMyCareGroupIdsWordPress();
      const groupTaskLinksPromise = groupIdsPromise.then(async (groupIds) => ({
        groupIds,
        taskLinks: await Promise.all(
          groupIds.map((id) => wordpressFetch<any[]>(`jet-rel/${REL_GROUP_TASK}/children/${normalizeWpObjectId(id)}`)),
        ),
      }));
      const caredOneIdsPromise = fetchUserCaredOneIdsWordPress();
      const caredOneTaskLinksPromise = caredOneIdsPromise.then(async (caredOneIds) => ({
        caredOneIds,
        taskLinks: await Promise.all(
          caredOneIds.map((id) => wordpressFetch<any[]>(`jet-rel/${REL_TASK_CARED_ONE}/parents/${normalizeWpObjectId(id)}`)),
        ),
      }));
      const assignedPromise = includeAssignmentStatus
        ? wordpressFetch<any[]>(`jet-rel/${REL_TASK_ASSIGNEE}/parents/${userId}`).then((rows) => {
            prepareVisibilityWhenTasksArrive(
              (Array.isArray(rows) ? rows : []).map((row) => row?.parent_object_id),
            );
            return rows;
          })
        : Promise.resolve([]);
      const visiblePromise = wordpressFetch<any[]>(`jet-rel/${REL_TASK_USERS}/parents/${userId}`).then((rows) => {
        prepareVisibilityWhenTasksArrive(
          (Array.isArray(rows) ? rows : []).map((row) => row?.parent_object_id),
        );
        return rows;
      });
      const authoredPromise = wordpressCCTFetch<any[]>(CCT_SLUG, {
        params: { cct_author_id: userId, _limit: 100 },
      }).then((rows) => {
        const ownedRows = (Array.isArray(rows) ? rows : []).filter(
          (task) => Number(task.cct_author_id ?? task.author_id) === Number(userId),
        );
        ownRows = ownedRows;
        prepareVisibilityWhenTasksArrive(ownedRows.map((task) => task._ID || task.id));
        return ownedRows;
      });
      const [groupIds, caredOneIds, assigned, visible, authored] = await Promise.all([
        groupIdsPromise,
        caredOneIdsPromise,
        assignedPromise,
        visiblePromise,
        authoredPromise,
      ]);
      ownRows = authored;
      assignedTaskIds = new Set(
        (Array.isArray(assigned) ? assigned : [])
          .map((r) => normalizeWpObjectId(r?.parent_object_id))
          .filter((id) => Number.isFinite(id) && id > 0)
          .map(String),
      );
      const [groupTaskLinks, caredOneTaskLinks] = await Promise.all([
        groupTaskLinksPromise,
        caredOneTaskLinksPromise,
      ]);
      const groupScope = { groupIds, taskLinks: groupTaskLinks.taskLinks };
      const caredOneScope = { caredOneIds, taskLinks: caredOneTaskLinks.taskLinks };
      caredOneScope.caredOneIds.forEach((caredOneId, personIndex) => {
        const rows = caredOneScope.taskLinks[personIndex];
        for (const row of Array.isArray(rows) ? rows : []) {
          const taskId = String(normalizeWpObjectId(row?.parent_object_id));
          if (taskId !== "0" && !caredOneByTaskId.has(taskId)) {
            caredOneByTaskId.set(taskId, `wp-${normalizeWpObjectId(caredOneId)}`);
          }
        }
      });
      taskIds = [
        ...ownRows.map((t) => String(t._ID || t.id || "")),
        ...[assigned, visible].flatMap((rows) => (Array.isArray(rows) ? rows : []).map((r) => String(r.parent_object_id || ""))),
        ...groupScope.taskLinks.flatMap((rows) => (Array.isArray(rows) ? rows : []).map((r) => String(r.child_object_id || ""))),
        ...caredOneScope.taskLinks.flatMap((rows) => (Array.isArray(rows) ? rows : []).map((r) => String(r.parent_object_id || ""))),
      ].filter(Boolean);
    }
    const uniqueTaskIds = [
      ...new Set(
        taskIds
          .map((id) => normalizeWpObjectId(id))
          .filter((id) => Number.isFinite(id) && id > 0)
          .map(String),
      ),
    ];
    if (options.visibleToCurrentUser && uniqueTaskIds.length > 0 && !applyVisibilityFilter) {
      applyVisibilityFilter = prepareTaskVisibilityFilter();
    }
    // Once relations identify candidate tasks, fetch the CCT rows and their
    // task-scoped metadata together. This preserves the same per-task access
    // checks while removing the serial wait between those reads.
    const assigneesPromise = includeAssignees
      ? fetchAssigneesByTaskId(uniqueTaskIds)
      : Promise.resolve(new Map<string, Array<{ user_id: string; response: string }>>());
    const caredOneIdsPromise = groupId
      ? fetchCaredOneIdsByTaskId(uniqueTaskIds)
      : Promise.resolve(new Map<string, string | null>());
    const ownById = new Map(
      ownRows.flatMap((task) => {
        const id = normalizeWpObjectId(task._ID || task.id);
        return id > 0 ? [[String(id), task] as const] : [];
      }),
    );
    const [linkedRows, assigneesByTaskId, caredOneIdsByTaskId, schedulesByTaskId] = await Promise.all([
      readLinkedCCTRows(
        CCT_SLUG,
        uniqueTaskIds.filter((id) => !ownById.has(id)),
      ),
      assigneesPromise,
      caredOneIdsPromise,
      fetchLinkedSchedulesByTaskId(uniqueTaskIds),
    ]);
    const linkedById = new Map(
      linkedRows.map((task) => [String(task.id ?? task._ID), task]),
    );
    const taskList = uniqueTaskIds
      .map((id) => ownById.get(id) || linkedById.get(id))
      .filter(Boolean);

    const mapped = taskList.map((t: any) => {
      const own = mapTask(t, groupId);
      const base = applyLinkedSchedule(own, schedulesByTaskId.get(String(normalizeWpObjectId(own.id))));
      const caredOne =
        caredOneByTaskId.get(String(normalizeWpObjectId(base.id))) ||
        caredOneIdsByTaskId.get(String(normalizeWpObjectId(base.id))) ||
        null;
      const assignees = assigneesByTaskId.get(String(normalizeWpObjectId(base.id))) || [];
      const assignedIds = includeAssignees
        ? assignees.map((a) => a.user_id)
        : assignedTaskIds.has(String(normalizeWpObjectId(base.id)))
          ? [`wp-${normalizeWpObjectId(userId)}`]
          : [];
      return {
        ...base,
        assigned_to: assignedIds[0] || null,
        assigned_to_ids: assignedIds,
        assignees, // [{ user_id, response: "pending"|"accepted"|"rejected" }]
        cared_one_id: caredOne,
      };
    });

    return applyVisibilityFilter ? applyVisibilityFilter(mapped) : mapped;
}

export async function createCareTaskWordPress(task: {
  care_group_id?: string | undefined; group_id?: string | undefined;
  title: string; description?: string | undefined;
  assigned_to?: string | string[] | undefined; cared_one_id?: string | undefined;
  // New fields
  task_type?: string | undefined;
  people_needed?: number | undefined;
  location?: string | undefined;
  photo?: string | undefined;
  photo_ids?: Array<number | string> | undefined;
  task_date?: string | undefined;
  start_time?: string | undefined;
  end_time?: string | undefined;
  help_status?: string | undefined; // b55|b56|b57
  needs_payment?: boolean | undefined;
  price?: string | undefined;
  shared_to_market?: boolean | undefined;
  // Legacy alias
  due_date?: string | undefined;
}): Promise<string | null> {
  const body: Record<string, any> = {
    [F.TITLE]: task.title,
    [F.DESCRIPTION]: task.description || "",
    [F.TASK_TYPE]: task.task_type ?? "",
    [F.PEOPLE_NEEDED]: task.people_needed != null ? String(task.people_needed) : "",
    [F.LOCATION]: task.location || "",
    [F.PHOTO]: Array.isArray(task.photo_ids) && task.photo_ids.length
      ? task.photo_ids.map((v) => Number(String(v).trim())).filter((n) => Number.isFinite(n) && n > 0).join(",")
      : (task.photo || ""),
    [F.DATE_OF_THE_TASK]: task.task_date || task.due_date || "",
    [F.TASK_START_TIME]: task.start_time || "",
    [F.TASK_END_TIME]: task.end_time || "",
    [F.TASK_COMPLETED_AT]: "",
    [F.TASK_HELP_STATUS]: helpStatusCode(task.help_status ?? O.TASK_HELP_STATUS.TASK_DOESN_T_NEED_HELP),
    [F.TASK_FINISH_STATUS]: T.careTask.opt.TASK_FINISH_STATUS.NOT_FINISHED,
    [F.NEEDS_PAYMENT]: task.needs_payment ? O.NEEDS_PAYMENT.YES : O.NEEDS_PAYMENT.NO,
    [F.PRICE]: task.price || "",
    [F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD]: task.shared_to_market ? O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES : O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.NO,
  };
  const created = await wordpressCCTFetch<any>(CCT_SLUG, { method: "POST", body });
  const taskId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  const groupId = normalizeWpObjectId(task.group_id || task.care_group_id);
  const assignedUserIds = (Array.isArray(task.assigned_to) ? task.assigned_to : task.assigned_to ? [task.assigned_to] : [])
    .map(normalizeWpObjectId)
    .filter(Boolean);
  const caredOneId = normalizeWpObjectId(task.cared_one_id);

  const calls: Promise<any>[] = [];
  if (taskId && groupId) {
    calls.push(wordpressFetch(`jet-rel/${REL_GROUP_TASK}`, {
      method: "POST",
      body: { parent_id: groupId, child_id: taskId, context: "child", store_items_type: "update" },
    }));
  }
  assignedUserIds.forEach((assignedUserId) => calls.push(wordpressFetch(`jet-rel/${REL_TASK_ASSIGNEE}`, {
    method: "POST",
    body: { parent_id: taskId, child_id: assignedUserId, context: "child", store_items_type: "update", meta: { [ASSIGNEE_FIELD]: ASSIGNEE_STATUS_TO_CODE["pending"] } },
  })));
  if (taskId && caredOneId) {
    calls.push(wordpressFetch(`jet-rel/${REL_TASK_CARED_ONE}`, {
      method: "POST",
      body: { parent_id: taskId, child_id: caredOneId, context: "child", store_items_type: "replace" },
    }));
  }
  await Promise.all(calls);

  // Notify assignees — non-blocking, never fails task creation.
  if (taskId && assignedUserIds.length > 0) {
    try {
      const { notifyTaskAssigned } = await import("@/features/notifications/notify-events");
      await notifyTaskAssigned(assignedUserIds, task.title, String(taskId));
    } catch { /* non-blocking */ }
  }

  return taskId ? String(taskId) : null;
}

export async function updateCareTaskWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const {
    care_group_id: _careGroupId, group_id: _groupId,
    assigned_to, cared_one_id,
    title, description, task_type, people_needed, location, photo, photo_ids,
    task_date, due_date, start_time, end_time, completed_at,
    help_status, finish_status, status, needs_payment, price, shared_to_market,
    ...rest
  } = updates || {};

  if (Object.keys(rest).length) throw new Error(`Unsupported care-task fields: ${Object.keys(rest).join(", ")}`);
  const body: Record<string, any> = {};
  if (title !== undefined) body[F.TITLE] = title;
  if (description !== undefined) body[F.DESCRIPTION] = description;
  if (task_type !== undefined) body[F.TASK_TYPE] = task_type;
  if (people_needed !== undefined) body[F.PEOPLE_NEEDED] = people_needed != null ? String(people_needed) : "";
  if (location !== undefined) body[F.LOCATION] = location;
  if (photo_ids !== undefined) {
    body[F.PHOTO] = (Array.isArray(photo_ids) ? photo_ids : [])
      .map((v: any) => Number(String(v).trim()))
      .filter((n: number) => Number.isFinite(n) && n > 0)
      .join(",");
  } else if (photo !== undefined) body[F.PHOTO] = photo;
  const timeEdited = task_date !== undefined || due_date !== undefined || start_time !== undefined || end_time !== undefined;
  const linkedEventIds = timeEdited ? await fetchLinkedEventIds(id) : [];
  if (linkedEventIds.length > 0) {
    // Linked schedule (REL 263) owns date/time: write CCT 187 a57/a58, keep task a61/a62/a63 empty.
    const day = String(task_date ?? due_date ?? "").slice(0, 10);
    const startAt = day ? `${day} ${(start_time || "00:00").slice(0, 5)}:00` : "";
    const endAt = day ? `${day} ${(end_time || start_time || "00:00").slice(0, 5)}:00` : "";
    const { updateCalendarEventWordPress } = await import("@/features/calendar/source.wordpress");
    await Promise.all(linkedEventIds.map((eid) => updateCalendarEventWordPress(eid, { start_at: startAt, end_at: endAt })));
    body[F.DATE_OF_THE_TASK] = "";
    body[F.TASK_START_TIME] = "";
    body[F.TASK_END_TIME] = "";
  } else {
    if (task_date !== undefined) body[F.DATE_OF_THE_TASK] = task_date || "";
    else if (due_date !== undefined) body[F.DATE_OF_THE_TASK] = due_date || "";
    if (start_time !== undefined) body[F.TASK_START_TIME] = start_time || "";
    if (end_time !== undefined) body[F.TASK_END_TIME] = end_time || "";
  }
  if (completed_at !== undefined) body[F.TASK_COMPLETED_AT] = completed_at || "";
  if (help_status !== undefined) body[F.TASK_HELP_STATUS] = helpStatusCode(help_status);
  if (needs_payment !== undefined) body[F.NEEDS_PAYMENT] = needs_payment ? O.NEEDS_PAYMENT.YES : O.NEEDS_PAYMENT.NO;
  if (price !== undefined) body[F.PRICE] = price || "";
  if (shared_to_market !== undefined) body[F.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD] = shared_to_market ? O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.YES : O.TASK_IS_SHARED_TO_THE_OPEN_TASK_BOARD.NO;
  if (finish_status !== undefined) {
    const code = String(finish_status);
    if (!FINISH_STATUS_TO_LABEL[code]) throw new Error(`Invalid care-task finish status: ${code}`);
    body[F.TASK_FINISH_STATUS] = code;
  }
  // Legacy: { status: "completed" | "pending" }
  if (status !== undefined) {
    body[F.TASK_FINISH_STATUS] = finishStatusFromLegacy(status);
    if (status === "completed") body[F.TASK_COMPLETED_AT] = body[F.TASK_COMPLETED_AT] || new Date().toISOString();
  }

  if (Object.keys(body).length > 0) {
    await wordpressCCTFetch(CCT_SLUG, { id, method: "PUT", body });
  }

  const taskId = normalizeWpObjectId(id);

  // Status change → tell the task's creator and its other assignees.
  if (finish_status !== undefined || status !== undefined) {
    try {
      const code = String(body[F.TASK_FINISH_STATUS] ?? "");
      const label = FINISH_STATUS_TO_LABEL[code] || String(status ?? code);
      const [{ notifyTaskStatusChanged }, task, rels] = await Promise.all([
        import("@/features/notifications/notify-events"),
        wordpressCCTFetch<any>(CCT_SLUG, { id }).catch(() => null),
        wordpressFetch<any[]>(`jet-rel/${REL_TASK_ASSIGNEE}/children/${taskId}`),
      ]);
      const recipients = [
        task?.cct_author_id ?? task?.author_id ?? null,
        ...(Array.isArray(rels) ? rels.map((r: any) => r.child_object_id) : []),
      ];
      await notifyTaskStatusChanged(recipients, String(taskId), label);
    } catch { /* best-effort */ }
  }

  if (assigned_to !== undefined) {
    const assignedUserIds = (Array.isArray(assigned_to) ? assigned_to : assigned_to ? [assigned_to] : [])
      .map(normalizeWpObjectId).filter(Boolean);
    for (const assignedUserId of assignedUserIds) {
      await wordpressFetch(`jet-rel/${REL_TASK_ASSIGNEE}`, {
        method: "POST",
        body: { parent_id: taskId, child_id: assignedUserId, context: "child", store_items_type: "update", meta: { [ASSIGNEE_FIELD]: ASSIGNEE_STATUS_TO_CODE["pending"] } },
      });
    }
    // Newly assigned people must be told, same as on task creation.
    try {
      const { notifyTaskAssigned } = await import("@/features/notifications/notify-events");
      const t = await wordpressCCTFetch<any>(CCT_SLUG, { id }).catch(() => null);
      await notifyTaskAssigned(assignedUserIds, t?.[F.TITLE] || title || "Care task", String(taskId));
    } catch { /* best-effort */ }
  }

  if (cared_one_id !== undefined) {
    const caredOneNum = normalizeWpObjectId(cared_one_id);
    if (taskId && caredOneNum) {
      await wordpressFetch(`jet-rel/${REL_TASK_CARED_ONE}`, {
        method: "POST",
        body: { parent_id: taskId, child_id: caredOneNum, context: "child", store_items_type: "replace" },
      });
    }
  }
}

export async function deleteCareTaskWordPress(id: string): Promise<void> {
  const eventIds = await fetchLinkedEventIds(id).catch(() => []);
  await wordpressCCTFetch(CCT_SLUG, { id, method: "DELETE" });
  if (eventIds.length) {
    const { deleteCalendarEventWordPress } = await import("@/features/calendar/source.wordpress");
    await Promise.all(eventIds.map((eid) => deleteCalendarEventWordPress(eid).catch(() => null)));
  }
}

/** Clear the task's own a61/a62/a63 once a schedule is linked (REL 263 owns the time). */
export async function clearTaskOwnTimeWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(CCT_SLUG, { id, method: "PUT", body: { [F.DATE_OF_THE_TASK]: "", [F.TASK_START_TIME]: "", [F.TASK_END_TIME]: "" } });
}

/**
 * Link a calendar event to a task via REL 263 (204. Care Task → 187. User's
 * calendar event). Relation 263 is defined in the dictionary but not yet
 * registered in the data dictionary.
 */
export async function linkTaskToCalendarEventWordPress(taskId: string, eventId: string): Promise<void> {
  const tid = normalizeWpObjectId(taskId);
  const eid = normalizeWpObjectId(eventId);
  if (!tid || !eid) throw new Error("Invalid task or calendar-event ID");
  const body = { parent_id: tid, child_id: eid, context: "child", store_items_type: "update" };
  try {
    await wordpressFetch(`jet-rel/${REL_TASK_CALENDAR}`, { method: "POST", body });
  } catch (err: any) {
    // Subscribers cannot write relations whose child is a user-owned post type
    // (401/403), so the privileged proxy performs the identical relation write.
    if (!/40[13]/.test(String(err?.message || ""))) throw err;
    const { wpAdminOps } = await import("@/services/woocommerce-api");
    const res: any = await wpAdminOps("set_relation", {
      relation_id: Number(REL_TASK_CALENDAR),
      parent_id: tid,
      child_ids: [eid],
      context: "child",
      store_items_type: "update",
    });
    if (!res?.ok) throw new Error(res?.error || "Could not link task to calendar event");
  }
}



/** Update an assignee's response status (pending/accepted/rejected) on REL 108 meta field `a55`. */
export async function updateAssigneeStatusWordPress(taskId: string, userId: string, status: "pending" | "accepted" | "rejected"): Promise<void> {
  const tid = normalizeWpObjectId(taskId);
  const uid = normalizeWpObjectId(userId);
  if (!tid || !uid) throw new Error("Invalid task or user ID");
  await wordpressFetch(`jet-rel/${REL_TASK_ASSIGNEE}`, {
    method: "POST",
    body: { parent_id: tid, child_id: uid, context: "child", store_items_type: "update", meta: { [ASSIGNEE_FIELD]: ASSIGNEE_STATUS_TO_CODE[status] } },
  });
  // The assignee's own linked schedule follows the answer: accepted → confirmed, rejected → cancelled, pending → tentative.
  const [eventIds, owned] = await Promise.all([
    fetchLinkedEventIds(tid),
    wordpressFetch<any[]>(`jet-rel/${R.userCalendarEvents}/children/${uid}`),
  ]);
  const ownedIds = new Set((Array.isArray(owned) ? owned : []).map((r: any) => String(normalizeWpObjectId(r?.child_object_id))));
  const mine = eventIds.filter((eid) => ownedIds.has(eid));
  if (mine.length) {
    const { updateCalendarEventWordPress } = await import("@/features/calendar/source.wordpress");
    const eventStatus = status === "accepted" ? "confirmed" : status === "rejected" ? "cancelled" : "tentative";
    await Promise.all(mine.map((eid) => updateCalendarEventWordPress(eid, { status: eventStatus as any })));
  }
}

// Re-export relation IDs for callers that need them
export { REL_TASK_COMMENT, REL_TASK_USERS, REL_TASK_PRIVATE_GROUPS, REL_TASK_CALENDAR, REL_TASK_ASSIGNEE, REL_TASK_CARED_ONE, REL_GROUP_TASK, CCT_SLUG };


/**
 * Sub-tasks — JetEngine Relation 253 (204. Care Task → 204. Care Task).
 * A shared task can bundle other tasks the same way the removed "job" did.
 */
export async function fetchSubTaskIdsWordPress(taskId: string): Promise<string[]> {
  const rels = await wordpressFetch<any[]>(`jet-rel/${R.careTaskSubTasks}/children/${normalizeWpObjectId(taskId)}`);
  return (Array.isArray(rels) ? rels : []).map((r: any) => String(r.child_object_id)).filter(Boolean);
}

export async function linkSubTaskWordPress(parentTaskId: string, childTaskId: string): Promise<void> {
  const pid = normalizeWpObjectId(parentTaskId), cid = normalizeWpObjectId(childTaskId);
  if (!pid || !cid) throw new Error("Invalid task ID");
  await wordpressFetch(`jet-rel/${R.careTaskSubTasks}`, {
    method: "POST",
    body: { parent_id: pid, child_id: cid, context: "child", store_items_type: "update" },
  });
}

export async function unlinkSubTaskWordPress(parentTaskId: string, childTaskId: string): Promise<void> {
  const pid = normalizeWpObjectId(parentTaskId), cid = normalizeWpObjectId(childTaskId);
  if (!pid || !cid) throw new Error("Invalid task ID");
  await wordpressFetch(`jet-rel/${R.careTaskSubTasks}`, {
    method: "POST",
    body: { parent_id: pid, child_id: cid, context: "child", store_items_type: "disconnect" },
  });
}
