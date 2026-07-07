// Drizzle client over postgres.js, for server-side typed queries that need more
// than the Supabase client (joins, transactions). Row-Level Security still applies
// when connecting as an authenticated role; use the service-role connection only
// in trusted server code (cron, admin tasks).

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error('DATABASE_URL is not set')
}

// `prepare: false` is required for Supabase's transaction pooler (pgbouncer).
const client = postgres(connectionString, { prepare: false })

export const db = drizzle(client, { schema })
export { schema }
