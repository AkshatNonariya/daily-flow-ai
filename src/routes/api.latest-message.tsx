import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";
import type { Database } from "@/integrations/supabase/types";

export const Route = createFileRoute("/api/latest-message")({
  component: () => null,
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authHeader = request.headers.get("authorization");
        const supabaseUrl = process.env.SUPABASE_URL;
        const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

        if (!authHeader?.startsWith("Bearer ")) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (!supabaseUrl || !publishableKey) {
          return Response.json({ error: "Missing backend configuration" }, { status: 500 });
        }

        const supabase = createClient<Database>(supabaseUrl, publishableKey, {
          global: { headers: { Authorization: authHeader } },
          auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
        });

        const { data, error } = await supabase
          .from("chat_messages")
          .select("id, role, content, created_at")
          .in("role", ["user", "assistant"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (error) {
          return Response.json({ error: error.message }, { status: 500 });
        }

        return Response.json({ message: data ?? null }, { status: 200 });
      },
    },
  },
});