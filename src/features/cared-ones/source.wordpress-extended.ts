import { wordpressFetch, wordpressCCTFetch } from "@/features/shared/wordpress-client";
import { fetchWPUser, fetchWPUserProfile } from "@/features/shared/wp-users";
import { getStoredWPUser } from "@/services/wp-auth";
import { T, R } from "@/integrations/wp-schema";
import { decodeRel72Meta } from "@/features/care-groups/rel-meta";
import { decodeRel219Status } from "./rel219-meta";
import { dedupeRead, fetchRelChildrenMap, fetchRelChildrenOf } from "@/features/shared/rel-batch";
import { readLinkedCCTRows } from "@/features/shared/cct-rows";
import { currentAppScope } from "@/features/shared/app-scope";
import {
  FC, EVENT_TYPE, STATUS_CONFIRMED, STATUS_CANCELLED,
  LOG_TYPE_AI as CAL_LOG_TYPE_AI, LOG_TYPE_HUMAN as CAL_LOG_TYPE_HUMAN,
  REL_SCHEDULE_ASSIGNEES, REL_SCHEDULE_NOTIFICATION_RECEIVERS, fetchSchedulePeople, setSchedulePeople,
  fetchCommonScheduleNotificationReceiverIds,
  scheduleTimeColumns, buildReminders, readReminderMinutes, toFrequencyCode, FREQ_EN,
  slotsFromRRule, frequencyFromRow, frequencyForSlots, normalizeSlots, occurrencesOn, localDay, dateOf, parseRRule, fetchEventsOfType,
  createEvent, updateEvent, deleteEvent, readEvent,
} from "@/features/schedules/calendar-schedule";


// ─── Relations (per data bible / live WP) ────────────────────
const REL_USER_CARED_ONE = R.userCaredOnes;
const REL_USER_CARED_ONE_CARD = R.caredOneInfoCards;    // user → cared_ones_informat (CCT 125)
const REL_CARED_CARD_EMERGENCY = R.infoCardEmergencyContacts;   // cared_ones_informat → emergency_contact
const REL_GROUP_MEMBER = R.careGroupMembers;            // care_group → users
// Checkin schedules live in the universal calendar (CCT 187, a60 = b56) since
// the 2026-09-04 bible; ownership is Relation 190, logs are Relation 191 → CCT 161.
const REL_CHECKIN_LOG = R.checkinScheduleLogs;   // 191 (187 → 161)
const REL_USER_CARE_TIP = R.caredOneCareTips;
const REL_USER_EMERGENCY_CONTACT = R.caredOneEmergencyContacts;
const REL_USER_CARE_NOTE = R.caredOneCareNotes;
const REL_USER_CARE_DOCUMENT = R.caredOneCareDocuments;
const REL_USER_CARE_PLAN = R.caredOneCarePlans;

// ─── Opaque field aliases (bible) ────────────────────────────
const F_LOGEVT = T.userLogEvent.f;          // 161 user's other log event
const F_NOTE = T.careNote.f;         // care_note
const F_TIP = T.careTip.f;          // care_tip
const F_PLAN = T.carePlan.f;         // care_plan
const F_EMG = T.emergencyContact.f;          // emergency_contact
const F_DOC = T.careDocument.f;          // care_document
const F_CARD = T.infoCard.f;        // cared_ones_informat

// Boolean radio codes used by JetEngine: b55=Yes, b56=No (across most CCTs)
const YES = "b55";
const NO = "b56";

function normalizeWpObjectId(value: string | number | null | undefined): number {
  return Number(String(value ?? "").replace(/^wp-/, ""));
}

function isYes(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === "string") {
    const v = value.toLowerCase();
    return v === "b55" || v === "yes" || v === "1" || v === "true";
  }
  return false;
}

function normalizeTimeSlot(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string") {
    if (!value.trim()) return [];
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {}
    return value.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return [];
}
function numOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** CCT 187 a96 checkbox shared by medicine and check-in schedules. */
function encodeCheckinLogType(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(list.map((v) => String(v).toLowerCase()))]
    .map((v) => v === "ai" || v === "b55" ? CAL_LOG_TYPE_AI : v === "human" || v === "b56" ? CAL_LOG_TYPE_HUMAN : "")
    .filter(Boolean);
}
function decodeCheckinLogType(value: unknown): string[] {
  let values: string[];
  if (Array.isArray(value)) values = value.map(String);
  else {
    const raw = String(value ?? "").trim();
    if (raw.startsWith("[")) {
      try { const parsed = JSON.parse(raw); values = Array.isArray(parsed) ? parsed.map(String) : [raw]; }
      catch { values = raw.split(",").map((v) => v.trim()); }
    } else values = raw.split(",").map((v) => v.trim());
  }
  return [
    ...(values.some((v) => [CAL_LOG_TYPE_AI, "AI", "ai"].includes(v)) ? ["ai"] : []),
    ...(values.some((v) => [CAL_LOG_TYPE_HUMAN, "Human", "human"].includes(v)) ? ["human"] : []),
  ];
}

function serializeTimeSlot(value: unknown): string {
  return normalizeTimeSlot(value).join(",");
}

async function fetchRelatedCctChildren(relationId: number, parentId: string, cctSlug: string): Promise<any[]> {
  const pid = normalizeWpObjectId(parentId);
  if (!pid) throw new Error(`Invalid parent ID for relation ${relationId}`);
  // Short-lived dedupe: sibling dashboard widgets asking for the same relation
  // within the same render pass share one round-trip instead of repeating it.
  return dedupeRead(`rel-children:${relationId}:${pid}:${cctSlug}`, async () => {
    const rels = await wordpressFetch<any[]>(`jet-rel/${relationId}/children/${pid}`);
    if (!Array.isArray(rels) || rels.length === 0) return [];
    const ids = rels
      .map((r: any) => String(normalizeWpObjectId(r?.child_object_id)))
      .filter((id) => /^\d+$/.test(id) && id !== "0");
    const rows = await readLinkedCCTRows(cctSlug, ids);
    const rowsById = new Map(
      rows.map((row) => [String(row?.id ?? row?._ID), row]),
    );
    // A relation row can outlive the CCT row it points at (JetEngine answers
    // `false` for a deleted item). Drop those instead of failing the whole list.
    return ids
      .map((id) => rowsById.get(id))
      .filter((row) => row && typeof row === "object");
  });

}

/**
 * Same as fetchRelatedCctChildren, but for relations with many children:
 * pulls the CCT collection in ONE request and indexes it locally instead of
 * issuing one GET per related row (which floods the proxy and thrashes React).
 */
async function fetchRelatedCctChildrenBulk(relationId: number, parentId: string, cctSlug: string): Promise<any[]> {
  const pid = normalizeWpObjectId(parentId);
  if (!pid) return [];
  return dedupeRead(`rel-children-bulk:${relationId}:${pid}:${cctSlug}`, async () => {
    const [rels, all] = await Promise.all([
      wordpressFetch<any[]>(`jet-rel/${relationId}/children/${pid}`),
      wordpressCCTFetch<any[]>(cctSlug),
    ]);
    if (!Array.isArray(rels) || rels.length === 0 || !Array.isArray(all)) return [];
    const wanted = new Set(rels.map((r: any) => String(r.child_object_id)));
    return all.filter((row: any) => wanted.has(String(row.id ?? row._ID)));
  });
}


/** Reads a real WP user (core fields) plus its extended-profile CCTs through
 *  the privileged `wp-admin-ops` proxy. The display name comes from the
 *  per-app column on CCT 151 (a556 ChallengeD / a557 CareCNC) — never from the
 *  shared WordPress user name. */
export async function fetchWPUserSafe(userId: number | string): Promise<any> {
  const u = await fetchWPUserProfile(userId);
  return { ...u, avatar_urls: { "96": u.avatar_url } };
}


async function linkRel(relId: number, parentId: number, childId: number, meta?: Record<string, any>) {
  if (!parentId || !childId) throw new Error(`Invalid object ID for relation ${relId}`);
  await wordpressFetch(`jet-rel/${relId}`, {
    method: "POST",
    body: {
      parent_id: parentId,
      child_id: childId,
      context: "child",
      store_items_type: "update",
      ...(meta ? { meta } : {}),
    },
  });
}

// ─── Cared Ones (Relation 219, Users → Users, many-to-many) ──
// Relation 219 carries one meta field per the dictionary: a58 "cared one
// invitation status" (accepted / pending / declined). A caregiver adding
// somebody writes "pending" — the other person decides, nobody is linked
// without saying yes.

export async function createUserCaredOneWordPress(caredOne: { caredOneId: string }): Promise<void> {
  const stored = getStoredWPUser();
  if (!stored?.user_id) throw new Error("Not authenticated");
  const childId = normalizeWpObjectId(caredOne.caredOneId);
  if (!childId) throw new Error("Invalid cared one user");
  // Nobody is their own cared one — a self link would hand the account a
  // second, confusing copy of itself in every list.
  if (String(childId) === String(normalizeWpObjectId(String(stored.user_id)))) {
    throw new Error("You cannot add yourself");
  }
  const { encodeRel219Meta } = await import("./rel219-meta");
  await linkRel(REL_USER_CARED_ONE, Number(stored.user_id), childId, encodeRel219Meta("pending"));

  // The other person must always learn that somebody asked to care for them and
  // that nothing is shared until they say yes. Best effort: a failed notice
  // never silently rolls back the request, it is reported by the caller instead.
  try {
    const { sendNotification } = await import("@/features/notifications/dispatch");
    const me = await fetchWPUserSafe(Number(stored.user_id));
    const myName = (me as any)?.full_name || (me as any)?.name || "Someone";
    await sendNotification({
      user_id: childId,
      type: "system",
      title: `${myName} asked to be listed as your caregiver`,
      message: `${myName} would like to be listed as the person caring for you. Nothing is shared until you agree. Open the people caring for you in Settings to accept or decline.`,
      action_url: "/settings",
    });
  } catch {
    /* the link stands; the notice is best effort */
  }
}

export async function deleteUserCaredOneWordPress(id: string): Promise<void> {
  const stored = getStoredWPUser();
  if (!stored?.user_id) throw new Error("Not authenticated");
  const childId = normalizeWpObjectId(id);
  if (!childId) throw new Error("Invalid cared one user");
  await wordpressFetch(`jet-rel/${REL_USER_CARED_ONE}`, {
    method: "POST",
    body: { parent_id: Number(stored.user_id), child_id: childId, context: "child", store_items_type: "disconnect" },
  });
}

export async function fetchGroupCaredOnesWordPress(groupId: string): Promise<any[]> {
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_GROUP_MEMBER}/children/${normalizeWpObjectId(groupId)}`);
  if (!Array.isArray(rels) || rels.length === 0) return [];
  const caredOneRels = rels.filter((r: any) => {
    const { memberRoles } = decodeRel72Meta(r?.meta);
    return memberRoles.includes("cared one");
  });
  const userIds = caredOneRels.map((r: any) => Number(r.child_object_id)).filter(Boolean);
  const caredOnes = await Promise.all(userIds.map(async (userId) => {
    const user = await fetchWPUserSafe(userId);
    // Name = this app's own column on CCT 151. Empty until the user sets it;
    // the UI renders initials/placeholder-free empty state, never a fake name.
    const fullName = user.full_name;
    return {
      id: `wp-${userId}`,
      user_id: `wp-${userId}`,
      name: fullName,
      full_name: fullName,
      relationship: null,
      avatar_url: user.avatar_urls?.["96"] || null,
      profile: {
        id: `wp-${userId}`,
        user_id: `wp-${userId}`,
        full_name: fullName,
        email: user.email || null,
        avatar_url: user.avatar_urls?.["96"] || null,
      },
      created_at: null,
    };
  }));
  return caredOnes;
}

// ─── Cared One Information Card (CCT 125) ───────────────────
// a55=name, a56=description, a57=card_name, a58=status(b55/b56/b57), a59=displays_location(b55/b56)
export async function fetchCaredOnesCardsWordPress(): Promise<any[]> {
  const stored = getStoredWPUser();
  if (!stored?.user_id) return [];
  const cards = await fetchRelatedCctChildren(REL_USER_CARED_ONE_CARD, String(stored.user_id), T.infoCard.slug);
  return cards.map((c: any) => ({
    id: String(c.id || c._ID),
    user_id: `wp-${stored.user_id}`,
    name: c[F_CARD.CARED_ONE_S_NAME] || c[F_CARD.CARED_ONE_S_INFORMATION_CARD_NAME] || null,
    description: c[F_CARD.CARED_ONE_S_DESCRIPTION] || null,
    card_name: c[F_CARD.CARED_ONE_S_INFORMATION_CARD_NAME] || null,
    status: c[F_CARD.STATUS] === "b57" ? "paused" : c[F_CARD.STATUS] === "b55" ? "draft" : "active",
    displays_location: c[F_CARD.DISPLAYS_LOCATION] || null,
    created_at: c.created_at,
  }));
}


export async function createCaredOnesCardWordPress(card: { name: string; description?: string | undefined; card_name?: string | undefined; status?: string | undefined }): Promise<void> {
  const stored = getStoredWPUser();
  if (!stored?.user_id) throw new Error("Not authenticated");
  const statusCode = card.status === "paused" ? "b57" : card.status === "draft" ? "b55" : "b56";
  const created = await wordpressCCTFetch<any>(T.infoCard.slug, {
    method: "POST",
    body: {
      [F_CARD.CARED_ONE_S_NAME]: card.name,
      [F_CARD.CARED_ONE_S_DESCRIPTION]: card.description || "",
      [F_CARD.CARED_ONE_S_INFORMATION_CARD_NAME]: card.card_name || card.name,
      [F_CARD.STATUS]: statusCode,
    },
  });
  const childId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  await linkRel(REL_USER_CARED_ONE_CARD, Number(stored.user_id), childId);
}

// ─── Check-in schedule — CCT 187 calendar event, a60 = b56 ────
// Owned through Relation 190 (parent = cared one). Recurrence lives only in the
// RFC 5545 columns (a57/a58, a66 RRULE, a68 EXDATES, a69 RDATES, a73 VALARM);
// a90 Custom data is never read or written.
export async function fetchCheckinsWordPress(caredOneId: string): Promise<any[]> {
  try {
    const items = await fetchEventsOfType(caredOneId, EVENT_TYPE.CHECKIN);
    return Promise.all(items.map(async (i: any) => {
      const slots = slotsFromRRule(i[FC.RRULE], i[FC.START_AT]);
      const parsedRule = parseRRule(i[FC.RRULE]);
      const freqCode = frequencyFromRow(i[FC.RRULE], false, slots);
      const id = String(i.id || i._ID);
      return {
        id,
        user_id: caredOneId,
        name: i[FC.TITLE] || "Daily Check-In",
        detail: i[FC.DESCRIPTION] || null,
        frequency: FREQ_EN[freqCode],
        frequency_code: freqCode,
        repeat_interval: parsedRule?.interval ?? 1,
        repeat_weekdays: parsedRule?.byday ?? [],
        time_slot: slots,
        recurrence: { startAt: i[FC.START_AT], rrule: i[FC.RRULE], exdates: i[FC.EXDATES], rdates: i[FC.RDATES] },
        today_slots: occurrencesOn(localDay(), { startAt: i[FC.START_AT], rrule: i[FC.RRULE], exdates: i[FC.EXDATES], rdates: i[FC.RDATES] }),
        start_date: dateOf(i[FC.START_AT]),
        end_date: parseRRule(i[FC.RRULE])?.until ?? null,
        is_active: String(i[FC.STATUS] || STATUS_CONFIRMED) !== STATUS_CANCELLED,
        reminder_time_before: readReminderMinutes(i[FC.REMINDERS]),
        time_to_send_to_caregiver: numOrNull(i[FC.MEDICINE_CHECKIN_TO_REMIND_CAREGIVER_TIME_AFTER_MISSING]),
        check_in_type: decodeCheckinLogType(i[FC.CHECKIN_LOG_TYPE]),
        created_at: i.cct_created || i.created_at,
      };
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

/** Assigned check-in persons — JetEngine Relation 262. */
export async function fetchCheckinAssigneeIdsWordPress(checkinId: string): Promise<string[]> {
  return fetchSchedulePeople(REL_SCHEDULE_ASSIGNEES, checkinId);
}

/** Check-in notification receivers — JetEngine Relation 260. */
export async function fetchCheckinReceiverIdsWordPress(checkinId: string): Promise<string[]> {
  return fetchSchedulePeople(REL_SCHEDULE_NOTIFICATION_RECEIVERS, checkinId);
}

/** Accepted caregivers connected to the cared one through Relation 219. */
export async function fetchCaredOneCaregiversWordPress(caredOneId: string): Promise<Array<{ id: string; name: string }>> {
  const personId = normalizeWpObjectId(caredOneId);
  if (!personId) return [];
  const rels = await wordpressFetch<any[]>(`jet-rel/${REL_USER_CARED_ONE}/parents/${personId}`);
  const ids = [...new Set((Array.isArray(rels) ? rels : [])
    .filter((r: any) => decodeRel219Status(r?.meta) === "accepted")
    .map((r: any) => normalizeWpObjectId(r?.parent_object_id ?? r?.parent_id))
    .filter((id: number) => id > 0))];
  return Promise.all(ids.map(async (id) => {
    const user = await fetchWPUserSafe(id);
    return { id: String(id), name: String(user.full_name || user.name || id) };
  }));
}

export function setCheckinAssigneesWordPress(checkinId: string, userIds: Array<string | number>) {
  return setSchedulePeople(REL_SCHEDULE_ASSIGNEES, checkinId, userIds);
}
export async function createCheckinWordPress(checkin: { user_id: string; name: string; detail?: string | undefined; frequency?: string | undefined; repeat_interval?: number | undefined; repeat_weekdays?: string[] | undefined; time_slot?: string[] | undefined; start_date?: string | undefined; end_date?: string | undefined; reminder_time_before?: number | undefined; time_to_send_to_caregiver?: number | undefined; check_in_type?: string[] | undefined; assignee_ids?: Array<string | number> | undefined }): Promise<void> {
  const receiverIds = await fetchCommonScheduleNotificationReceiverIds(
    (await fetchEventsOfType(checkin.user_id, EVENT_TYPE.CHECKIN)).map((row: any) => String(row.id || row._ID)),
  );
  const slots = normalizeSlots(checkin.time_slot || ["08:00"]);
  const freq = frequencyForSlots(toFrequencyCode(checkin.frequency), slots);
  const newId = await createEvent({
    [FC.TITLE]: checkin.name,
    [FC.DESCRIPTION]: checkin.detail || "",
    [FC.CUSTOM_EVENT_TYPE]: EVENT_TYPE.CHECKIN,
    ...scheduleTimeColumns(freq, slots, checkin.start_date || localDay(), checkin.end_date, checkin.repeat_interval, checkin.repeat_weekdays),
    [FC.STATUS]: STATUS_CONFIRMED,
    [FC.REMINDERS]: buildReminders(checkin.reminder_time_before),
    [FC.CHECKIN_LOG_TYPE]: encodeCheckinLogType(checkin.check_in_type),
    [FC.MEDICINE_CHECKIN_TO_REMIND_CAREGIVER_TIME_AFTER_MISSING]: checkin.time_to_send_to_caregiver != null ? String(checkin.time_to_send_to_caregiver) : "",
  }, checkin.user_id);
  if (checkin.assignee_ids?.length) await setCheckinAssigneesWordPress(String(newId), checkin.assignee_ids);
  if (receiverIds.length) await setSchedulePeople(REL_SCHEDULE_NOTIFICATION_RECEIVERS, String(newId), receiverIds);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("care-schedule-updated"));
}

export async function updateCheckinWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const body: Record<string, any> = {};
  if (updates["name"] !== undefined) body[FC.TITLE] = updates["name"];
  if (updates["detail"] !== undefined) body[FC.DESCRIPTION] = updates["detail"];
  if (updates["is_active"] !== undefined) body[FC.STATUS] = updates["is_active"] ? STATUS_CONFIRMED : STATUS_CANCELLED;
  if (updates["reminder_time_before"] !== undefined) body[FC.REMINDERS] = buildReminders(updates["reminder_time_before"]);
  if (updates["time_to_send_to_caregiver"] !== undefined) {
    body[FC.MEDICINE_CHECKIN_TO_REMIND_CAREGIVER_TIME_AFTER_MISSING] =
      updates["time_to_send_to_caregiver"] != null ? String(updates["time_to_send_to_caregiver"]) : "";
  }
  if (updates["check_in_type"] !== undefined) body[FC.CHECKIN_LOG_TYPE] = encodeCheckinLogType(updates["check_in_type"]);
  else if (updates["checked_by_ai"] !== undefined) {
    body[FC.CHECKIN_LOG_TYPE] = [updates["checked_by_ai"] ? CAL_LOG_TYPE_AI : CAL_LOG_TYPE_HUMAN];
  }

  if (["frequency", "time_slot", "start_date", "end_date", "repeat_interval", "repeat_weekdays"].some((k) => updates[k] !== undefined)) {
    const row = await readEvent(id);
    const curSlots = slotsFromRRule(row?.[FC.RRULE], row?.[FC.START_AT]);
    const slots = normalizeSlots(updates["time_slot"] !== undefined ? updates["time_slot"] : curSlots);
    const freq = frequencyForSlots(
      updates["frequency"] !== undefined ? toFrequencyCode(updates["frequency"]) : frequencyFromRow(row?.[FC.RRULE], false, curSlots),
      slots);
    Object.assign(body, scheduleTimeColumns(freq, slots,
      updates["start_date"] || dateOf(row?.[FC.START_AT]) || localDay(),
      updates["end_date"] !== undefined ? updates["end_date"] : parseRRule(row?.[FC.RRULE])?.until ?? null,
      updates["repeat_interval"] ?? parseRRule(row?.[FC.RRULE])?.interval ?? 1,
      updates["repeat_weekdays"] ?? parseRRule(row?.[FC.RRULE])?.byday ?? []));
  }

  await updateEvent(id, body);
  if (updates["assignee_ids"] !== undefined) await setCheckinAssigneesWordPress(id, updates["assignee_ids"] || []);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("care-schedule-updated"));
}

export async function deleteCheckinWordPress(id: string): Promise<void> {
  await deleteEvent(id);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("care-schedule-updated"));
}

// ─── Check-in log — CCT 161 user's other log event ────────────
// a96 status, a84 note, a88 scheduled time, a100 app; Relation 191 → plan and
// Relation 173 → cared one. a98 is read only for older records.
const CHK_STATUS_CODE: Record<string, string> = { checked: "b55", skipped: "b56", missed: "b57" };
const CHK_STATUS_LABEL: Record<string, string> = { b55: "checked", b56: "skipped", b57: "missed" };

export async function fetchCheckinLogsWordPress(caredOneId: string): Promise<any[]> {
  try {
    const checkins = await fetchCheckinsWordPress(caredOneId);
    const nestedLogs = await Promise.all(checkins.map(async (checkin: any) => {
      try {
        const pid = String(normalizeWpObjectId(checkin.id));
        // Only this check-in's own logs: its REL191 children, then those rows in one IN read.
        const childIds = (await fetchRelChildrenOf(REL_CHECKIN_LOG, pid)).map((c) => c.childId);
        if (!childIds.length) return [];
        const items = await readLinkedCCTRows(T.userLogEvent.slug, childIds);
        const logs = await Promise.all(items.map(async (item: any) => {
          const app = String(item?.[F_LOGEVT.FOR_APP] ?? "").trim().toLowerCase();
          if (app && app !== currentAppScope()) return null;
          const childId = String(item.id ?? item._ID);
          try {
            const statusCode = String(item[F_LOGEVT.CHECK_TYPE] || "b55");
            return {
              id: String(item.id || item._ID || childId),
              checkin_id: String(checkin.id),
              status: CHK_STATUS_LABEL[statusCode] || "checked",
              note: item[F_LOGEVT.DOSE_EVENT_NOTE] || item[F_LOGEVT.LOG_CHECKIN_NOTE] || null,
              scheduled_date: item[F_LOGEVT.SCHEDULED_DATE] || null,
              checked_by_ai: isYes(item[F_LOGEVT.CHECKED_BY_AI]),
              created_at: item[F_LOGEVT.LOG_EVENT_TIME] || item.cct_created || item.created_at,
            };
          } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
        }));
        return logs.filter(Boolean);
      } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
    }));
    return nestedLogs.flat().sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}


export async function fetchTodayCheckinLogsWordPress(caredOneId: string): Promise<any[]> {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const logs = await fetchCheckinLogsWordPress(caredOneId);
  const day = localDay();
  return logs.filter((log: any) => {
    const scheduledDay = dateOf(log.scheduled_date);
    return scheduledDay ? scheduledDay === day : log.created_at && new Date(log.created_at) >= today;
  });
}

export async function logCheckinWordPress(log: { medicine_id?: string | undefined; checkin_id?: string | undefined; status?: "checked" | "skipped" | "missed" | undefined; note?: string | undefined; scheduled_date?: string | undefined; checked_by_ai?: boolean | undefined; cared_one_id: string; checkin_name?: string | undefined }): Promise<void> {
  const statusCode = CHK_STATUS_CODE[log.status || "checked"] || "b55";
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
  const result = await wordpressCCTFetch<any>(T.userLogEvent.slug, {
    method: "POST",
    body: {
      [F_LOGEVT.LOG_EVENT_NAME]: "Check-in",
      [F_LOGEVT.CHECK_TYPE]: statusCode,
      [F_LOGEVT.DOSE_EVENT_NOTE]: log.note || "",
      [F_LOGEVT.SCHEDULED_DATE]: log.scheduled_date || stamp,
      [F_LOGEVT.CHECKED_BY_AI]: log.checked_by_ai ? "b55" : "b56",
      [F_LOGEVT.LOG_EVENT_TIME]: stamp,
      [F_LOGEVT.FOR_APP]: currentAppScope(),
    },
  });
  const newLogId = normalizeWpObjectId(result?.item_id || result?._ID || result?.id);
  const parentId = normalizeWpObjectId(log.checkin_id || log.medicine_id);
  if (!newLogId || !parentId || !normalizeWpObjectId(log.cared_one_id)) throw new Error("The check-in log is missing its plan or cared one");
  // Relation 191 attaches the log to its CCT 187 check-in schedule; Relation 173
  // attaches it to the cared one whose log event it is.
  await linkRel(REL_CHECKIN_LOG, parentId, newLogId);
  await linkRel(R.userLogEvents, normalizeWpObjectId(log.cared_one_id), newLogId);

  // Notify the check-in's configured receivers (Relation 260). Non-blocking;
  // the tap-through target is a plain route in action_url, so no extra
  // notification↔check-in relation is required.
  try {
    const checkinId = String(log.checkin_id || log.medicine_id || "");
    if (checkinId) {
      const receivers = await fetchCheckinReceiverIdsWordPress(checkinId).catch(() => [] as string[]);
      const { notifyCheckIn } = await import("@/features/notifications/notify-events");
      await notifyCheckIn(
        [...new Set([...receivers.map(String), String(log.cared_one_id || "")].filter(Boolean))],
        String(log.cared_one_id || ""),
        log.checkin_name || "Check-in",
        (log.status || "checked"),
      );
    }
  } catch { /* notifications never block a saved log */ }
}

// ─── Medicine schedules & logs ───────────────────────────────
// CCT 187 calendar event (a60 = b55) + CCT 161 (Apple-shaped dose log, a57 = b69).
// Relation 190 links the cared one to the schedule; Relation 191 links logs.
export {
  fetchMedicinesWordPress, createMedicineWordPress, updateMedicineWordPress,
  deleteMedicineWordPress, fetchMedicineLogsWordPress, fetchTodayMedicineLogsWordPress, fetchAllMedicineLogsWordPress,
  logMedicineWordPress,
} from "@/features/medicine/source.medicine";

// ─── Care Tip (CCT 209) ──────────────────────────────────────
// a55=title, a56=content, a57=category (b55=tip, b56=avoid), a58=is_pinned (b55/b56)
const TIP_CATEGORY_CODE: Record<string, string> = { tip: "b55", avoid: "b56" };
const TIP_CATEGORY_LABEL: Record<string, string> = { b55: "tip", b56: "avoid" };

export async function fetchCareTipsWordPress(caredOneId: string): Promise<any[]> {
  try {
    const tips = await fetchRelatedCctChildren(REL_USER_CARE_TIP, caredOneId, T.careTip.slug);
    return tips.map((t: any) => ({
      id: String(t.id || t._ID),
      user_id: caredOneId,
      title: t[F_TIP.TITLE] || null,
      content: t[F_TIP.CONTENT] || null,
      category: TIP_CATEGORY_LABEL[String(t[F_TIP.CATEGORY] || "")] || t[F_TIP.CATEGORY] || null,
      is_pinned: isYes(t[F_TIP.IS_PINNED]),
      is_important: isYes(t[F_TIP.IS_PINNED]),
      created_at: t.created_at,
      updated_at: t.updated_at || t.created_at,
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createCareTipWordPress(tip: { user_id: string; title?: string | undefined; content: string; category?: string | undefined; is_pinned?: boolean | undefined }): Promise<number> {
  const created = await wordpressCCTFetch<any>(T.careTip.slug, {
    method: "POST",
    body: {
      [F_TIP.TITLE]: tip.title || tip.content.substring(0, 50),
      [F_TIP.CONTENT]: tip.content,
      [F_TIP.CATEGORY]: TIP_CATEGORY_CODE[tip.category || "tip"] || "b55",
      [F_TIP.IS_PINNED]: tip.is_pinned ? YES : NO,
    },
  });
  const newId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  await linkRel(REL_USER_CARE_TIP, normalizeWpObjectId(tip.user_id), newId);
  return newId;
}

export async function updateCareTipWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const body: Record<string, any> = {};
  if (updates["title"] !== undefined) body[F_TIP.TITLE] = updates["title"];
  if (updates["content"] !== undefined) body[F_TIP.CONTENT] = updates["content"];
  if (updates["category"] !== undefined) body[F_TIP.CATEGORY] = TIP_CATEGORY_CODE[updates["category"]] || updates["category"];
  const pinned = updates["is_pinned"] ?? updates["is_important"];
  if (pinned !== undefined) body[F_TIP.IS_PINNED] = pinned ? YES : NO;
  await wordpressCCTFetch(T.careTip.slug, { id, method: "PUT", body });
}

export async function deleteCareTipWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.careTip.slug, { id, method: "DELETE" });
}

// ─── Care Plan (CCT 20) ──────────────────────────────────────
export async function fetchCarePlansWordPress(caredOneId: string): Promise<any[]> {
  try {
    const plans = await fetchRelatedCctChildren(REL_USER_CARE_PLAN, caredOneId, T.carePlan.slug);
    return plans.map((p: any) => ({
      id: String(p.id || p._ID),
      user_id: caredOneId,
      title: p[F_PLAN.TITLE] || null,
      content: p[F_PLAN.CONTENT] || null,
      description: p[F_PLAN.CONTENT] || null,
      is_pinned: isYes(p[F_PLAN.IS_PINNED]),
      status: "active",
      created_at: p.created_at,
      updated_at: p.updated_at,
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createCarePlanWordPress(plan: { user_id: string; title: string; description?: string | undefined; content?: string | undefined; is_pinned?: boolean | undefined }): Promise<void> {
  const created = await wordpressCCTFetch<any>(T.carePlan.slug, {
    method: "POST",
    body: {
      [F_PLAN.TITLE]: plan.title,
      [F_PLAN.CONTENT]: plan.content || plan.description || "",
      [F_PLAN.IS_PINNED]: plan.is_pinned ? YES : NO,
    },
  });
  const newId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  await linkRel(REL_USER_CARE_PLAN, normalizeWpObjectId(plan.user_id), newId);
}

export async function updateCarePlanWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const body: Record<string, any> = {};
  if (updates["title"] !== undefined) body[F_PLAN.TITLE] = updates["title"];
  if (updates["content"] !== undefined || updates["description"] !== undefined) body[F_PLAN.CONTENT] = updates["content"] ?? updates["description"];
  if (updates["is_pinned"] !== undefined) body[F_PLAN.IS_PINNED] = updates["is_pinned"] ? YES : NO;
  await wordpressCCTFetch(T.carePlan.slug, { id, method: "PUT", body });
}

export async function deleteCarePlanWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.carePlan.slug, { id, method: "DELETE" });
}

// ─── Care Note (CCT 22) ──────────────────────────────────────
export async function fetchCareNotesWordPress(caredOneId: string): Promise<any[]> {
  try {
    const notes = await fetchRelatedCctChildren(REL_USER_CARE_NOTE, caredOneId, T.careNote.slug);
    return notes.map((n: any) => ({
      id: String(n.id || n._ID),
      user_id: caredOneId,
      title: n[F_NOTE.TITLE] || null,
      content: n[F_NOTE.CONTENT] || null,
      author_id: n.author_id || null,
      created_at: n.created_at,
      updated_at: n.updated_at || n.created_at,
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createCareNoteWordPress(note: { user_id: string; title?: string | undefined; content: string }): Promise<void> {
  const created = await wordpressCCTFetch<any>(T.careNote.slug, {
    method: "POST",
    body: {
      [F_NOTE.TITLE]: note.title || note.content.substring(0, 50),
      [F_NOTE.CONTENT]: note.content,
    },
  });
  const newId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  await linkRel(REL_USER_CARE_NOTE, normalizeWpObjectId(note.user_id), newId);
}

export async function updateCareNoteWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const body: Record<string, any> = {};
  if (updates["title"] !== undefined) body[F_NOTE.TITLE] = updates["title"];
  if (updates["content"] !== undefined) body[F_NOTE.CONTENT] = updates["content"];
  await wordpressCCTFetch(T.careNote.slug, { id, method: "PUT", body });
}

export async function deleteCareNoteWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.careNote.slug, { id, method: "DELETE" });
}

// ─── Emergency Contacts (CCT 211) ────────────────────────────
// a55=name, a56=detail, a57=phone, a58=address, a59=relationship, a60=note
export async function fetchEmergencyContactsWordPress(caredOneId: string): Promise<any[]> {
  try {
    const contacts = await fetchRelatedCctChildren(REL_USER_EMERGENCY_CONTACT, caredOneId, T.emergencyContact.slug);
    return contacts.map((c: any) => ({
      id: String(c.id || c._ID),
      user_id: caredOneId,
      name: c[F_EMG.NAME] || null,
      phone: c[F_EMG.PHONE] || null,
      address: c[F_EMG.ADDRESS] || null,
      content: c[F_EMG.DETAIL] || null,
      relationship: c[F_EMG.RELATIONSHIP] || null,
      note: c[F_EMG.NOTE] || null,
      created_at: c.created_at,
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createEmergencyContactWordPress(contact: { user_id: string; name: string; phone?: string | undefined; address?: string | undefined; relationship?: string | undefined; note?: string | undefined; content?: string | undefined }): Promise<void> {
  const created = await wordpressCCTFetch<any>(T.emergencyContact.slug, {
    method: "POST",
    body: {
      [F_EMG.NAME]: contact.name,
      [F_EMG.PHONE]: contact.phone || "",
      [F_EMG.ADDRESS]: contact.address || "",
      [F_EMG.RELATIONSHIP]: contact.relationship || "",
      [F_EMG.DETAIL]: contact.content || "",
      [F_EMG.NOTE]: contact.note || "",
    },
  });
  const newId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  await linkRel(REL_USER_EMERGENCY_CONTACT, normalizeWpObjectId(contact.user_id), newId);
}


export async function updateEmergencyContactWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const body: Record<string, any> = {};
  if (updates["name"] !== undefined) body[F_EMG.NAME] = updates["name"];
  if (updates["phone"] !== undefined) body[F_EMG.PHONE] = updates["phone"];
  if (updates["address"] !== undefined) body[F_EMG.ADDRESS] = updates["address"];
  if (updates["relationship"] !== undefined) body[F_EMG.RELATIONSHIP] = updates["relationship"];
  if (updates["content"] !== undefined) body[F_EMG.DETAIL] = updates["content"];
  if (updates["note"] !== undefined) body[F_EMG.NOTE] = updates["note"];
  await wordpressCCTFetch(T.emergencyContact.slug, { id, method: "PUT", body });
}

export async function deleteEmergencyContactWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.emergencyContact.slug, { id, method: "DELETE" });
}

// ─── Cared One Documents (CCT 212) ───────────────────────────
// Attachments live in the CCT's Gallery field (F_DOC.ATTACHMENTS): a
// comma-separated list of WP media IDs, so one document record can carry
// several files (PDF / TXT / images).
export async function fetchCaredOneDocumentsWordPress(caredOneId: string): Promise<any[]> {
  try {
    const docs = await fetchRelatedCctChildren(REL_USER_CARE_DOCUMENT, caredOneId, T.careDocument.slug);
    const { resolveWPMedia, parseMediaIds } = await import("@/lib/wp-media");
    return await Promise.all(docs.map(async (d: any) => {
      const rawIds = d[F_DOC.ATTACHMENTS];
      const attachments = await resolveWPMedia(rawIds);
      return {
        id: String(d.id || d._ID),
        user_id: caredOneId,
        title: d[F_DOC.NAME] || null,
        name: d[F_DOC.NAME] || null,
        description: d[F_DOC.CONTENT] || null,
        content: d[F_DOC.CONTENT] || null,
        attachment_ids: parseMediaIds(rawIds),
        attachments,
        created_at: d.created_at,
        updated_at: d.updated_at || d.created_at,
      };
    }));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createCaredOneDocumentWordPress(doc: { user_id: string; title: string; description?: string | undefined; attachment_ids?: Array<number | string> | undefined }): Promise<void> {
  const { serializeMediaIds } = await import("@/lib/wp-media");
  const created = await wordpressCCTFetch<any>(T.careDocument.slug, {
    method: "POST",
    body: {
      [F_DOC.NAME]: doc.title,
      [F_DOC.CONTENT]: doc.description || "",
      [F_DOC.ATTACHMENTS]: serializeMediaIds(doc.attachment_ids || []),
    },
  });
  const newId = normalizeWpObjectId(created?.item_id || created?._ID || created?.id);
  await linkRel(REL_USER_CARE_DOCUMENT, normalizeWpObjectId(doc.user_id), newId);
}


export async function updateCaredOneDocumentWordPress(id: string, updates: Record<string, any>): Promise<void> {
  const body: Record<string, any> = {};
  if (updates["title"] !== undefined) body[F_DOC.NAME] = updates["title"];
  if (updates["name"] !== undefined) body[F_DOC.NAME] = updates["name"];
  if (updates["description"] !== undefined) body[F_DOC.CONTENT] = updates["description"];
  if (updates["content"] !== undefined) body[F_DOC.CONTENT] = updates["content"];
  if (updates["attachment_ids"] !== undefined) {
    const { serializeMediaIds } = await import("@/lib/wp-media");
    body[F_DOC.ATTACHMENTS] = serializeMediaIds(updates["attachment_ids"] || []);
  }
  await wordpressCCTFetch(T.careDocument.slug, { id, method: "PUT", body });
}

export async function deleteCaredOneDocumentWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.careDocument.slug, { id, method: "DELETE" });
}


// ─── Dementia Stage ─────────────────────────────────────────
// ─── Visit Log → the check-in system ───
// A visit is a check-in log entry (user log event CCT 161) hanging off the
// cared one's check-in schedule (universal calendar CCT 187) through the
// JetEngine relations already used by check-ins. No extra table, no extra fields.
const VISIT_SCHEDULE_NAME = "Visit log";

async function findVisitSchedule(caredOneId: string): Promise<any | null> {
  const list = await fetchCheckinsWordPress(caredOneId);
  return list.find((c: any) => String(c.name) === VISIT_SCHEDULE_NAME) || null;
}

async function getOrCreateVisitSchedule(caredOneId: string): Promise<any> {
  const existing = await findVisitSchedule(caredOneId);
  if (existing) return existing;
  await createCheckinWordPress({
    user_id: caredOneId,
    name: VISIT_SCHEDULE_NAME,
    detail: "Visits logged by the care circle",
    frequency: "As it happens",
    time_slot: [],
  });
  const created = await findVisitSchedule(caredOneId);
  if (!created) throw new Error("Could not open the visit log");
  return created;
}

export async function fetchVisitLogWordPress(caredOneId: string): Promise<any[]> {
  try {
    const schedule = await findVisitSchedule(caredOneId);
    if (!schedule) return [];
    const logs = await fetchCheckinLogsWordPress(caredOneId);
    return logs
      .filter((l: any) => String(l.checkin_id) === String(schedule.id))
      .map((l: any) => ({
        id: String(l.id),
        user_id: caredOneId,
        description: l.note || null,
        visited_at: l.created_at || null,
        created_at: l.created_at || null,
      }))
      .sort((a: any, b: any) => String(b.visited_at || "").localeCompare(String(a.visited_at || "")));
  } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

export async function createVisitLogWordPress(visit: {
  user_id: string; description?: string | undefined;
}): Promise<void> {
  const schedule = await getOrCreateVisitSchedule(visit.user_id);
  await logCheckinWordPress({
    checkin_id: String(schedule.id),
    cared_one_id: visit.user_id,
    status: "checked",
    note: visit.description || "",
    scheduled_date: new Date().toISOString(),
    checked_by_ai: false,
  });
}

export async function deleteVisitLogWordPress(id: string): Promise<void> {
  await wordpressCCTFetch(T.userLogEvent.slug, { id, method: "DELETE" });
}

