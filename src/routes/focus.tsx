import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { useEffect, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Coffee, Droplet, Wind } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/focus")({
  component: () => (
    <RequireAuth>
      <Focus />
    </RequireAuth>
  ),
});

type Mode = "focus" | "break";

const PRESETS: { focus: number; brk: number; label: string }[] = [
  { focus: 25, brk: 5, label: "Classic 25/5" },
  { focus: 50, brk: 10, label: "Deep 50/10" },
  { focus: 90, brk: 20, label: "Flow 90/20" },
];

function fmt(s: number) {
  const m = Math.floor(s / 60).toString().padStart(2, "0");
  const r = (s % 60).toString().padStart(2, "0");
  return `${m}:${r}`;
}

function Focus() {
  const [presetIdx, setPresetIdx] = useState(0);
  const preset = PRESETS[presetIdx];
  const [mode, setMode] = useState<Mode>("focus");
  const [secondsLeft, setSecondsLeft] = useState(preset.focus * 60);
  const [running, setRunning] = useState(false);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    setSecondsLeft((mode === "focus" ? preset.focus : preset.brk) * 60);
    setRunning(false);
  }, [presetIdx, mode, preset.focus, preset.brk]);

  useEffect(() => {
    if (!running) {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(intervalRef.current!);
          setRunning(false);
          if (mode === "focus") {
            toast.success("Focus block done — take a breath 🌿");
            setMode("break");
          } else {
            toast.success("Break done — ready when you are");
            setMode("focus");
          }
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [running, mode]);

  const totalSeconds = (mode === "focus" ? preset.focus : preset.brk) * 60;
  const progress = 1 - secondsLeft / totalSeconds;
  const radius = 130;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="mx-auto max-w-md px-5 pb-32 pt-[calc(env(safe-area-inset-top)+72px)]">
      <header className="animate-fade-up">
        <h1 className="text-3xl tracking-tight text-foreground">Focus</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "focus" ? "Single task. No tabs. Just flow." : "Look away. Stretch. Sip water."}
        </p>
      </header>

      {/* Mode toggle */}
      <div className="mt-6 grid grid-cols-2 rounded-full bg-surface p-1 shadow-soft">
        {(["focus", "break"] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`rounded-full py-2 text-sm font-medium transition-colors ${
              mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            {m === "focus" ? "Focus" : "Break"}
          </button>
        ))}
      </div>

      {/* Timer ring */}
      <div className="relative mx-auto mt-10 flex h-80 w-80 items-center justify-center">
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 320 320">
          <circle
            cx="160"
            cy="160"
            r={radius}
            fill="none"
            stroke="var(--color-muted)"
            strokeWidth="8"
          />
          <circle
            cx="160"
            cy="160"
            r={radius}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - progress)}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
        <div className={`text-center ${running ? "animate-breathe" : ""}`}>
          <p className="font-display text-7xl tracking-tight tabular-nums text-foreground">
            {fmt(secondsLeft)}
          </p>
          <p className="mt-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {mode === "focus" ? "Deep work" : "Recovery"}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-8 flex items-center justify-center gap-4">
        <button
          onClick={() => {
            setSecondsLeft(totalSeconds);
            setRunning(false);
          }}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-muted-foreground shadow-soft active:scale-95"
          aria-label="Reset"
        >
          <RotateCcw className="h-5 w-5" />
        </button>
        <button
          onClick={() => setRunning((r) => !r)}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-float active:scale-95"
          aria-label={running ? "Pause" : "Start"}
        >
          {running ? <Pause className="h-6 w-6" /> : <Play className="ml-1 h-6 w-6" />}
        </button>
        <button
          onClick={() => setPresetIdx((i) => (i + 1) % PRESETS.length)}
          className="flex h-12 items-center justify-center rounded-full bg-surface px-4 text-xs font-medium text-muted-foreground shadow-soft active:scale-95"
        >
          {preset.label}
        </button>
      </div>

      {/* Wellness nudges */}
      <section className="mt-12">
        <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Quick nudges
        </h3>
        <div className="grid grid-cols-3 gap-3">
          <Nudge icon={<Droplet className="h-5 w-5" />} label="Hydrate" toastMsg="Sip a glass of water 💧" />
          <Nudge icon={<Wind className="h-5 w-5" />} label="Breathe" toastMsg="4-7-8 breathing for 1 minute" />
          <Nudge icon={<Coffee className="h-5 w-5" />} label="Stretch" toastMsg="Stand, roll shoulders, walk 30s" />
        </div>
      </section>
    </div>
  );
}

function Nudge({ icon, label, toastMsg }: { icon: React.ReactNode; label: string; toastMsg: string }) {
  return (
    <button
      onClick={() => toast(toastMsg)}
      className="flex flex-col items-center gap-2 rounded-2xl bg-surface p-4 shadow-soft active:scale-95"
    >
      <span className="text-primary">{icon}</span>
      <span className="text-xs font-medium text-foreground">{label}</span>
    </button>
  );
}
