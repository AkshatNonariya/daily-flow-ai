// Generate an optimized daily plan using Lovable AI structured output (tool calling)
import { requireUser } from "../_shared/require-user.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface InTask {
  id: string;
  title: string;
  estimated_minutes: number;
  energy_required: "low" | "medium" | "high";
  priority: number;
  deadline: string | null;
}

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
    const {
      tasks,
      currentEnergy,
      peakHours,
      now,
    } = (await req.json()) as {
      tasks: InTask[];
      currentEnergy: "low" | "medium" | "high" | null;
      peakHours: string[]; // ["09:00","11:00"]
      now: string; // ISO
    };

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    if (!tasks || tasks.length === 0) {
      return new Response(JSON.stringify({ schedule: [] }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const systemPrompt = `You are an energy-aware daily planner.
Schedule the user's tasks for TODAY based on:
- High-energy tasks → user's peak hours (${peakHours.join(" – ")})
- Low-energy tasks → afternoon slumps or after high-effort blocks
- Insert 10–15 min breaks every 60–90 min of focused work
- Respect priority and deadlines
- Current local time is ${now}; only schedule from now onward, until 22:00 local
- Current user energy: ${currentEnergy ?? "unknown"}
- Each block is one task, with start_iso (ISO 8601, same day), end_iso, and a short reason (≤12 words)

Output ONLY through the schedule_day tool. Do not invent tasks; use only provided task ids.`;

    const userPrompt = `Tasks:\n${JSON.stringify(tasks, null, 2)}`;

    const response = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "schedule_day",
                description: "Return the optimized schedule for the user's day.",
                parameters: {
                  type: "object",
                  properties: {
                    schedule: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          task_id: { type: "string" },
                          start_iso: { type: "string" },
                          end_iso: { type: "string" },
                          reason: { type: "string" },
                        },
                        required: ["task_id", "start_iso", "end_iso", "reason"],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ["schedule"],
                  additionalProperties: false,
                },
              },
            },
          ],
          tool_choice: { type: "function", function: { name: "schedule_day" } },
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit reached. Please try again in a moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Add funds in Settings → Workspace → Usage." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errText = await response.text();
      console.error("AI gateway error:", response.status, errText);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const toolCall = data?.choices?.[0]?.message?.tool_calls?.[0];
    const args = toolCall?.function?.arguments;
    let parsed: { schedule: Array<{ task_id: string; start_iso: string; end_iso: string; reason: string }> } = { schedule: [] };
    if (typeof args === "string") {
      try { parsed = JSON.parse(args); } catch { parsed = { schedule: [] }; }
    } else if (args && typeof args === "object") {
      parsed = args;
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-plan error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
