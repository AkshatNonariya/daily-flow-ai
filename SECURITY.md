# Security and environment setup

## Local development and deployment

1. Copy `.env.example` to `.env`. Obtain your application's public Supabase URL,
   project ID and publishable (or legacy anon) key from the project's dashboard.
2. Keep `.env` out of Git. Set public `VITE_*` values in your build environment
   and `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` in the server environment too.
3. If server-only functionality requires `SUPABASE_SERVICE_ROLE_KEY`, configure
   it exclusively in a trusted server secret store. Never use it in a browser.
4. Configure `LOVABLE_API_KEY` in the Supabase Edge Functions secrets store,
   not in source or public frontend environment variables.
5. Rebuild/redeploy the web app with the configured variables after pulling this
   change. Existing deployments may already have the necessary variables.

## Data and API protection

- A Supabase publishable or legacy anon key is designed for public clients.
  It does not grant administrative privileges. Enable and maintain restrictive
  row-level security (RLS) policies and least-privilege database grants.
- Never expose a Supabase service-role/secret key, database password or paid AI
  gateway key. If one is exposed, revoke/rotate it promptly, audit use, and
  assess whether a Git history rewrite is warranted.
- Both `coach-chat` and `generate-plan` must validate a real Supabase user
  access token before reading request bodies or invoking the AI gateway.
  Platform `verify_jwt = false` is retained for signing-key compatibility;
  the handlers explicitly verify the token with Supabase Auth.
- Deploy both updated functions to make server-side enforcement live.
  Verify that a request without a user token or with only an anon key returns
  HTTP 401, and that a legitimate signed-in user can use the feature.
- Apply and verify the checked-in RLS migrations in the deployed database.
  The repository contains RLS policies but cannot prove the live policies.
- Monitor usage and add appropriate per-user rate limits before public launch.

See the official [Supabase API key guide](https://supabase.com/docs/guides/getting-started/api-keys)
and [data security guide](https://supabase.com/docs/guides/database/secure-data).
