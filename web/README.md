# web/

The Untapped Potential app: Next.js 16 with Supabase, deployed on Vercel with this folder as its
root directory. The project overview, screenshots and setup steps are in the
[top-level README](../README.md).

```bash
pnpm install
pnpm db:start && pnpm db:reset && pnpm seed   # local Supabase (Docker), schema, dev data
pnpm dev                                      # http://localhost:3000
pnpm typecheck && pnpm lint && pnpm build
pnpm verify:all                               # every verify:* suite
```

Migrations live in [`supabase/migrations/`](supabase/migrations/), and the cron schedules and
region pin in [`vercel.json`](vercel.json).
