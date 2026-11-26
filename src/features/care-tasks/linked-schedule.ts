/**
 * Care task ↔ CCT 187 schedule via REL 263 (204 Care Task → 187 calendar event).
 * When a task has a linked schedule, the schedule's a57 start, a58 end and
 * a66/a68/a69 recurrence are the task's time; the task's own a61/a62/a63 stay
 * empty. A task without a linked schedule keeps its own a61/a62/a63.
 */
import { wordpressFetch } from "@/features/shared/wordpress-client";
import { readLinkedCCTRows } from "@/features/shared/cct-rows";
import { T, R } from "@/integrations/wp-schema";
import { dateOf, timeOf, occurrencesOn } from "@/features/schedules/recurrence";

const REL_TASK_CALENDAR = R.careTaskCalendarEvents;
const EVENT_SLUG = T.calendarEvent.slug;
const num = (v: unknown) => Number(String(v ?? "").replace(/^wp-/, ""));

export interface LinkedSchedule { eventIds: string[]; row: any }

export async function fetchLinkedEventIds(taskId: string | number): Promise<string[]> {
  const rows = await wordpressFetch<any[]>(`jet-rel/${REL_TASK_CALENDAR}/children/${num(taskId)}`);
  return (Array.isArray(rows) ? rows : []).map((r) => String(num(r?.child_object_id))).filter((id) => id !== "0");
}

export async function fetchLinkedSchedulesByTaskId(taskIds: string[]): Promise<Map<string, LinkedSchedule>> {
  const links = await Promise.all(taskIds.map(async (taskId) => ({ taskId: String(num(taskId)), eventIds: await fetchLinkedEventIds(taskId).catch(() => []) })));
  const allIds = [...new Set(links.flatMap((l) => l.eventIds))];
  const rows = allIds.length ? await readLinkedCCTRows(EVENT_SLUG, allIds) : [];
  const byId = new Map(rows.filter(Boolean).map((r: any) => [String(num(r.id ?? r._ID)), r]));
  const out = new Map<string, LinkedSchedule>();
  for (const { taskId, eventIds } of links) {
    const row = eventIds.map((id) => byId.get(id)).find(Boolean);
    if (row) out.set(taskId, { eventIds, row });
  }
  return out;
}

/** Overlay the linked schedule's date, times and recurrence onto a mapped task. */
export function applyLinkedSchedule<Tk extends Record<string, any>>(task: Tk, link: LinkedSchedule | undefined): Tk {
  if (!link) return { ...task, schedule_linked: false };
  const r = link.row;
  const date = dateOf(r.a57);
  return {
    ...task,
    schedule_linked: true,
    schedule_event_ids: link.eventIds,
    task_date: date,
    due_date: date,
    start_time: timeOf(r.a57),
    end_time: timeOf(r.a58),
    schedule_start_at: r.a57 || "",
    schedule_rrule: r.a66 || "",
    schedule_exdates: r.a68 || "",
    schedule_rdates: r.a69 || "",
  };
}

/** Whether a task happens on `day` (YYYY-MM-DD): linked schedule rules first, else the task's own date. */
export function taskOccursOn(task: any, day: string): boolean {
  if (task?.schedule_linked && task.schedule_rrule) {
    return occurrencesOn(day, { startAt: task.schedule_start_at, rrule: task.schedule_rrule, exdates: task.schedule_exdates, rdates: task.schedule_rdates }).length > 0;
  }
  const raw = task?.task_date || task?.due_date;
  return !!raw && String(raw).slice(0, 10) === day;
}
