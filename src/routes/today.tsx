import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { EdgeFunctionError, invokeEdgeFunction } from "@/lib/invoke-edge-function";
import { EnergyPicker, energyColorVar } from "@/components/EnergyPicker";
import { VoiceAssistantButton } from "@/components/VoiceAssistantButton";
import { Sparkles, Loader2, CheckCircle2, Circle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";

export const Route = createFileRoute("/today")({
  component: () => (
    <RequireAuth>
      <Today />
    </RequireAuth>
  ),
});

type EnergyLevel = "low" | "medium" | "high";

interface Task {
  id: string;
  title: string;
  estimated_minutes: number;
  energy_required: EnergyLevel;
  priority: number;
  deadline: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: "pending" | "in_progress" | "done" | "skipped";
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Still up?";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 22) return "Good evening";
  return "Winding down";
}

function Today() {
  const { user } = useAuth();
  const [name, setName] = useState<string>("");
  const [energy, setEnergy] = useState<EnergyLevel | null>(null);
  const [savingEnergy, setSavingEnergy] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(true);

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }, []);
  const todayEnd = useMemo(() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.toISOString();
  }, []);

  const refreshTasks = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user.id)
      .neq("status", "done")
      .order("scheduled_start", { ascending: true, nullsFirst: false })
      .order("priority", { ascending: true });
    setTasks((data ?? []) as Task[]);
  };

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const [profileRes, tasksRes, energyRes] = await Promise.all([
        supabase.from("profiles").select("display_name").eq("id", user.id).single(),
        supabase
          .from("tasks")
          .select("*")
          .eq("user_id", user.id)
          .neq("status", "done")
          .order("scheduled_start", { ascending: true, nullsFirst: false })
          .order("priority", { ascending: true }),
        supabase
          .from("energy_logs")
          .select("level, logged_at")
          .eq("user_id", user.id)
          .gte("logged_at", todayStart)
          .lte("logged_at", todayEnd)
          .order("logged_at", { ascending: false })
          .limit(1),
      ]);
      setName(profileRes.data?.display_name ?? "");
      setTasks((tasksRes.data ?? []) as Task[]);
      if (energyRes.data && energyRes.data.length > 0) {
        setEnergy(energyRes.data[0].level as EnergyLevel);
      }
      setLoading(false);
    })();
  }, [user, todayStart, todayEnd]);

  // Realtime: when tasks change (e.g. coach reschedules), refresh
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`tasks-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks", filter: `user_id=eq.${user.id}` },
        () => {
          refreshTasks();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const logEnergy = async (level: EnergyLevel) => {
    if (!user) return;
    setEnergy(level);
    setSavingEnergy(true);
    const { error } = await supabase.from("energy_logs").insert({ user_id: user.id, level });
    setSavingEnergy(false);
    if (error) toast.error("Couldn't save energy");
  };

  const generatePlan = async () => {
    if (!user || tasks.length === 0) return;
    setGenerating(true);
    try {
      const data = await invokeEdgeFunction<{
        schedule?: Array<{ task_id: string; start_iso: string; end_iso: string }>;
      }>("generate-plan", {
        tasks: tasks.map((t) => ({
          id: t.id,
          title: t.title,
          estimated_minutes: t.estimated_minutes,
          energy_required: t.energy_required,
          priority: t.priority,
          deadline: t.deadline,
        })),
        currentEnergy: energy,
        peakHours: ["09:00", "11:30"],
        now: new Date().toISOString(),
      });

      const schedule: Array<{ task_id: string; start_iso: string; end_iso: string }> =
        data?.schedule ?? [];
      if (schedule.length === 0) {
        toast.info("No schedule produced — try adding more tasks");
        return;
      }
      // Persist scheduled_start / scheduled_end
      await Promise.all(
        schedule.map((s) =>
          supabase
            .from("tasks")
            .update({ scheduled_start: s.start_iso, scheduled_end: s.end_iso })
            .eq("id", s.task_id)
            .eq("user_id", user.id),
        ),
      );
      // Refresh
      const { data: refreshed } = await supabase
        .from("tasks")
        .select("*")
        .eq("user_id", user.id)
        .neq("status", "done")
        .order("scheduled_start", { ascending: true, nullsFirst: false });
      setTasks((refreshed ?? []) as Task[]);
      toast.success("Day reshaped around your energy");
    } catch (e) {
      const msg =
        e instanceof EdgeFunctionError && e.status === 401
          ? "Your session expired. Please sign in again."
          : e instanceof Error
            ? e.message
            : "Plan failed";
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const toggleDone = async (t: Task) => {
    if (!user) return;
    const next = t.status === "done" ? "pending" : "done";
    const { error } = await supabase
      .from("tasks")
      .update({ status: next, completed_at: next === "done" ? new Date().toISOString() : null })
      .eq("id", t.id);
    if (error) return toast.error("Update failed");
    setTasks((prev) => prev.filter((x) => x.id !== t.id));
  };

  const scheduled = tasks.filter((t) => t.scheduled_start);
  const unscheduled = tasks.filter((t) => !t.scheduled_start);

  return (
    <div className="mx-auto max-w-md px-5 pb-32 pt-[calc(env(safe-area-inset-top)+72px)]">
      <header className="animate-fade-up">
        <p className="text-sm text-muted-foreground">
          {greeting()}
          {name ? "," : ""}
        </p>
        <h1 className="mt-1 text-3xl tracking-tight text-foreground">{name || "friend"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {new Date().toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
      </header>

      <section className="mt-6 animate-fade-up" style={{ animationDelay: "40ms" }}>
        <VoiceAssistantButton label="Talk to Lumen" />
      </section>

      {/* Energy check-in */}
      <section
        className="mt-7 rounded-3xl bg-surface p-5 shadow-soft animate-fade-up"
        style={{ animationDelay: "60ms" }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">How's your energy?</h2>
          {savingEnergy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
        </div>
        <EnergyPicker value={energy} onChange={logEnergy} />
      </section>

      {/* Plan button */}
      <section className="mt-5 animate-fade-up" style={{ animationDelay: "120ms" }}>
        <button
          onClick={generatePlan}
          disabled={generating || tasks.length === 0}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-4 text-base font-medium text-primary-foreground shadow-float transition-transform active:scale-[0.98] disabled:opacity-50"
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {generating ? "Crafting your day…" : "Generate AI plan"}
        </button>
        {tasks.length === 0 && !loading && (
          <p className="mt-3 text-center text-xs text-muted-foreground">Add a few tasks first ↓</p>
        )}
      </section>

      {/* Timeline */}
      {scheduled.length > 0 && (
        <section className="mt-8 animate-fade-up">
          <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Today's flow
          </h3>
          <div className="space-y-2">
            {scheduled.map((t) => (
              <TimelineItem key={t.id} task={t} onToggle={() => toggleDone(t)} />
            ))}
          </div>
        </section>
      )}

      {/* Unscheduled */}
      <section className="mt-8 animate-fade-up">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {scheduled.length > 0 ? "Not yet scheduled" : "Your tasks"}
          </h3>
          <Link to="/tasks" className="flex items-center gap-1 text-xs font-medium text-primary">
            <Plus className="h-3.5 w-3.5" /> Add
          </Link>
        </div>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : unscheduled.length === 0 && scheduled.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border p-8 text-center">
            <p className="text-sm text-muted-foreground">No tasks yet.</p>
            <Link
              to="/tasks"
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary"
            >
              <Plus className="h-4 w-4" /> Add your first task
            </Link>
          </div>
        ) : (
          <div className="space-y-2">
            {unscheduled.map((t) => (
              <TaskRow key={t.id} task={t} onToggle={() => toggleDone(t)} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function TimelineItem({ task, onToggle }: { task: Task; onToggle: () => void }) {
  const start = task.scheduled_start ? new Date(task.scheduled_start) : null;
  const end = task.scheduled_end ? new Date(task.scheduled_end) : null;
  const time = start
    ? start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : "";
  const endTime = end
    ? end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : "";
  return (
    <div className="flex items-stretch gap-3">
      <div className="flex w-14 shrink-0 flex-col items-end pt-1">
        <span className="text-xs font-semibold text-foreground">{time}</span>
        <span className="text-[10px] text-muted-foreground">{endTime}</span>
      </div>
      <div
        className="w-1 shrink-0 rounded-full"
        style={{ backgroundColor: energyColorVar(task.energy_required) }}
      />
      <div className="flex flex-1 items-center gap-3 rounded-2xl bg-surface p-4 shadow-soft">
        <button onClick={onToggle} className="shrink-0">
          {task.status === "done" ? (
            <CheckCircle2 className="h-5 w-5 text-primary" />
          ) : (
            <Circle className="h-5 w-5 text-muted-foreground" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
          <p className="text-[11px] text-muted-foreground">
            {task.estimated_minutes} min · {task.energy_required} energy
          </p>
        </div>
      </div>
    </div>
  );
}

function TaskRow({ task, onToggle }: { task: Task; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-soft">
      <button onClick={onToggle} className="shrink-0">
        {task.status === "done" ? (
          <CheckCircle2 className="h-5 w-5 text-primary" />
        ) : (
          <Circle className="h-5 w-5 text-muted-foreground" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
        <p className="text-[11px] text-muted-foreground">
          {task.estimated_minutes} min · {task.energy_required} energy
        </p>
      </div>
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: energyColorVar(task.energy_required) }}
      />
    </div>
  );
}
