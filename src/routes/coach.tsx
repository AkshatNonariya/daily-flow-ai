import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { EdgeFunctionError, invokeEdgeFunction } from "@/lib/invoke-edge-function";
import { VoiceAssistantButton } from "@/components/VoiceAssistantButton";
import { Send, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/coach")({
  component: () => (
    <RequireAuth>
      <Coach />
    </RequireAuth>
  ),
});

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const STARTERS = [
  "Plan my day",
  "I feel tired — reschedule",
  "Help me focus",
  "What should I do now?",
];

function Coach() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Load history
  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from("chat_messages")
        .select("role, content")
        .eq("user_id", user.id)
        .in("role", ["user", "assistant"])
        .order("created_at", { ascending: true })
        .limit(50);
      setMessages((data ?? []) as Msg[]);
      setHistoryLoaded(true);
    })();
  }, [user]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streaming]);

  const send = async (text: string) => {
    if (streaming || !text.trim() || !user) return;
    const userMsg: Msg = { role: "user", content: text.trim() };
    setMessages((p) => [...p, userMsg]);
    setInput("");
    setStreaming(true);

    // Persist user message (fire-and-forget)
    supabase
      .from("chat_messages")
      .insert({ user_id: user.id, role: "user", content: userMsg.content });

    // Build context (include task IDs so the AI can act on them)
    const today = new Date();
    const dayStart = new Date(today);
    dayStart.setHours(0, 0, 0, 0);

    const [tasksRes, energyRes] = await Promise.all([
      supabase
        .from("tasks")
        .select("id, title, energy_required, estimated_minutes, status, scheduled_start")
        .eq("user_id", user.id)
        .neq("status", "done")
        .limit(15),
      supabase
        .from("energy_logs")
        .select("level")
        .eq("user_id", user.id)
        .gte("logged_at", dayStart.toISOString())
        .order("logged_at", { ascending: false })
        .limit(1),
    ]);

    const context = {
      tasks: tasksRes.data ?? [],
      energy: energyRes.data?.[0]?.level ?? null,
      time: today.toLocaleString(),
    };

    setMessages((p) => [...p, { role: "assistant", content: "" }]);

    try {
      const data = await invokeEdgeFunction<{
        message?: string;
        action?: { kind: string; count: number } | null;
      }>("coach-chat", { messages: [...messages, userMsg], context });

      const reply: string = (data?.message as string) ?? "I'm here.";
      const action = data?.action as { kind: string; count: number } | null;

      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { role: "assistant", content: reply };
        return next;
      });

      if (action?.kind === "reschedule" && action.count > 0) {
        toast.success(`Reshaped ${action.count} task${action.count === 1 ? "" : "s"}`);
      } else if (action?.kind === "clear" && action.count > 0) {
        toast.success(`Cleared ${action.count} from today`);
      }

      // Persist assistant message
      supabase.from("chat_messages").insert({
        user_id: user.id,
        role: "assistant",
        content: reply,
      });
    } catch (e) {
      const msg =
        e instanceof EdgeFunctionError
          ? e.status === 429
            ? "Slow down a sec — rate limit hit."
            : e.status === 402
              ? "AI credits exhausted. Top up in Settings → Workspace → Usage."
              : e.status === 401
                ? "Your session expired. Please sign in again."
                : e.message
          : e instanceof Error
            ? e.message
            : "Coach failed";
      toast.error(msg);
      setMessages((p) => p.slice(0, -1));
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="mx-auto flex h-screen max-w-md flex-col px-5 pt-[calc(env(safe-area-inset-top)+72px)]">
      <header className="animate-fade-up">
        <h1 className="text-3xl tracking-tight text-foreground">Coach</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your calm AI companion. Speak freely.</p>
      </header>

      <div className="mt-4 animate-fade-up" style={{ animationDelay: "60ms" }}>
        <VoiceAssistantButton label="Speak a command" />
      </div>

      <div ref={scrollRef} className="mt-5 flex-1 space-y-3 overflow-y-auto pb-4">
        {!historyLoaded ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-3xl bg-gradient-dawn p-6 text-center shadow-soft">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-soft">
              <Sparkles className="h-5 w-5" />
            </div>
            <p className="font-display text-xl tracking-tight text-foreground">
              Hi. How are you feeling today?
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Tell me what's on your mind, or pick a starter below.
            </p>
          </div>
        ) : (
          messages.map((m, i) => <Bubble key={i} msg={m} />)
        )}
        {streaming && messages[messages.length - 1]?.content === "" && (
          <div className="flex justify-start">
            <div className="rounded-3xl rounded-bl-sm bg-surface px-4 py-3 shadow-soft">
              <div className="flex gap-1">
                <span
                  className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground"
                  style={{ animationDelay: "0ms" }}
                />
                <span
                  className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground"
                  style={{ animationDelay: "150ms" }}
                />
                <span
                  className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground"
                  style={{ animationDelay: "300ms" }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {messages.length === 0 && historyLoaded && (
        <div className="mb-3 flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s}
              onClick={() => send(s)}
              disabled={streaming}
              className="rounded-full bg-secondary px-3.5 py-2 text-xs font-medium text-secondary-foreground transition-transform active:scale-95"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="sticky bottom-[calc(env(safe-area-inset-bottom)+64px)] flex items-end gap-2 pb-3"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder="Say anything…"
          rows={1}
          disabled={streaming}
          className="flex-1 resize-none rounded-3xl border border-border bg-surface px-4 py-3 text-base text-foreground outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-float active:scale-95 disabled:opacity-50"
          aria-label="Send"
        >
          {streaming ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
        </button>
      </form>
    </div>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"} animate-fade-up`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-3xl px-4 py-3 text-[15px] leading-relaxed shadow-soft ${
          isUser
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "rounded-bl-sm bg-surface text-foreground"
        }`}
      >
        {msg.content}
      </div>
    </div>
  );
}
