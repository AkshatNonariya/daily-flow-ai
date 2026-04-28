/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useReminders } from "@/hooks/useReminders";
import { EdgeFunctionError, invokeEdgeFunction } from "@/lib/invoke-edge-function";

type EnergyLevel = "low" | "medium" | "high";
type VoiceState = "idle" | "listening" | "thinking" | "success" | "error";
export type VoiceStyle =
  | "calm_feminine"
  | "calm_masculine"
  | "neutral_professional"
  | "energetic_coach"
  | "minimal_robotic";
export type ResponseLength = "brief" | "balanced" | "detailed";

export interface VoiceSettings {
  style: VoiceStyle;
  speed: number;
  pitch: number;
  responseLength: ResponseLength;
  muted: boolean;
}

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  length: number;
  item(index: number): { transcript: string };
  [index: number]: { transcript: string };
};

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult:
    | ((event: { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void)
    | null;
};

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

interface VoiceAssistantContextValue {
  supported: boolean;
  state: VoiceState;
  transcript: string;
  response: string;
  error: string;
  settings: VoiceSettings;
  updateSettings: (settings: Partial<VoiceSettings>) => void;
  startListening: () => Promise<void>;
  stopListening: () => void;
  runCommand: (command: string) => Promise<void>;
}

interface TaskRecord {
  id: string;
  title: string;
  estimated_minutes: number | null;
  energy_required: EnergyLevel | null;
  priority: number | null;
  deadline: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: "pending" | "in_progress" | "done" | "skipped";
}

const VoiceAssistantContext = createContext<VoiceAssistantContextValue | null>(null);

const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  style: "calm_feminine",
  speed: 0.9,
  pitch: 1.04,
  responseLength: "balanced",
  muted: false,
};

const VOICE_STYLE_PROFILES: Record<
  VoiceStyle,
  { label: string; rate: number; pitch: number; voiceHints: string[]; intro: string }
> = {
  calm_feminine: {
    label: "Calm Feminine",
    rate: 0.9,
    pitch: 1.05,
    voiceHints: ["samantha", "female", "zira", "susan", "google uk english female", "ava"],
    intro: "Calm, gentle, and warm.",
  },
  calm_masculine: {
    label: "Calm Masculine",
    rate: 0.88,
    pitch: 0.94,
    voiceHints: ["daniel", "male", "david", "google uk english male", "alex", "tom"],
    intro: "Grounded, steady, and reassuring.",
  },
  neutral_professional: {
    label: "Neutral Professional",
    rate: 0.96,
    pitch: 1,
    voiceHints: ["google us english", "microsoft", "natural", "enhanced"],
    intro: "Clear, composed, and concise.",
  },
  energetic_coach: {
    label: "Energetic Coach",
    rate: 1.04,
    pitch: 1.08,
    voiceHints: ["google", "samantha", "alex", "natural"],
    intro: "Bright, focused, and motivating.",
  },
  minimal_robotic: {
    label: "Minimal Robotic",
    rate: 0.98,
    pitch: 0.86,
    voiceHints: ["fred", "microsoft", "google"],
    intro: "Minimal, direct, and low-emotion.",
  },
};

export const VOICE_STYLES = Object.entries(VOICE_STYLE_PROFILES).map(([value, profile]) => ({
  value: value as VoiceStyle,
  label: profile.label,
  intro: profile.intro,
}));

function recognitionCtor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

function chooseVoice(settings: VoiceSettings) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const hints = VOICE_STYLE_PROFILES[settings.style].voiceHints;
  return (
    voices.find((voice) =>
      hints.some((hint) => `${voice.name} ${voice.lang}`.toLowerCase().includes(hint)),
    ) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith("en")) ??
    null
  );
}

function prepareSpeechText(text: string, settings: VoiceSettings) {
  if (settings.responseLength === "brief") return text.replace(/\s+/g, " ").trim();
  return text.replace(/\.\s+/g, ". ... ").replace(/,\s+/g, ", ").replace(/ — /g, ". ... ").trim();
}

function speak(
  text: string,
  settings: VoiceSettings,
  tone: "gentle" | "focused" | "neutral" = "neutral",
) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  if (settings.muted) return;
  window.speechSynthesis.cancel();
  const profile = VOICE_STYLE_PROFILES[settings.style];
  const utterance = new SpeechSynthesisUtterance(prepareSpeechText(text, settings));
  utterance.voice = chooseVoice(settings);
  utterance.rate = Math.min(
    1.25,
    Math.max(0.72, settings.speed * profile.rate * (tone === "gentle" ? 0.94 : 1)),
  );
  utterance.pitch = Math.min(
    1.35,
    Math.max(0.65, settings.pitch * profile.pitch * (tone === "focused" ? 0.98 : 1)),
  );
  utterance.volume = 0.86;
  window.speechSynthesis.speak(utterance);
}

function inferTone(text: string): "gentle" | "focused" | "neutral" {
  const lower = text.toLowerCase();
  if (/\b(tired|exhausted|drained|sad|overwhelmed|anxious|stressed|low)\b/.test(lower))
    return "gentle";
  if (/\b(plan|focus|schedule|next|start|work|coach)\b/.test(lower)) return "focused";
  return "neutral";
}

function loadVoiceSettings(): VoiceSettings {
  if (typeof window === "undefined") return DEFAULT_VOICE_SETTINGS;
  try {
    const saved = window.localStorage.getItem("lumen-voice-settings");
    return saved ? { ...DEFAULT_VOICE_SETTINGS, ...JSON.parse(saved) } : DEFAULT_VOICE_SETTINGS;
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

function titleCase(value: string) {
  const cleaned = value.trim().replace(/[.?!]+$/g, "");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function nextTime(hours: number, minutes = 0) {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
  return date;
}

function parseDurationMinutes(text: string) {
  const duration = text.match(/(?:in|after)\s+(\d{1,3})\s*(minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (!duration) return null;
  const amount = Number(duration[1]);
  const unit = duration[2].toLowerCase();
  if (!Number.isFinite(amount) || amount < 1) return null;
  return unit.startsWith("h") ? amount * 60 : amount;
}

function parseClockDate(text: string) {
  const clock = text.match(/(?:at|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!clock) return null;
  let hours = Number(clock[1]);
  const minutes = Number(clock[2] ?? "0");
  const meridiem = clock[3]?.toLowerCase();
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes < 0 || minutes > 59)
    return null;
  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;
  if (hours < 0 || hours > 23) return null;
  return nextTime(hours, minutes);
}

function formatClock(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function periodDate(text: string) {
  const lower = text.toLowerCase();
  const tomorrow = lower.includes("tomorrow");
  const date = new Date();
  if (tomorrow) date.setDate(date.getDate() + 1);
  if (lower.includes("morning")) date.setHours(9, 0, 0, 0);
  else if (lower.includes("afternoon")) date.setHours(14, 0, 0, 0);
  else if (lower.includes("evening")) date.setHours(18, 0, 0, 0);
  else return null;
  if (!tomorrow && date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
  return date;
}

function stripTiming(text: string) {
  return text
    .replace(/\b(?:in|after)\s+\d{1,3}\s*(?:minutes?|mins?|m|hours?|hrs?|h)\b/i, "")
    .replace(/\b(?:at|by)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i, "")
    .trim();
}

export function VoiceAssistantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { createReminder, requestPermission } = useReminders();
  const navigate = useNavigate();
  const [state, setState] = useState<VoiceState>("idle");
  const [transcript, setTranscript] = useState("");
  const [response, setResponse] = useState("");
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<VoiceSettings>(loadVoiceSettings);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const finalTranscriptRef = useRef("");

  const updateSettings = useCallback((nextSettings: Partial<VoiceSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...nextSettings };
      if (typeof window !== "undefined") {
        window.localStorage.setItem("lumen-voice-settings", JSON.stringify(next));
      }
      return next;
    });
  }, []);

  const respond = useCallback(
    (message: string) => {
      setResponse(message);
      setError("");
      setState("success");
      toast.success(message);
      speak(message, settings, inferTone(`${transcript} ${message}`));
    },
    [settings, transcript],
  );

  const fail = useCallback(
    (message: string) => {
      setError(message);
      setResponse("");
      setState("error");
      toast.error(message);
      speak(message, settings, "gentle");
    },
    [settings],
  );

  const fetchOpenTasks = useCallback(async () => {
    if (!user) return [] as TaskRecord[];
    const { data, error } = await supabase
      .from("tasks")
      .select(
        "id, title, estimated_minutes, energy_required, priority, deadline, scheduled_start, scheduled_end, status",
      )
      .eq("user_id", user.id)
      .neq("status", "done")
      .order("scheduled_start", { ascending: true, nullsFirst: false })
      .order("priority", { ascending: true })
      .limit(30);
    if (error) throw error;
    return (data ?? []) as TaskRecord[];
  }, [user]);

  const generatePlan = useCallback(
    async (energy: EnergyLevel | null = null) => {
      if (!user) throw new Error("Please sign in first.");
      const tasks = await fetchOpenTasks();
      if (tasks.length === 0) return 0;
      const data = await invokeEdgeFunction<{
        schedule?: Array<{ task_id: string; start_iso: string; end_iso: string }>;
      }>("generate-plan", {
        tasks: tasks.map((task) => ({
          id: task.id,
          title: task.title,
          estimated_minutes: task.estimated_minutes ?? 30,
          energy_required: task.energy_required ?? "medium",
          priority: task.priority ?? 3,
          deadline: task.deadline,
        })),
        currentEnergy: energy,
        peakHours: ["09:00", "11:30"],
        now: new Date().toISOString(),
      });
      const schedule = data.schedule ?? [];
      await Promise.all(
        schedule.map((slot) =>
          supabase
            .from("tasks")
            .update({ scheduled_start: slot.start_iso, scheduled_end: slot.end_iso })
            .eq("id", slot.task_id)
            .eq("user_id", user.id),
        ),
      );
      return schedule.length;
    },
    [fetchOpenTasks, user],
  );

  const addTask = useCallback(
    async (text: string) => {
      if (!user) throw new Error("Please sign in first.");
      const scheduledStart = parseClockDate(text) ?? periodDate(text);
      const cleanTitle = titleCase(stripTiming(text.replace(/^add task:?\s*/i, "")));
      if (!cleanTitle) throw new Error("Tell me the task name.");
      const scheduledEnd = scheduledStart ? new Date(scheduledStart.getTime() + 30 * 60_000) : null;
      const { data, error } = await supabase
        .from("tasks")
        .insert({
          user_id: user.id,
          title: cleanTitle,
          estimated_minutes: 30,
          energy_required: "medium",
          priority: 3,
          scheduled_start: scheduledStart?.toISOString() ?? null,
          scheduled_end: scheduledEnd?.toISOString() ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      if (scheduledStart && data?.id) {
        await requestPermission();
        await createReminder({
          taskId: data.id,
          title: cleanTitle,
          message: `Time to work on ${cleanTitle}.`,
          fireAt: scheduledStart,
        });
      }
      return scheduledStart
        ? `I've added ${cleanTitle} and scheduled it for ${formatClock(scheduledStart)}.`
        : `I've added ${cleanTitle} to your tasks.`;
    },
    [createReminder, requestPermission, user],
  );

  const setReminderFromVoice = useCallback(
    async (text: string) => {
      const minutes = parseDurationMinutes(text);
      const fireAt = parseClockDate(text);
      const rawTitle =
        text.match(/remind me to\s+(.+?)(?:\s+(?:in|after|at|by)\b|$)/i)?.[1] ??
        text.match(/wake me up(?:\s+(.+?))?(?:\s+(?:at|in|after)\b|$)/i)?.[1] ??
        "wake up";
      const title = titleCase(rawTitle === "wake up" ? "Wake up" : rawTitle);
      const target = fireAt ?? (minutes ? new Date(Date.now() + minutes * 60_000) : null);
      if (!target) throw new Error("Tell me when to remind you.");
      await requestPermission();
      const reminder = await createReminder({
        taskId: null,
        title,
        message: `Time to ${title.toLowerCase()}${title.toLowerCase().includes("chai") ? " ☕" : "."}`,
        fireAt: target,
      });
      if (!reminder) throw new Error("I couldn't save that reminder.");
      return fireAt
        ? `I've scheduled your ${title.toLowerCase()} reminder for ${formatClock(target)}.`
        : `I've scheduled your ${title.toLowerCase()} reminder for ${minutes} minutes.`;
    },
    [createReminder, requestPermission],
  );

  const logEnergy = useCallback(
    async (level: EnergyLevel) => {
      if (!user) throw new Error("Please sign in first.");
      const { error } = await supabase.from("energy_logs").insert({ user_id: user.id, level });
      if (error) throw error;
      const count = level === "low" ? await generatePlan(level).catch(() => 0) : 0;
      return count > 0
        ? "I've logged low energy and lightened your plan."
        : `I've logged your ${level} energy.`;
    },
    [generatePlan, user],
  );

  const moveTask = useCallback(
    async (text: string) => {
      if (!user) throw new Error("Please sign in first.");
      const target = parseClockDate(text) ?? periodDate(text);
      const taskName = text.match(/^move\s+(.+?)\s+(?:to|at|by)\s+/i)?.[1]?.trim();
      if (!target || !taskName) throw new Error("Tell me which task and when to move it.");
      const { data, error } = await supabase
        .from("tasks")
        .select("id, title, estimated_minutes")
        .eq("user_id", user.id)
        .neq("status", "done")
        .ilike("title", `%${taskName}%`)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error(`I couldn't find ${taskName}.`);
      const end = new Date(target.getTime() + (data.estimated_minutes ?? 30) * 60_000);
      const { error: updateError } = await supabase
        .from("tasks")
        .update({ scheduled_start: target.toISOString(), scheduled_end: end.toISOString() })
        .eq("id", data.id)
        .eq("user_id", user.id);
      if (updateError) throw updateError;
      return `I've moved ${data.title} to ${formatClock(target)}.`;
    },
    [user],
  );

  const suggestNow = useCallback(async () => {
    const tasks = await fetchOpenTasks();
    const now = Date.now();
    const next =
      tasks.find(
        (task) => task.scheduled_start && new Date(task.scheduled_start).getTime() >= now,
      ) ?? tasks[0];
    navigate({ to: "/today" });
    return next
      ? `Right now, start with ${next.title}. Keep it gentle and focused.`
      : "You're clear right now. Add a task or take a short reset.";
  }, [fetchOpenTasks, navigate]);

  const runCommand = useCallback(
    async (command: string) => {
      const text = command.trim();
      if (!text) return;
      setTranscript(text);
      setState("thinking");
      setResponse("");
      setError("");
      try {
        const lower = text.toLowerCase();
        let message = "";
        if (/\b(open|go to|show)\b.*\b(tasks?|coach|today|home|focus)\b/.test(lower)) {
          const route = lower.includes("coach")
            ? "/coach"
            : lower.includes("task")
              ? "/tasks"
              : lower.includes("focus")
                ? "/focus"
                : "/today";
          navigate({ to: route });
          message = `Opening ${route === "/today" ? "today" : route.slice(1)}.`;
        } else if (/^(remind me|wake me up)\b/.test(lower)) {
          message = await setReminderFromVoice(text);
        } else if (/^add task:?\b/.test(lower)) {
          message = await addTask(text);
        } else if (/^move\b/.test(lower)) {
          message = await moveTask(text);
        } else if (
          /\b(i feel tired|energy is low|my energy is low|tired|exhausted|drained)\b/.test(lower)
        ) {
          message = await logEnergy("low");
        } else if (/\b(energy is high|my energy is high|energized|energetic)\b/.test(lower)) {
          message = await logEnergy("high");
        } else if (/\b(plan my day|reschedule|reshape|schedule my day)\b/.test(lower)) {
          const count = await generatePlan(null);
          navigate({ to: "/today" });
          message =
            count > 0
              ? `I've reshaped ${count} tasks around your energy.`
              : "Add a few tasks first, then I'll plan your day.";
        } else if (/\b(what should i do now|what next|next task)\b/.test(lower)) {
          message = await suggestNow();
        } else {
          navigate({ to: "/coach" });
          message = "I heard you. I opened Coach so we can work through that together.";
        }
        respond(message);
      } catch (err) {
        const message =
          err instanceof EdgeFunctionError && err.status === 401
            ? "Your session expired. Please sign in again."
            : err instanceof Error
              ? err.message
              : "I couldn't complete that.";
        fail(message);
      }
    },
    [
      addTask,
      fail,
      generatePlan,
      logEnergy,
      moveTask,
      navigate,
      respond,
      setReminderFromVoice,
      suggestNow,
    ],
  );

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    if (state === "listening") setState("idle");
  }, [state]);

  const startListening = useCallback(async () => {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      fail("Voice input isn't supported in this browser.");
      return;
    }
    if (!user) {
      fail("Please sign in before using voice control.");
      return;
    }
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        stream.getTracks().forEach((track) => track.stop());
      }
      recognitionRef.current?.abort();
      finalTranscriptRef.current = "";
      setTranscript("");
      setResponse("");
      setError("");
      const recognition = new Ctor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.maxAlternatives = 3;
      recognition.onstart = () => setState("listening");
      recognition.onerror = (event) =>
        fail(
          event.error === "not-allowed"
            ? "Microphone permission is blocked."
            : "I couldn't hear that clearly.",
        );
      recognition.onresult = (event) => {
        let finalText = "";
        let interimText = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const chunk = (result[0] ?? result.item(0))?.transcript ?? "";
          if (result.isFinal) finalText += chunk;
          else interimText += chunk;
        }
        if (finalText)
          finalTranscriptRef.current = `${finalTranscriptRef.current} ${finalText}`.trim();
        setTranscript((finalTranscriptRef.current || interimText).trim());
      };
      recognition.onend = () => {
        const finalText = finalTranscriptRef.current.trim();
        recognitionRef.current = null;
        if (finalText) void runCommand(finalText);
        else setState((current) => (current === "listening" ? "idle" : current));
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      fail(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone permission is blocked."
          : "I couldn't start the microphone.",
      );
    }
  }, [fail, runCommand, user]);

  const value = useMemo<VoiceAssistantContextValue>(
    () => ({
      supported: Boolean(recognitionCtor()),
      state,
      transcript,
      response,
      error,
      settings,
      updateSettings,
      startListening,
      stopListening,
      runCommand,
    }),
    [
      error,
      response,
      runCommand,
      settings,
      startListening,
      state,
      stopListening,
      transcript,
      updateSettings,
    ],
  );

  return <VoiceAssistantContext.Provider value={value}>{children}</VoiceAssistantContext.Provider>;
}

export function useVoiceAssistant() {
  const ctx = useContext(VoiceAssistantContext);
  if (!ctx) throw new Error("useVoiceAssistant must be used within VoiceAssistantProvider");
  return ctx;
}
