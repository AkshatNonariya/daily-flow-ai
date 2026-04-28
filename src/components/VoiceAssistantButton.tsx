import { Loader2, Mic, MicOff, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import {
  VOICE_STYLES,
  type ResponseLength,
  useVoiceAssistant,
  type VoiceStyle,
} from "@/hooks/useVoiceAssistant";

interface VoiceAssistantButtonProps {
  label?: string;
  compact?: boolean;
}

export function VoiceAssistantButton({
  label = "Voice assistant",
  compact = false,
}: VoiceAssistantButtonProps) {
  const {
    supported,
    state,
    transcript,
    response,
    error,
    settings,
    updateSettings,
    startListening,
    stopListening,
  } = useVoiceAssistant();
  const listening = state === "listening";
  const thinking = state === "thinking";
  const active = listening || thinking || transcript || response || error;

  return (
    <div className={compact ? "relative" : "w-full"}>
      <button
        type="button"
        onClick={listening ? stopListening : startListening}
        disabled={thinking}
        className={
          compact
            ? `relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-float transition-transform active:scale-95 disabled:opacity-60 ${listening ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"}`
            : `flex w-full items-center justify-center gap-2 rounded-full px-6 py-4 text-base font-medium shadow-float transition-transform active:scale-[0.98] disabled:opacity-60 ${listening ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"}`
        }
        aria-label={label}
      >
        {listening && <span className="absolute inset-0 animate-ping rounded-full bg-primary/30" />}
        {thinking ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : listening ? (
          <MicOff className="h-5 w-5" />
        ) : (
          <Mic className="h-5 w-5" />
        )}
        {!compact && <span>{listening ? "Listening…" : thinking ? "Thinking…" : label}</span>}
      </button>

      {!compact && (
        <div className="mt-3 rounded-3xl border border-border bg-surface p-4 shadow-soft">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {settings.muted ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}{" "}
              Lumen voice
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ muted: !settings.muted })}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-secondary-foreground transition-transform active:scale-95"
              aria-label={settings.muted ? "Unmute voice" : "Mute voice"}
            >
              {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
          {active && (
            <p className="mt-2 min-h-5 text-sm text-foreground">
              {transcript ||
                (supported
                  ? "Say a command like “Remind me to drink chai in 10 minutes.”"
                  : "Voice input is not supported in this browser.")}
            </p>
          )}
          {(response || error) && (
            <p className={`mt-2 text-sm ${error ? "text-destructive" : "text-primary"}`}>
              {error || response}
            </p>
          )}
          <div className="mt-4 space-y-4 border-t border-border pt-4">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Voice settings
            </div>
            <div className="grid grid-cols-2 gap-2">
              {VOICE_STYLES.map((voice) => (
                <button
                  key={voice.value}
                  type="button"
                  onClick={() => updateSettings({ style: voice.value as VoiceStyle })}
                  className={`rounded-2xl border px-3 py-2 text-left transition-colors ${settings.style === voice.value ? "border-primary bg-secondary text-secondary-foreground" : "border-border bg-background text-foreground"}`}
                >
                  <span className="block text-xs font-semibold">{voice.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{voice.intro}</span>
                </button>
              ))}
            </div>
            <div className="grid gap-3">
              <LabeledRange
                label="Speed"
                value={settings.speed}
                min={0.75}
                max={1.2}
                step={0.01}
                onChange={(speed) => updateSettings({ speed })}
              />
              <LabeledRange
                label="Pitch"
                value={settings.pitch}
                min={0.75}
                max={1.25}
                step={0.01}
                onChange={(pitch) => updateSettings({ pitch })}
              />
            </div>
            <div className="flex gap-2">
              {(["brief", "balanced", "detailed"] as ResponseLength[]).map((length) => (
                <button
                  key={length}
                  type="button"
                  onClick={() => updateSettings({ responseLength: length })}
                  className={`flex-1 rounded-full px-3 py-2 text-xs font-medium capitalize ${settings.responseLength === length ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}
                >
                  {length}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LabeledRange({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-1 text-xs font-medium text-muted-foreground">
      <span className="flex items-center justify-between">
        <span>{label}</span>
        <span>{value.toFixed(2)}×</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        className="accent-primary"
      />
    </label>
  );
}
