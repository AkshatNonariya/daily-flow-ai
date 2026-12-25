import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

/**
 * Authenticate a signed-in user against Supabase Auth before invoking paid AI.
 * A project publishable/anon key alone is not a user session.
 */
export async function requireUser(req: Request, corsHeaders: HeadersInit) {
  const jsonHeaders = new Headers(corsHeaders);
  jsonHeaders.set("Content-Type", "application/json");
  const unauthorized = () =>
    new Response(JSON.stringify({ error: "Unauthorized: sign in to continue." }), {
      status: 401,
      headers: jsonHeaders,
    });

  const header = req.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) return unauthorized();

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) {
    console.error("Supabase authentication configuration is missing.");
    return new Response(JSON.stringify({ error: "Authentication service unavailable." }), {
      status: 503,
      headers: jsonHeaders,
    });
  }

  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  try {
    const { data, error } = await supabase.auth.getUser(match[1]);
    if (error || !data.user) return unauthorized();
    // Use the same user-scoped client for database calls so RLS remains enforced.
    return { supabase, user: data.user };
  } catch {
    return new Response(JSON.stringify({ error: "Authentication service unavailable." }), {
      status: 503,
      headers: jsonHeaders,
    });
  }
}
