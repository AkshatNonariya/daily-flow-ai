import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { EnergyPicker, energyColorVar } from "@/components/EnergyPicker";
import { Bell, BellOff, Clock3, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  formatDuration,
  formatReminderLabel,
  useReminders,
  useTaskReminder,
} from "@/hooks/useReminders";

export const Route = createFileRoute("/tasks")({
  component: () => (
    <RequireAuth>
      <Tasks />
    </RequireAuth>
  ),
});

type EnergyLevel = "low" | "medium" | "high";

interface Task {
  id: string;
  title: string;
  notes: string | null;
  estimated_minutes: number;
  energy_required: EnergyLevel;
  priority: number;
  status: "pending" | "in_progress" | "done" | "skipped";
}

function Tasks() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [energy, setEnergy] = useState<EnergyLevel>("medium");
  const [priority, setPriority] = useState(3);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user.id)
      .order("status", { ascending: true })
      .order("priority", { ascending: true })
      .order("created_at", { ascending: false });
    setTasks((data ?? []) as Task[]);
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`task-list-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks", filter: `user_id=eq.${user.id}` },
        () => {
          load();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);
    const { error } = await supabase.from("tasks").insert({
      user_id: user.id,
      title: title.trim(),
      estimated_minutes: minutes,
      energy_required: energy,
      priority,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    setTitle("");
    setMinutes(30);
    setEnergy("medium");
    setPriority(3);
    setOpen(false);
    await load();
    toast.success("Task added");
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) return toast.error(error.message);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const toggle = async (t: Task) => {
    const next = t.status === "done" ? "pending" : "done";
    const { error } = await supabase
      .from("tasks")
      .update({ status: next, completed_at: next === "done" ? new Date().toISOString() : null })
      .eq("id", t.id);
    if (error) return toast.error(error.message);
    setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: next } : x)));
  };

  return (
    <div className="mx-auto max-w-md px-5 pb-32 pt-[calc(env(safe-area-inset-top)+72px)]">
      <header className="flex items-center justify-between animate-fade-up">
        <div>
          <h1 className="text-3xl tracking-tight text-foreground">Tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tag energy & estimate. Lumen handles the rest.
          </p>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-float active:scale-95"
          aria-label="Add task"
        >
          <Plus className="h-5 w-5" />
        </button>
      </header>

      <div className="mt-6 space-y-2">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : tasks.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border p-10 text-center">
            <p className="text-sm text-muted-foreground">No tasks yet.</p>
            <button
              onClick={() => setOpen(true)}
              className="mt-4 inline-flex items-center gap-1 rounded-full bg-secondary px-4 py-2 text-sm font-medium text-primary"
            >
              <Plus className="h-4 w-4" /> Add your first
            </button>
          </div>
        ) : (
          tasks.map((t) => <TaskCard key={t.id} task={t} onToggle={toggle} onRemove={remove} />)
        )}
      </div>

      {/* Modal */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/30 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md animate-fade-up rounded-t-3xl bg-surface p-6 shadow-float sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl tracking-tight text-foreground">New task</h2>
              <button
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={addTask} className="space-y-4">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What's on your mind?"
                className="w-full rounded-2xl border border-border bg-background px-4 py-3.5 text-base text-foreground outline-none focus:border-primary"
              />

              <div>
                <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Energy required
                </label>
                <EnergyPicker value={energy} onChange={setEnergy} size="sm" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Minutes
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    step={5}
                    value={minutes}
                    onChange={(e) => setMinutes(parseInt(e.target.value || "30"))}
                    className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Priority (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={priority}
                    onChange={(e) => setPriority(parseInt(e.target.value || "3"))}
                    className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none focus:border-primary"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-base font-medium text-primary-foreground shadow-float disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Add task
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const REMINDER_PRESETS = [5, 10, 15, 30, 60] as const;

function toTimeInputValue(date: Date) {
  const h = date.getHours().toString().padStart(2, "0");
  const m = date.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
}

function nextClockDate(value: string) {
  const [hoursRaw, minutesRaw] = value.split(":");
  const hours = Number(hoursRaw);
  const minutes = Number(minutesRaw);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  const next = new Date();
  next.setHours(hours, minutes, 0, 0);
  if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
  return next;
}

function TaskCard({
  task,
  onToggle,
  onRemove,
}: {
  task: Task;
  onToggle: (t: Task) => void;
  onRemove: (id: string) => void;
}) {
  const reminder = useTaskReminder(task.id);
  const { createReminder, cancelReminder, requestPermission, permission } = useReminders();
  const [menuOpen, setMenuOpen] = useState(false);
  const suggestedMinutes =
    task.estimated_minutes > 60
      ? task.estimated_minutes
      : Math.min(Math.max(task.estimated_minutes, 5), 60);
  const [customMinutes, setCustomMinutes] = useState(
    task.estimated_minutes > 60 ? task.estimated_minutes % 60 || 30 : suggestedMinutes,
  );
  const [customHours, setCustomHours] = useState(
    task.estimated_minutes > 60 ? Math.floor(task.estimated_minutes / 60) : 0,
  );
  const [clockTime, setClockTime] = useState(() =>
    toTimeInputValue(new Date(Date.now() + suggestedMinutes * 60_000)),
  );
  const [mode, setMode] = useState<"countdown" | "clock">("countdown");
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!reminder) return;
    const id = window.setInterval(() => setTick((n) => (n + 1) % 1_000_000), 1000);
    return () => window.clearInterval(id);
  }, [reminder]);

  const setReminder = async (minutes: number) => {
    setMenuOpen(false);
    if (permission === "default") {
      await requestPermission();
    }
    const r = await createReminder({
      taskId: task.id,
      title: task.title,
      message: `Time to work on "${task.title}".`,
      minutes,
    });
    if (r) toast.success(`Reminder set for ${formatDuration(minutes)}`);
    else toast.error("Could not set reminder");
  };

  const setClockReminder = async () => {
    const fireAt = nextClockDate(clockTime);
    if (!fireAt) return toast.error("Enter a valid 24-hour time");
    setMenuOpen(false);
    if (permission === "default") await requestPermission();
    const r = await createReminder({
      taskId: task.id,
      title: task.title,
      message: `Time to work on "${task.title}".`,
      fireAt,
    });
    if (r) toast.success(`Reminder set for ${formatReminderLabel(r.fire_at)}`);
    else toast.error("Could not set reminder");
  };

  const setCustomCountdown = async () => {
    const hours = Number(customHours) || 0;
    const minutes = Number(customMinutes) || 0;
    const total = hours * 60 + minutes;
    if (total < 1 || hours > 168 || minutes > 59) {
      return toast.error("Use 1–59 minutes, or up to 168 hours");
    }
    await setReminder(total);
  };

  const clear = async () => {
    if (!reminder) return;
    await cancelReminder(reminder.id);
    toast.success("Reminder cleared");
  };

  return (
    <div
      className={`relative rounded-2xl bg-surface p-4 shadow-soft transition-opacity ${
        task.status === "done" ? "opacity-50" : ""
      }`}
    >
      <div className="flex items-center gap-3">
        <button
          onClick={() => onToggle(task)}
          className={`h-5 w-5 shrink-0 rounded-full border-2 transition-colors ${
            task.status === "done" ? "border-primary bg-primary" : "border-border"
          }`}
          aria-label="Toggle complete"
        />
        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-medium text-foreground ${
              task.status === "done" ? "line-through" : ""
            }`}
          >
            {task.title}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {task.estimated_minutes} min · {task.energy_required} energy
          </p>
        </div>
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: energyColorVar(task.energy_required) }}
        />
        <button
          onClick={() => setMenuOpen((v) => !v)}
          className={`shrink-0 transition-colors ${
            reminder ? "text-primary" : "text-muted-foreground hover:text-foreground"
          }`}
          aria-label={reminder ? "Reminder set" : "Set reminder"}
        >
          {reminder ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </button>
        <button
          onClick={() => onRemove(task.id)}
          className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
          aria-label="Delete"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {reminder && !menuOpen && (
        <div className="mt-2 flex items-center justify-between rounded-xl bg-primary/10 px-3 py-1.5">
          <span className="text-[11px] font-medium text-primary">
            {formatReminderLabel(reminder.fire_at)}
          </span>
          <button
            onClick={clear}
            className="text-[11px] font-medium text-primary/70 hover:text-primary"
          >
            Clear
          </button>
        </div>
      )}

      {menuOpen && (
        <div className="mt-3 rounded-xl border border-border bg-background p-3">
          <div className="mb-3 flex rounded-full bg-muted p-1">
            {(["countdown", "clock"] as const).map((item) => (
              <button
                key={item}
                onClick={() => setMode(item)}
                className={`flex flex-1 items-center justify-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === item ? "bg-surface text-primary shadow-soft" : "text-muted-foreground"
                }`}
              >
                {item === "clock" && <Clock3 className="h-3 w-3" />}
                {item === "countdown" ? "Countdown" : "Clock"}
              </button>
            ))}
          </div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {mode === "countdown" ? "Remind me in" : "Remind me at"}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {mode === "countdown" ? (
              <>
                {REMINDER_PRESETS.map((m) => (
                  <button
                    key={m}
                    onClick={() => setReminder(m)}
                    className="rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                  >
                    {formatDuration(m)}
                  </button>
                ))}
                <div className="mt-2 grid w-full grid-cols-[1fr_1fr_auto] gap-2">
                  <label className="min-w-0">
                    <span className="mb-1 block text-[10px] font-medium text-muted-foreground">
                      Hours
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={168}
                      value={customHours}
                      onChange={(e) =>
                        setCustomHours(Math.max(0, Math.min(168, parseInt(e.target.value || "0"))))
                      }
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                    />
                  </label>
                  <label className="min-w-0">
                    <span className="mb-1 block text-[10px] font-medium text-muted-foreground">
                      Minutes
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={customMinutes}
                      onChange={(e) =>
                        setCustomMinutes(Math.max(0, Math.min(59, parseInt(e.target.value || "0"))))
                      }
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                    />
                  </label>
                  <button
                    onClick={setCustomCountdown}
                    className="self-end rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"
                  >
                    Set
                  </button>
                </div>
                <p className="w-full text-[11px] text-muted-foreground">
                  Custom:{" "}
                  {formatDuration((Number(customHours) || 0) * 60 + (Number(customMinutes) || 0))}
                </p>
              </>
            ) : (
              <div className="grid w-full grid-cols-[1fr_auto] gap-2">
                <input
                  type="time"
                  value={clockTime}
                  onChange={(e) => setClockTime(e.target.value)}
                  className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                />
                <button
                  onClick={setClockReminder}
                  className="rounded-xl bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
                >
                  Set
                </button>
              </div>
            )}
            {reminder && (
              <button
                onClick={clear}
                className="rounded-full bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive"
              >
                Cancel reminder
              </button>
            )}
            <button
              onClick={() => setMenuOpen(false)}
              className="ml-auto rounded-full px-2 py-1.5 text-xs text-muted-foreground"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
