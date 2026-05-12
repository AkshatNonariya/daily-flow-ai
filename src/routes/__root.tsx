import {
  Outlet,
  Link,
  createRootRoute,
  HeadContent,
  Scripts,
  useLocation,
} from "@tanstack/react-router";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/hooks/useAuth";
import { ReminderProvider } from "@/hooks/useReminders";
import { VoiceAssistantProvider } from "@/hooks/useVoiceAssistant";
import { ThemeProvider, useTheme } from "@/hooks/useTheme";
import { Home, ListTodo, Timer, Sparkles, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-display text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          That page doesn't exist. Take a breath and head back home.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-soft transition-transform hover:scale-[1.02]"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, maximum-scale=1" },
      { title: "AI Life Manager — Energy-Based Productivity" },
      {
        name: "description",
        content:
          "Plan your day around your energy, not just deadlines. AI-powered scheduling, smart breaks, and gentle nudges.",
      },
      { name: "theme-color", content: "#f9faf7" },
      { property: "og:title", content: "AI Life Manager — Energy-Based Productivity" },
      {
        property: "og:description",
        content: "Energy-based productivity OS — your calm AI coach for the day.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:title", content: "AI Life Manager — Energy-Based Productivity" },
      { name: "description", content: "Lumen is your calm, intelligent voice companion inside the app — a hands-free assistant that helps you plan your day, manage tasks, set reminders, and check in" },
      { property: "og:description", content: "Lumen is your calm, intelligent voice companion inside the app — a hands-free assistant that helps you plan your day, manage tasks, set reminders, and check in" },
      { name: "twitter:description", content: "Lumen is your calm, intelligent voice companion inside the app — a hands-free assistant that helps you plan your day, manage tasks, set reminders, and check in" },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/0ae06ae8-5d91-46ca-a5e1-b0e404ddb71f/id-preview-711d8133--71bcc655-9f3c-4527-b4ac-9ef2d2012664.lovable.app-1777364653921.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/0ae06ae8-5d91-46ca-a5e1-b0e404ddb71f/id-preview-711d8133--71bcc655-9f3c-4527-b4ac-9ef2d2012664.lovable.app-1777364653921.png" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      aria-label="Toggle theme"
      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-elevated text-muted-foreground shadow-soft transition-colors hover:text-foreground"
    >
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

const navItems = [
  { to: "/today", label: "Today", icon: Home },
  { to: "/tasks", label: "Tasks", icon: ListTodo },
  { to: "/focus", label: "Focus", icon: Timer },
  { to: "/coach", label: "Coach", icon: Sparkles },
] as const;

function BottomNav() {
  const location = useLocation();
  const path = location.pathname;
  const hide = path === "/" || path.startsWith("/auth");
  if (hide) return null;
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-surface/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-md items-stretch justify-between px-2 py-1.5">
        {navItems.map(({ to, label, icon: Icon }) => {
          const active = path === to || path.startsWith(to + "/");
          return (
            <Link
              key={to}
              to={to}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-2 py-2 transition-colors"
            >
              <Icon
                className={`h-5 w-5 transition-colors ${active ? "text-primary" : "text-muted-foreground"}`}
                strokeWidth={active ? 2.4 : 1.8}
              />
              <span
                className={`text-[10px] font-medium tracking-wide ${active ? "text-primary" : "text-muted-foreground"}`}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function TopBar() {
  const location = useLocation();
  if (location.pathname === "/" || location.pathname.startsWith("/auth")) return null;
  return (
    <div className="fixed top-0 left-0 right-0 z-30 border-b border-border/60 bg-surface/80 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-md items-center justify-between px-5 py-3">
        <Link to="/today" className="font-display text-lg tracking-tight text-foreground">
          Lumen
        </Link>
        <ThemeToggle />
      </div>
    </div>
  );
}

function RootComponent() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <ReminderProvider>
          <VoiceAssistantProvider>
            <div className="min-h-screen bg-background">
              <TopBar />
              <main className={mounted ? "" : "opacity-0"}>
                <Outlet />
              </main>
              <BottomNav />
            </div>
            <Toaster position="top-center" />
          </VoiceAssistantProvider>
        </ReminderProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
