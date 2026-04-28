import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { playChime, vibrate } from "@/lib/notification-sound";

export interface Reminder {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  message: string | null;
  fire_at: string; // ISO
  fired_at: string | null;
  cancelled: boolean;
  created_at: string;
}

interface ReminderContextValue {
  reminders: Reminder[];
  pending: Reminder[];
  permission: NotificationPermission | "unsupported";
  requestPermission: () => Promise<NotificationPermission | "unsupported">;
  createReminder: (input: { taskId: string | null; title: string; message?: string; minutes?: number; fireAt?: Date }) => Promise<Reminder | null>;
  cancelReminder: (id: string) => Promise<void>;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

const TICK_MS = 5_000;
const FIRED_KEY_PREFIX = "lumen.reminder.fired.";

function markFiredLocally(id: string) {
  try {
    sessionStorage.setItem(FIRED_KEY_PREFIX + id, "1");
  } catch {
    // ignore
  }
}
function wasFiredLocally(id: string) {
  try {
    return sessionStorage.getItem(FIRED_KEY_PREFIX + id) === "1";
  } catch {
    return false;
  }
}

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported",
  );
  const firingRef = useRef<Set<string>>(new Set());

  // Live-tick to refresh countdowns + drive checks even after tab wakes.
  const [, setNowTick] = useState(0);

  const load = useCallback(async () => {
    if (!user) {
      setReminders([]);
      return;
    }
    const { data } = await supabase
      .from("reminders")
      .select("*")
      .eq("user_id", user.id)
      .order("fire_at", { ascending: true });
    setReminders((data ?? []) as Reminder[]);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime sync across tabs/devices
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel("reminders-" + user.id)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reminders", filter: `user_id=eq.${user.id}` },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, load]);

  const fireReminder = useCallback(async (r: Reminder) => {
    if (firingRef.current.has(r.id) || wasFiredLocally(r.id)) return;
    firingRef.current.add(r.id);
    markFiredLocally(r.id);

    // System notification
    try {
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        const n = new Notification(r.title, {
          body: r.message ?? "Reminder is up.",
          tag: r.id,
          icon: "/favicon.ico",
        });
        n.onclick = () => {
          window.focus();
          n.close();
        };
      }
    } catch {
      // ignore
    }

    // In-app toast + sound + vibration
    toast(r.title, {
      description: r.message ?? "Reminder is up.",
      duration: 8000,
    });
    playChime();
    vibrate();

    // Mark as fired in DB (idempotent)
    await supabase
      .from("reminders")
      .update({ fired_at: new Date().toISOString() })
      .eq("id", r.id)
      .is("fired_at", null);
  }, []);

  // Tick loop: every TICK_MS, check pending reminders whose fire_at <= now.
  useEffect(() => {
    const tick = () => {
      setNowTick((n) => (n + 1) % 1_000_000);
      const now = Date.now();
      for (const r of reminders) {
        if (r.fired_at || r.cancelled) continue;
        if (new Date(r.fire_at).getTime() <= now) {
          fireReminder(r);
        }
      }
    };
    tick();
    const id = window.setInterval(tick, TICK_MS);
    const onVis = () => tick();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [reminders, fireReminder]);

  // Per-reminder precise setTimeout for accuracy when foregrounded
  useEffect(() => {
    const timeouts: number[] = [];
    const now = Date.now();
    for (const r of reminders) {
      if (r.fired_at || r.cancelled) continue;
      const delta = new Date(r.fire_at).getTime() - now;
      if (delta < 0) continue;
      // Cap individual setTimeout to 30 minutes; the interval tick will catch others
      const wait = Math.min(delta, 30 * 60 * 1000);
      const id = window.setTimeout(() => fireReminder(r), wait);
      timeouts.push(id);
    }
    return () => {
      for (const t of timeouts) window.clearTimeout(t);
    };
  }, [reminders, fireReminder]);

  const requestPermission = useCallback(async (): Promise<NotificationPermission | "unsupported"> => {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
    if (Notification.permission === "granted" || Notification.permission === "denied") {
      setPermission(Notification.permission);
      return Notification.permission;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, []);

  const createReminder = useCallback<ReminderContextValue["createReminder"]>(
    async ({ taskId, title, message, minutes, fireAt }) => {
      if (!user) return null;
      const fireAtIso = (fireAt ?? new Date(Date.now() + Math.max(1, minutes ?? 1) * 60_000)).toISOString();
      const { data, error } = await supabase
        .from("reminders")
        .insert({
          user_id: user.id,
          task_id: taskId,
          title,
          message: message ?? null,
          fire_at: fireAtIso,
        })
        .select("*")
        .single();
      if (error || !data) return null;
      // Optimistically add (realtime will reconcile)
      setReminders((prev) => {
        if (prev.some((p) => p.id === data.id)) return prev;
        return [...prev, data as Reminder].sort(
          (a, b) => new Date(a.fire_at).getTime() - new Date(b.fire_at).getTime(),
        );
      });
      // Try to ask for permission proactively the first time
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().then((p) => setPermission(p)).catch(() => {});
      }
      return data as Reminder;
    },
    [user],
  );

  const cancelReminder = useCallback(async (id: string) => {
    await supabase.from("reminders").update({ cancelled: true }).eq("id", id);
    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, cancelled: true } : r)));
  }, []);

  const pending = useMemo(
    () => reminders.filter((r) => !r.fired_at && !r.cancelled),
    [reminders],
  );

  const value = useMemo<ReminderContextValue>(
    () => ({ reminders, pending, permission, requestPermission, createReminder, cancelReminder }),
    [reminders, pending, permission, requestPermission, createReminder, cancelReminder],
  );

  return <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>;
}

export function useReminders() {
  const ctx = useContext(ReminderContext);
  if (!ctx) throw new Error("useReminders must be used within ReminderProvider");
  return ctx;
}

export function useTaskReminder(taskId: string | null | undefined) {
  const { pending } = useReminders();
  return useMemo(() => {
    if (!taskId) return null;
    const list = pending.filter((r) => r.task_id === taskId);
    if (list.length === 0) return null;
    // Earliest upcoming
    return list.reduce((a, b) =>
      new Date(a.fire_at).getTime() < new Date(b.fire_at).getTime() ? a : b,
    );
  }, [pending, taskId]);
}

export function formatCountdown(fireAt: string): string {
  const ms = new Date(fireAt).getTime() - Date.now();
  if (ms <= 0) return "now";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}

export function formatReminderLabel(fireAt: string): string {
  const target = new Date(fireAt);
  const ms = target.getTime() - Date.now();
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(target);
  if (ms > 0 && ms <= 24 * 60 * 60_000) return `In ${formatCountdown(fireAt)}`;
  return `At ${clock}`;
}

export function formatDuration(totalMinutes: number): string {
  const safeMinutes = Math.max(1, Math.round(totalMinutes));
  const h = Math.floor(safeMinutes / 60);
  const m = safeMinutes % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}
