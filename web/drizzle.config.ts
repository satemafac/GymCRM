import { defineConfig } from 'drizzle-kit'

// Supabase owns migrations (supabase/migrations/). This config is for typed-query
// tooling and `drizzle-kit pull` introspection to keep src/db/schema.ts in sync.
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  // Our tables live in `public`; Supabase's auth/storage schemas are managed separately.
  schemaFilter: ['public'],
  verbose: true,
  strict: true,
})
