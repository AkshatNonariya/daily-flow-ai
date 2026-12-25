// AI Coach chat — Lovable AI Gateway with tool-calling for live schedule edits
// The coach can:
//   - chat empathetically (default)
//   - call reschedule_tasks() to actually move task time blocks
//   - call clear_schedule() to wipe scheduled_start/end on tasks
// All DB writes happen server-side via the user's auth token (RLS-scoped).

import { requireUser } from "../_shared/require-user.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface Msg {
  role: "user" | "assistant" | "system";
  content: string;
}

interface TaskCtx {
  id: string;
  title: string;
  energy_required: "low" | "medium" | "high" | null;
  estimated_minutes: number | null;
  status: string;
  scheduled_start: string | null;
}

const tools = [
  {
    type: "function",
    function: {
      name: "reschedule_tasks",
      description:
        "Move one or more tasks to new time blocks today. Use whenever the user asks to reschedule, push, delay, move, or rebuild their day. Only use task IDs provided in the context.",
      parameters: {
        type: "object",
        properties: {
          updates: {
            type: "array",
            items: {
              type: "object",
              properties: {
                task_id: { type: "string", description: "Existing task id from context" },
                start_iso: { type: "string", description: "ISO 8601 start time, today" },
                end_iso: { type: "string", description: "ISO 8601 end time, today" },
              },
              required: ["task_id", "start_iso", "end_iso"],
              additionalProperties: false,
            },
          },
          message: {
            type: "string",
            description:
              "Short, warm 1–2 sentence confirmation to show the user. No emoji unless it adds warmth.",
          },
        },
        required: ["updates", "message"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "clear_schedule",
      description:
        "Unschedule given tasks (clear their scheduled_start / scheduled_end). Use when the user wants to drop, cancel, or postpone tasks out of today.",
      parameters: {
        type: "object",
        properties: {
          task_ids: { type: "array", items: { type: "string" } },
          message: { type: "string" },
        },
        required: ["task_ids", "message"],
        additionalProperties: false,
      },
    },
  },
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed." }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json", Allow: "POST, OPTIONS" },
    });
  }

  try {
    const auth = await requireUser(req, corsHeaders);
    if (auth instanceof Response) return auth;
    const { supabase } = auth;
    const { messages, context } = (await req.json()) as {
      messages: Msg[];
      context?: { tasks?: TaskCtx[]; energy?: string | null; time?: string };
    };

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const taskCtx = context?.tasks ?? [];
    const systemPrompt = `You are the AI Coach inside "AI Life Manager" — a calm, empathetic productivity companion focused on **human energy**, not just deadlines.

Tone: warm, concise, supportive. 1–3 short sentences. Light emoji max 1, only if it adds warmth.

You can take real action when the user asks you to reschedule, push, delay, move, drop, or rebuild their day. In those cases you MUST call the appropriate tool (reschedule_tasks or clear_schedule) using the provided task IDs and ISO timestamps for TODAY (${context?.time ?? "now"}). Match high-energy tasks to user's high-energy windows; push easier work into low-energy slumps. Insert at most one task per time block. Never invent task IDs.

If the user is just venting, asking for advice, or making small talk, respond conversationally — do NOT call a tool.

Current context:
- Local time: ${context?.time ?? "unknown"}
- Current energy: ${context?.energy ?? "not logged"}
- Active tasks (use these IDs only):
${JSON.stringify(taskCtx, null, 2).slice(0, 1500)}`;

    // ---- Round 1: ask AI (non-streaming, so we can detect tool calls) ----
    const aiReq = async (msgs: unknown[]) =>
      fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: msgs,
          tools,
          tool_choice: "auto",
        }),
      });

    const initial = await aiReq([
      { role: "system", content: systemPrompt },
      ...messages,
    ]);

    if (!initial.ok) {
      if (initial.status === 429)
        return new Response(JSON.stringify({ error: "Rate limit reached. Try again in a moment." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      if (initial.status === 402)
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Top up in Settings → Workspace → Usage." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      const t = await initial.text();
      console.error("AI gateway error", initial.status, t);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await initial.json();
    const choice = data?.choices?.[0]?.message;
    const toolCall = choice?.tool_calls?.[0];

    let actionsApplied: { kind: string; count: number } | null = null;
    let finalText: string = choice?.content ?? "";

    if (toolCall) {
      const fnName = toolCall.function?.name;
      let args: Record<string, unknown> = {};
      try {
        args = typeof toolCall.function?.arguments === "string"
          ? JSON.parse(toolCall.function.arguments)
          : toolCall.function?.arguments ?? {};
      } catch {
        args = {};
      }

      // Whitelist: only mutate task IDs that belong to context (user's own tasks)
      const allowedIds = new Set(taskCtx.map((t) => t.id));

      if (fnName === "reschedule_tasks") {
        const updates = (args.updates as Array<{ task_id: string; start_iso: string; end_iso: string }>) ?? [];
        const safe = updates.filter((u) => allowedIds.has(u.task_id));
        await Promise.all(
          safe.map((u) =>
            supabase
              .from("tasks")
              .update({ scheduled_start: u.start_iso, scheduled_end: u.end_iso })
              .eq("id", u.task_id)
          )
        );
        actionsApplied = { kind: "reschedule", count: safe.length };
        finalText = (args.message as string) || `Done — moved ${safe.length} task${safe.length === 1 ? "" : "s"}.`;
      } else if (fnName === "clear_schedule") {
        const ids = ((args.task_ids as string[]) ?? []).filter((id) => allowedIds.has(id));
        if (ids.length > 0) {
          await supabase
            .from("tasks")
            .update({ scheduled_start: null, scheduled_end: null })
            .in("id", ids);
        }
        actionsApplied = { kind: "clear", count: ids.length };
        finalText = (args.message as string) || `Cleared ${ids.length} task${ids.length === 1 ? "" : "s"} from today.`;
      }
    }

    if (!finalText) {
      finalText = "I'm here. What's on your mind?";
    }

    return new Response(
      JSON.stringify({ message: finalText, action: actionsApplied }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("coach-chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
