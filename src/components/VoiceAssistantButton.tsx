import { Loader2, Mic, MicOff, Volume2 } from "lucide-react";
import { useVoiceAssistant } from "@/hooks/useVoiceAssistant";

interface VoiceAssistantButtonProps {
  label?: string;
  compact?: boolean;
}

export function VoiceAssistantButton({
  label = "Voice assistant",
  compact = false,
}: VoiceAssistantButtonProps) {
  const { supported, state, transcript, response, error, startListening, stopListening } =
    useVoiceAssistant();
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

      {active && !compact && (
        <div className="mt-3 rounded-2xl border border-border bg-surface p-4 shadow-soft">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <Volume2 className="h-3.5 w-3.5" /> Lumen voice
          </div>
          <p className="mt-2 min-h-5 text-sm text-foreground">
            {transcript ||
              (supported
                ? "Say a command like “Remind me to drink chai in 10 minutes.”"
                : "Voice input is not supported in this browser.")}
          </p>
          {(response || error) && (
            <p className={`mt-2 text-sm ${error ? "text-destructive" : "text-primary"}`}>
              {error || response}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
