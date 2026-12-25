# Daily Flow AI

An AI-powered personal productivity application for organizing tasks around energy, priorities and schedules. The frontend provides task planning, focus tracking and an AI coach, with Supabase-backed authentication and user-scoped data.

## Architecture

```mermaid
flowchart LR
  A[React / TanStack Start] --> B[Supabase Auth]
  A --> C[User-scoped database access]
  A --> D[Authenticated AI Edge Functions]
  D --> E[AI gateway]
  C --> F[PostgreSQL with RLS]
  D --> F
```

## Development

Requires a compatible Node.js 22+ environment and npm.

```sh
cp .env.example .env
# Fill in the public Supabase configuration for your own project.
npm ci
npm run dev
```

If npm reports an out-of-sync lockfile, regenerate and review it with `npm install --package-lock-only --ignore-scripts` before committing the update. Do not bypass a lockfile error in CI.

## Quality checks

```sh
python3 scripts/secret_guard.py
npm run lint
npm audit --package-lock-only --audit-level=high
```

The GitHub workflow runs these checks on changes and on a weekly schedule. It does not call paid AI services or deploy the app. The local build requires environment configuration; see [Security and environment setup](SECURITY.md).

## Deployment notes

The connected managed backend must have the environment variables and authenticated Edge Functions deployed. Repository tests do not establish the live database's security status.
