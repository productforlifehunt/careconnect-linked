import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { localDay } from "@/features/schedules/recurrence";
import { taskOccursOn } from "@/features/care-tasks/linked-schedule";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pill, ClipboardCheck, CheckSquare, Clock, CalendarDays, Loader2 } from "lucide-react";
import { useMedicines, useCareTasks, useAssignedCareTaskIds, useCheckins, useTodayCheckinLogs, useTodayMedicineLogs, useBookings } from "@/features/dashboard/use-dashboard-data";
import { useMemo } from "react";
import { findDoseLog } from "@/features/medicine/dose-slot";
import { useTranslation } from "react-i18next";
import { getStoredWPUser } from "@/services/wp-auth";
import { useNavigate } from "@/lib/router-compat";
import { useSite } from "@/contexts/SiteContext";

interface DailyTimelineProps {
  caredOneId: string;
  caredOneName: string;
}

interface TimelineItem {
  time: string;
  sortTime: number;
  label: string;
  type: "medicine" | "task" | "checkin" | "booking";
  status: "done" | "pending" | "missed";
  icon: typeof Pill;
}

export function DailyTimeline({ caredOneId, caredOneName }: DailyTimelineProps) {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");
  const navigate = useNavigate();
  const site = useSite();
  const personId = String(caredOneId).replace(/^wp-/, "");
  const shownName = caredOneName || (isZh ? "被护理者" : site.caredOneSingular);
  const targetFor = (type: TimelineItem["type"]) =>
    type === "booking" ? "/bookings" : `/cared-ones/${personId}/${type === "medicine" ? "medicine" : type === "checkin" ? "checkin" : "tasks"}`;
  const medicinesQuery = useMedicines(caredOneId);
  const todayLogsQuery = useTodayMedicineLogs(caredOneId);
  const tasksQuery = useCareTasks(undefined, true, false, {
    caredOneOnly: true,
    includeAssignmentStatus: false,
  });
  const assignedCareTaskIdsQuery = useAssignedCareTaskIds();
  const checkinsQuery = useCheckins(caredOneId);
  const todayCheckinLogsQuery = useTodayCheckinLogs(caredOneId);
  const bookingsQuery = useBookings();
  const medicines = medicinesQuery.data;
  const todayLogs = todayLogsQuery.data;
  const tasks = tasksQuery.data;
  const assignedCareTaskIds = assignedCareTaskIdsQuery.data;
  const checkins = checkinsQuery.data;
  const todayCheckinLogs = todayCheckinLogsQuery.data;
  const bookings = bookingsQuery.data;
  const timelineQueries = [
    medicinesQuery,
    todayLogsQuery,
    tasksQuery,
    assignedCareTaskIdsQuery,
    checkinsQuery,
    todayCheckinLogsQuery,
    bookingsQuery,
  ];
  const timelineLoading = timelineQueries.some(
    (query) => query.isLoading || (query.isFetching && (query.data?.length ?? 0) === 0),
  );
  const timelineError = timelineQueries.some((query) => !!query.error);
  const retryTimeline = () => {
    void Promise.all(timelineQueries.map((query) => query.refetch()));
  };

  const today = new Date().toDateString();


  const timelineItems = useMemo(() => {
    const items: TimelineItem[] = [];

    // Add medicine time slots
    (medicines || []).forEach((med: any) => {
      const statusAt = (slot?: string) => {
        const medLog = findDoseLog(todayLogs || [], med.id, slot);
        return medLog?.status === "taken" ? "done" : medLog?.status === "skipped" ? "missed" : "pending";
      };
      const medStatus = statusAt();
      const slots: string[] = med.frequency_code === "as_needed" ? [] : (med.today_slots || []);
      if (med.frequency_code !== "as_needed" && slots.length === 0) return;
      if (slots.length === 0) {
        items.push({
          time: isZh ? "任意时间" : "Any time",
          sortTime: 1200,
          label: `${med.name} ${med.dosage ? `(${med.dosage})` : ""}`,
          type: "medicine",
          status: medStatus,
          icon: Pill,
        });
      } else {
        slots.forEach((slot: string) => {
          const hour = parseInt(slot.split(":")[0] || "12");
          const minute = parseInt(slot.split(":")[1] || "0");
          const isPM = hour >= 12;
          const display12 = `${hour > 12 ? hour - 12 : hour || 12}:${String(minute).padStart(2, "0")} ${isPM ? "PM" : "AM"}`;
          items.push({
            time: display12,
            sortTime: hour * 100 + minute,
            label: `${med.name} ${med.dosage ? `(${med.dosage})` : ""}`,
            type: "medicine",
            status: statusAt(slot),
            icon: Pill,
          });
        });
      }
    });

    // Today's tasks for this cared one (Relation task → cared one)
    const coId = String(caredOneId).replace(/^wp-/, "");
    const me = String(getStoredWPUser()?.user_id ?? "").replace(/^wp-/, "");
    const assignedTaskIds = new Set((assignedCareTaskIds || []).map((id) => String(id).replace(/^wp-/, "")));
    const todaysTasks = (tasks || []).filter((t: any) => {
      if (String(t.cared_one_id ?? "").replace(/^wp-/, "") !== coId) return false;
      // Only the viewer's own tasks: created by them, or assigned to them.
      const taskId = String(t.id ?? "").replace(/^wp-/, "");
      if (
        me &&
        String(t.created_by ?? "").replace(/^wp-/, "") !== me &&
        !assignedTaskIds.has(taskId)
      ) return false;
      return taskOccursOn(t, localDay());
    });
    todaysTasks.forEach((t: any) => {
      const start = String(t.start_time || "");
      const hour = start.includes(":") ? parseInt(start.split(":")[0] || "9") : 9;
      const minute = start.includes(":") ? parseInt(start.split(":")[1] || "0") : 0;
      const isPM = hour >= 12;
      items.push({
        time: start.includes(":")
          ? `${hour > 12 ? hour - 12 : hour || 12}:${String(minute).padStart(2, "0")} ${isPM ? "PM" : "AM"}`
          : (isZh ? "今天" : "Today"),
        sortTime: hour * 100 + minute,
        label: t.title,
        type: "task",
        status: t.status === "completed" ? "done" : "pending",
        icon: CheckSquare,
      });
    });

    // Today's appointments (the caregiver's own bookings)
    (bookings || []).forEach((b: any) => {
      const when = b.appointment_date || b.start_time;
      if (!when || new Date(when).toDateString() !== today) return;
      if (["cancelled", "refunded"].includes(String(b.status))) return;
      const at = String(b.appointment_time || "");
      const hour = at.includes(":") ? parseInt(at.split(":")[0] || "10") : 10;
      const minute = at.includes(":") ? parseInt(at.split(":")[1] || "0") : 0;
      const isPM = hour >= 12;
      items.push({
        time: `${hour > 12 ? hour - 12 : hour || 12}:${String(minute).padStart(2, "0")} ${isPM ? "PM" : "AM"}`,
        sortTime: hour * 100 + minute,
        label: [b.provider?.full_name, b.service_type].filter(Boolean).join(" · ") || (isZh ? "预约" : "Appointment"),
        type: "booking",
        status: b.status === "completed" ? "done" : "pending",
        icon: CalendarDays,
      });
    });


    (checkins || []).forEach((checkin: any) => {
      const checkinLog = (todayCheckinLogs || []).find((l: any) => l.medicine_id === checkin.id);
      const checkinStatus = checkinLog?.status === "taken" ? "done" : checkinLog?.status === "skipped" ? "missed" : "pending";
      const slots = Array.isArray(checkin.time_slot) && checkin.time_slot.length > 0 ? checkin.time_slot : ["08:00"];
      slots.forEach((slot: string) => {
        const hour = parseInt(slot.split(":")[0] || "8");
        const minute = parseInt(slot.split(":")[1] || "0");
        const isPM = hour >= 12;
        const display12 = `${hour > 12 ? hour - 12 : hour || 12}:${String(minute).padStart(2, "0")} ${isPM ? "PM" : "AM"}`;
        items.push({
          time: display12,
          sortTime: hour * 100 + minute,
          label: checkin.name || (isZh ? "每日打卡" : "Daily check-in"),
          type: "checkin",
          status: checkinStatus,
          icon: ClipboardCheck,
        });
      });
    });

    return items.sort((a, b) => a.sortTime - b.sortTime);
  }, [medicines, todayLogs, tasks, checkins, todayCheckinLogs, bookings, caredOneId, today, isZh]);

  const statusColor = {
    done: "bg-success/10 text-success border-success/30",
    pending: "bg-warning/10 text-warning border-warning/30",
    missed: "bg-destructive/10 text-destructive border-destructive/30",
  };

  const iconColor = {
    medicine: "text-primary",
    task: "text-secondary",
    checkin: "text-success",
    booking: "text-coral",
  };


  const statusLabels = {
    done: isZh ? "已完成" : "Completed",
    pending: isZh ? "待办" : "To do",
    missed: isZh ? "未完成" : "Missed",
  };

  if (timelineLoading || (timelineItems.length === 0 && timelineError)) {
    return (
      <Card className="border-transparent card-elevated">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            {isZh ? `今日事项 — ${shownName}` : `Today's Events — ${shownName}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {timelineLoading ? (
            <div role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {isZh ? "正在加载今日事项…" : "Loading today's schedule…"}
            </div>
          ) : (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 py-4">
              <p className="text-sm text-muted-foreground">
                {isZh ? "暂时无法加载今日安排，请重试。" : "Today's schedule couldn't load right now. Please try again."}
              </p>
              <Button variant="outline" size="sm" onClick={retryTimeline} disabled={timelineQueries.some((query) => query.isFetching)}>
                {isZh ? "重试" : "Try again"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (timelineItems.length === 0) {
    return (
      <Card className="border-transparent card-elevated">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            {isZh ? `今日事项 — ${shownName}` : `Today's Events — ${shownName}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <p className="py-5 text-center text-sm text-muted-foreground">
            {isZh ? "今天还没有安排的事项。" : "Nothing is scheduled for today yet."}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-transparent card-elevated">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" />
          {isZh ? `今日事项 — ${shownName}` : `Today's Events — ${shownName}`}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="relative">
          {/* Timeline line */}
          <div className="absolute left-[18px] top-2 bottom-2 w-px bg-border" />

          <div className="space-y-2">
            {timelineItems.map((item, i) => (
              <button key={`${item.type}-${i}`} type="button" onClick={() => navigate(targetFor(item.type))}
                className="w-full text-left flex items-start gap-3 relative rounded-lg hover:bg-muted/60 transition-colors">
                <div className={`z-10 shrink-0 w-9 h-9 rounded-full bg-card border-2 border-border flex items-center justify-center ${iconColor[item.type]}`}>
                  <item.icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0 py-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium text-muted-foreground">{item.time}</span>
                    <Badge variant="outline" className={`text-[10px] ${statusColor[item.status]}`}>
                      {statusLabels[item.status]}
                    </Badge>
                  </div>
                  <p className="text-sm text-foreground truncate">{item.label}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
