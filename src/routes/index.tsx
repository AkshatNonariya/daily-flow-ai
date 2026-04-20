import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Sparkles, Activity, Heart, Sun } from "lucide-react";

export const Route = createFileRoute("/")({
  component: Landing,
});

function Landing() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) navigate({ to: "/today" });
  }, [user, loading, navigate]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-calm">
      {/* Soft background blobs */}
      <div className="pointer-events-none absolute -top-32 -right-24 h-96 w-96 rounded-full bg-gradient-dawn blur-3xl opacity-70" />
      <div className="pointer-events-none absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-secondary blur-3xl opacity-50" />

      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-6 py-10">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-soft">
              <Sun className="h-4 w-4" strokeWidth={2.4} />
            </div>
            <span className="font-display text-lg tracking-tight">Lumen</span>
          </div>
          <Link
            to="/auth"
            className="rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Sign in
          </Link>
        </header>

        <div className="mt-16 animate-fade-up">
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-primary/80">
            AI Life Manager
          </p>
          <h1 className="mt-4 text-5xl leading-[1.05] tracking-tight text-foreground">
            Plan your day around your <em className="not-italic text-primary">energy</em>, not your deadlines.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            A calm AI coach that schedules tasks for when you'll actually do them best — and gently reminds you to breathe.
          </p>
        </div>

        <div className="mt-10 grid gap-3 animate-fade-up" style={{ animationDelay: "120ms" }}>
          <FeatureRow
            icon={<Activity className="h-4 w-4" />}
            title="Energy-aware scheduling"
            desc="Hard work in your peaks. Easy stuff in your dips."
          />
          <FeatureRow
            icon={<Sparkles className="h-4 w-4" />}
            title="Conversational coach"
            desc="Say 'I'm tired' — your day reshapes itself."
          />
          <FeatureRow
            icon={<Heart className="h-4 w-4" />}
            title="Human-centered nudges"
            desc="Hydrate, stretch, rest. Productivity that lasts."
          />
        </div>

        <div className="mt-auto pt-12 animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Link
            to="/auth"
            className="flex w-full items-center justify-center rounded-full bg-primary px-6 py-4 text-base font-medium text-primary-foreground shadow-float transition-transform active:scale-[0.98]"
          >
            Begin your day
          </Link>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Free to start • No credit card
          </p>
        </div>
      </div>
    </div>
  );
}

function FeatureRow({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-surface/70 p-4 shadow-soft backdrop-blur">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
        {icon}
      </div>
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{desc}</p>
      </div>
    </div>
  );
}
