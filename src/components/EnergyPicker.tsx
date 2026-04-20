import { cn } from "@/lib/utils";

type Level = "low" | "medium" | "high";

interface Props {
  value: Level | null;
  onChange: (l: Level) => void;
  size?: "sm" | "lg";
}

const opts: { value: Level; label: string; emoji: string }[] = [
  { value: "low", label: "Low", emoji: "🌙" },
  { value: "medium", label: "Steady", emoji: "🌤" },
  { value: "high", label: "High", emoji: "⚡️" },
];

export function EnergyPicker({ value, onChange, size = "lg" }: Props) {
  return (
    <div className={cn("grid grid-cols-3 gap-2", size === "lg" ? "" : "")}>
      {opts.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-2xl border-2 transition-all active:scale-95",
              size === "lg" ? "py-4" : "py-2.5",
              active
                ? "border-primary bg-secondary shadow-soft"
                : "border-transparent bg-surface-elevated hover:border-border"
            )}
            style={
              active
                ? {
                    borderColor:
                      o.value === "low"
                        ? "var(--energy-low)"
                        : o.value === "medium"
                          ? "var(--energy-medium)"
                          : "var(--energy-high)",
                  }
                : undefined
            }
          >
            <span className={cn(size === "lg" ? "text-2xl" : "text-lg")}>{o.emoji}</span>
            <span
              className={cn(
                "font-medium",
                size === "lg" ? "text-sm" : "text-xs",
                active ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const energyColorVar = (l: Level) =>
  l === "low" ? "var(--energy-low)" : l === "medium" ? "var(--energy-medium)" : "var(--energy-high)";
