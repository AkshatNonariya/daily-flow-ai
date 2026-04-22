import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { EnergyPicker, energyColorVar } from "@/components/EnergyPicker";
import { Bell, BellOff, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { formatCountdown, useReminders, useTaskReminder } from "@/hooks/useReminders";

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
          <p className="mt-1 text-sm text-muted-foreground">Tag energy & estimate. Lumen handles the rest.</p>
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
          tasks.map((t) => (
            <div
              key={t.id}
              className={`flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-soft transition-opacity ${
                t.status === "done" ? "opacity-50" : ""
              }`}
            >
              <button
                onClick={() => toggle(t)}
                className={`h-5 w-5 shrink-0 rounded-full border-2 transition-colors ${
                  t.status === "done" ? "border-primary bg-primary" : "border-border"
                }`}
                aria-label="Toggle complete"
              />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-medium text-foreground ${t.status === "done" ? "line-through" : ""}`}>
                  {t.title}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t.estimated_minutes} min · {t.energy_required} energy
                </p>
              </div>
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: energyColorVar(t.energy_required) }}
              />
              <button
                onClick={() => remove(t.id)}
                className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
                aria-label="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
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
