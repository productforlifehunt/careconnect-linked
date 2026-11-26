import { describe, it, expect } from "vitest";
import { applyLinkedSchedule, taskOccursOn } from "./linked-schedule";

const own = { id: "1", task_date: "2026-11-20", start_time: "08:00", end_time: "09:00" };

describe("care task time source", () => {
  it("linked schedule's date and times win over the task's own", () => {
    const t = applyLinkedSchedule(own, { eventIds: ["9"], row: { a57: "2026-12-01 14:30:00", a58: "2026-12-01 15:00:00", a66: "" } });
    expect([t.task_date, t.start_time, t.end_time]).toEqual(["2026-12-01", "14:30", "15:00"]);
  });
  it("without a linked schedule the task's own date is used", () => {
    const t = applyLinkedSchedule(own, undefined);
    expect(taskOccursOn(t, "2026-11-20")).toBe(true);
    expect(taskOccursOn(t, "2026-11-21")).toBe(false);
  });
  it("linked schedule's repeat rule decides which days the task appears", () => {
    const t = applyLinkedSchedule(own, { eventIds: ["9"], row: { a57: "2026-12-01 09:00:00", a58: "2026-12-01 09:00:00", a66: "FREQ=DAILY;INTERVAL=2" } });
    expect(taskOccursOn(t, "2026-12-03")).toBe(true);
    expect(taskOccursOn(t, "2026-12-02")).toBe(false);
  });
});
