// Drizzle typed mirror of the Postgres foundation schema.
// The authoritative DDL + RLS lives in supabase/migrations/. This file is the
// typed source for queries only; keep it in sync with that migration (or run
// `pnpm db:pull` to re-introspect once the database is up).

import {
  pgTable,
  pgEnum,
  uuid,
  text,
  date,
  numeric,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core'

export const appRole = pgEnum('app_role', ['owner', 'trainer', 'client', 'admin'])
export const clientType = pgEnum('client_type', ['in_person', 'virtual', 'hybrid'])
export const memberStatus = pgEnum('member_status', ['active', 'invited', 'inactive'])
export const invitationStatus = pgEnum('invitation_status', [
  'pending',
  'accepted',
  'expired',
  'revoked',
])

// 1:1 with auth.users (id references auth.users.id — managed by Supabase Auth).
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  email: text('email'),
  fullName: text('full_name'),
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  gender: text('gender'),
  birthDate: date('birth_date'),
  heightCm: numeric('height_cm', { precision: 5, scale: 2 }),
  weightKg: numeric('weight_kg', { precision: 5, scale: 2 }),
  goals: text('goals'),
  limitations: text('limitations'),
  trainingFrequency: text('training_frequency'),
  clientType: clientType('client_type'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  branding: jsonb('branding').notNull().default({ theme: 'dark' }),
  locations: jsonb('locations').notNull().default([]),
  policies: jsonb('policies').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const tenantMembers = pgTable(
  'tenant_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: appRole('role').notNull(),
    status: memberStatus('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tenant_members_tenant_user_unique').on(t.tenantId, t.userId),
    index('tenant_members_tenant_idx').on(t.tenantId),
    index('tenant_members_user_idx').on(t.userId),
  ],
)

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email'),
    phone: text('phone'),
    role: appRole('role').notNull().default('client'),
    invitedBy: uuid('invited_by').references(() => profiles.id, { onDelete: 'set null' }),
    token: uuid('token').notNull().unique().defaultRandom(),
    status: invitationStatus('status').notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('invitations_tenant_status_idx').on(t.tenantId, t.status)],
)

export type Profile = typeof profiles.$inferSelect
export type Tenant = typeof tenants.$inferSelect
export type TenantMember = typeof tenantMembers.$inferSelect
export type Invitation = typeof invitations.$inferSelect
