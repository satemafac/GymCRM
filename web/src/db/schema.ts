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
  integer,
  smallint,
  time,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  primaryKey,
  index,
} from 'drizzle-orm/pg-core'

export const appRole = pgEnum('app_role', ['owner', 'trainer', 'client', 'admin'])
export const setType = pgEnum('set_type', ['working', 'warmup', 'drop', 'failure'])
export const clientType = pgEnum('client_type', ['in_person', 'virtual', 'hybrid'])
export const memberStatus = pgEnum('member_status', ['active', 'invited', 'inactive'])
export const invitationStatus = pgEnum('invitation_status', [
  'pending',
  'accepted',
  'expired',
  'revoked',
])

// A CLIENT/athlete profile. `id` is stable and independent of any login:
// `authUserId` links it to an auth.users row (null for guardian-managed dependents),
// and `managedBy` points a dependent at their guardian. Attaching a login later only
// sets authUserId — the id never moves, so bookings/credit history stay intact.
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  authUserId: uuid('auth_user_id').unique(),
  managedBy: uuid('managed_by'),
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
  // Stamped once the client has been through onboarding; null gates them into the flow.
  onboardedAt: timestamp('onboarded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  // Short "about your coach" blurb, editable on the business-profile screen.
  bio: text('bio'),
  // The client waiver. waiverVersion is DERIVED by a trigger when the text changes — never
  // written by app code, so an edited waiver always re-prompts everyone.
  waiverText: text('waiver_text'),
  waiverVersion: integer('waiver_version').notNull().default(0),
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
    // Client's assigned home location for scheduling (nullable; clients only).
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tenant_members_tenant_user_unique').on(t.tenantId, t.userId),
    index('tenant_members_tenant_idx').on(t.tenantId),
    index('tenant_members_user_idx').on(t.userId),
    index('tenant_members_location_idx').on(t.locationId),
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

// ---------------------------------------------------------------------------
// Phase 1: scheduling + credits. Mirrors 20260708000001_phase1_scheduling_credits.sql.
// The migration is authoritative (CHECK constraints + RPCs live there); this is the
// typed query surface only. Money tables (bookings/credit_ledger/credit_balances/
// orders/subscriptions) are written exclusively via the SECURITY DEFINER RPCs.
// ---------------------------------------------------------------------------

export const bookingStatus = pgEnum('booking_status', [
  'requested',
  'confirmed',
  'cancelled',
  'declined',
  'completed',
  'no_show',
])
export const creditTxnType = pgEnum('credit_txn_type', [
  'purchase',
  'subscription_grant',
  'booking_deduct',
  'cancel_restore',
  'decline_restore',
  'late_cancel_forfeit',
  'no_show_forfeit',
  'manual_adjust',
  'import',
  'expire',
  'refund',
])
export const productKind = pgEnum('product_kind', ['package', 'subscription'])

export const notificationType = pgEnum('notification_type', [
  'booking_requested',
  'booking_approved',
  'booking_declined',
  'booking_cancelled',
  'package_purchased',
  'subscription_renewed',
  'subscription_payment_failed',
  'credits_adjusted',
])
export const subscriptionStatus = pgEnum('subscription_status', [
  'active',
  'past_due',
  'canceled',
  'paused',
])
export const paymentStatus = pgEnum('payment_status', ['pending', 'paid', 'failed', 'refunded'])

export const locations = pgTable(
  'locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    timezone: text('timezone').notNull().default('America/New_York'),
    address: text('address'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('locations_tenant_slug_unique').on(t.tenantId, t.slug),
    index('locations_tenant_idx').on(t.tenantId),
  ],
)

export const availabilityRules = pgTable(
  'availability_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'cascade' }),
    trainerId: uuid('trainer_id').references(() => profiles.id, { onDelete: 'cascade' }),
    weekday: smallint('weekday').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    slotMinutes: integer('slot_minutes').notNull().default(60),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('availability_rules_tenant_idx').on(t.tenantId)],
)

export const availabilityBlocks = pgTable(
  'availability_blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'cascade' }),
    trainerId: uuid('trainer_id').references(() => profiles.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('availability_blocks_tenant_time_idx').on(t.tenantId, t.startsAt)],
)

export const packages = pgTable(
  'packages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    kind: productKind('kind').notNull().default('package'),
    sessionCount: integer('session_count').notNull(),
    priceCents: integer('price_cents').notNull(),
    currency: text('currency').notNull().default('usd'),
    interval: text('interval'),
    creditValidityDays: integer('credit_validity_days'),
    // Paying for this promotes an in_person buyer to hybrid — the self-serve half of the
    // upgrade the trainer can also do by hand on the roster (20260822000003).
    grantsProgramming: boolean('grants_programming').notNull().default(false),
    stripeProductId: text('stripe_product_id'),
    stripePriceId: text('stripe_price_id'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('packages_tenant_idx').on(t.tenantId)],
)

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    packageId: uuid('package_id').references(() => packages.id, { onDelete: 'set null' }),
    sessionCount: integer('session_count').notNull().default(0),
    amountCents: integer('amount_cents'),
    currency: text('currency').notNull().default('usd'),
    status: paymentStatus('status').notNull().default('pending'),
    stripeCheckoutSessionId: text('stripe_checkout_session_id'),
    stripePaymentIntentId: text('stripe_payment_intent_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('orders_tenant_idx').on(t.tenantId), index('orders_client_idx').on(t.clientId)],
)

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    packageId: uuid('package_id').references(() => packages.id, { onDelete: 'set null' }),
    sessionsPerCycle: integer('sessions_per_cycle').notNull().default(0),
    status: subscriptionStatus('status').notNull().default('active'),
    stripeSubscriptionId: text('stripe_subscription_id').unique(),
    stripeCustomerId: text('stripe_customer_id'),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('subscriptions_tenant_idx').on(t.tenantId),
    index('subscriptions_client_idx').on(t.clientId),
  ],
)

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    trainerId: uuid('trainer_id').references(() => profiles.id, { onDelete: 'set null' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: bookingStatus('status').notNull().default('requested'),
    clientNote: text('client_note'),
    declineReason: text('decline_reason'),
    cancelReason: text('cancel_reason'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledBy: uuid('cancelled_by').references(() => profiles.id, { onDelete: 'set null' }),
    // Set when the day-before reminder was claimed (20261026000001).
    reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('bookings_tenant_status_idx').on(t.tenantId, t.status),
    index('bookings_client_idx').on(t.clientId),
    index('bookings_trainer_time_idx').on(t.trainerId, t.startsAt),
  ],
)

export const creditBalances = pgTable(
  'credit_balances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    balance: integer('balance').notNull().default(0),
    // When the whole live balance expires; null = never (active subscription, or nobody has
    // set one). One deadline per client rather than per batch — see 20260822000002.
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('credit_balances_tenant_client_unique').on(t.tenantId, t.clientId),
    index('credit_balances_tenant_idx').on(t.tenantId),
  ],
)

export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    type: creditTxnType('type').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    subscriptionId: uuid('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    packageId: uuid('package_id').references(() => packages.id, { onDelete: 'set null' }),
    note: text('note'),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('credit_ledger_client_idx').on(t.tenantId, t.clientId, t.createdAt),
    index('credit_ledger_booking_idx').on(t.bookingId),
  ],
)

// In-app notifications. Server-authored (no write RLS); clients only mark them read via
// the mark_notifications_read RPC.
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    type: notificationType('type').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    link: text('link'),
    bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_recipient_idx').on(t.tenantId, t.recipientId, t.createdAt)],
)

// Web-push subscriptions — one row per browser/device. User-owned (created and deleted by
// the client), unlike notifications; sends read these with the service role.
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('push_subscriptions_profile_idx').on(t.profileId)],
)

export type Notification = typeof notifications.$inferSelect
export type PushSubscription = typeof pushSubscriptions.$inferSelect

export type Location = typeof locations.$inferSelect
export type AvailabilityRule = typeof availabilityRules.$inferSelect
export type AvailabilityBlock = typeof availabilityBlocks.$inferSelect
export type Package = typeof packages.$inferSelect
export type Order = typeof orders.$inferSelect
export type Subscription = typeof subscriptions.$inferSelect
export type Booking = typeof bookings.$inferSelect
export type CreditBalance = typeof creditBalances.$inferSelect
export type CreditLedger = typeof creditLedger.$inferSelect

// --- Phase 2: coaching core -------------------------------------------------

export const workoutStatus = pgEnum('workout_status', [
  'assigned',
  'in_progress',
  'completed',
  'skipped',
])

export const exercises = pgTable(
  'exercises',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    videoUrl: text('video_url'),
    notes: text('notes'),
    // Muscle keys from lib/muscles.ts; a check constraint keeps the two in sync.
    primaryMuscles: text('primary_muscles').array().notNull().default([]),
    secondaryMuscles: text('secondary_muscles').array().notNull().default([]),
    isSeeded: boolean('is_seeded').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('exercises_tenant_idx').on(t.tenantId, t.category, t.name)],
)

export const workoutTemplates = pgTable('workout_templates', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // Whose workout: the library's, a program day's (with programId), or one client's copy.
  scope: text('scope').notNull().default('library'),
  programId: uuid('program_id').references(() => programs.id, { onDelete: 'cascade' }),
})

// reps/weight are text on purpose — real prescriptions read "8-10", "AMRAP", "bodyweight".
export const workoutTemplateItems = pgTable(
  'workout_template_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id')
      .notNull()
      .references(() => workoutTemplates.id, { onDelete: 'cascade' }),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'restrict' }),
    position: integer('position').notNull().default(0),
    groupLabel: text('group_label'),
    sets: integer('sets').notNull().default(3),
    reps: text('reps'),
    weight: text('weight'),
    restSeconds: integer('rest_seconds'),
    // O9 step 1 (20261119000001): tempo "3-1-X-0", intensity in percent of max, target RPE.
    tempo: text('tempo'),
    intensityPct: numeric('intensity_pct', { precision: 4, scale: 1 }),
    rpe: numeric('rpe', { precision: 3, scale: 1 }),
    // O9 (20261126000002): 'primary' | 'accessory'.
    tier: text('tier').notNull().default('primary'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('workout_template_items_template_idx').on(t.templateId, t.position)],
)

export const workoutAssignments = pgTable(
  'workout_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id').references(() => workoutTemplates.id, {
      onDelete: 'set null',
    }),
    // Set when the assignment came from a purchased program, so a buyer's workouts are
    // distinguishable from anything else their trainer assigned (20260816000007).
    programId: uuid('program_id').references(() => programs.id, { onDelete: 'set null' }),
    // The program a client was put on that created this workout (bought or assigned).
    clientProgramId: uuid('client_program_id').references(() => clientPrograms.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    scheduledOn: date('scheduled_on'),
    status: workoutStatus('status').notNull().default('assigned'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    clientNote: text('client_note'),
    trainerNote: text('trainer_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('workout_assignments_client_idx').on(t.tenantId, t.clientId, t.scheduledOn)],
)

// clientSetId is the offline queue's idempotency key: a set replayed on reconnect
// must not become two sets.
export const loggedSets = pgTable(
  'logged_sets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => workoutAssignments.id, { onDelete: 'cascade' }),
    exerciseId: uuid('exercise_id')
      .notNull()
      .references(() => exercises.id, { onDelete: 'restrict' }),
    clientSetId: text('client_set_id').notNull(),
    setNumber: integer('set_number').notNull(),
    reps: integer('reps'),
    weightKg: numeric('weight_kg', { precision: 6, scale: 2 }),
    rpe: numeric('rpe', { precision: 3, scale: 1 }),
    // Only 'working' sets feed volume, PR and balance maths.
    setType: setType('set_type').notNull().default('working'),
    completed: boolean('completed').notNull().default(true),
    note: text('note'),
    performedAt: timestamp('performed_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('logged_sets_assignment_idx').on(t.assignmentId, t.setNumber)],
)

export type Exercise = typeof exercises.$inferSelect
export type WorkoutTemplate = typeof workoutTemplates.$inferSelect
export type WorkoutTemplateItem = typeof workoutTemplateItems.$inferSelect
export type WorkoutAssignment = typeof workoutAssignments.$inferSelect
export type LoggedSet = typeof loggedSets.$inferSelect

// --- Check-ins (PRD §3.4, the client's #1 want) -----------------------------

export const checkInQuestionType = pgEnum('check_in_question_type', [
  'text',
  'number',
  'scale',
  'yes_no',
  'photo',
])
export const checkInStatus = pgEnum('check_in_status', [
  'pending',
  'submitted',
  'reviewed',
  'missed',
])

export const checkInForms = pgTable(
  'check_in_forms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('check_in_forms_tenant_idx').on(t.tenantId, t.name)],
)

// Questions are rows rather than a JSON blob so a form can be edited without rewriting
// the history of what was already answered. There is deliberately no cap on how many.
export const checkInQuestions = pgTable(
  'check_in_questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    formId: uuid('form_id')
      .notNull()
      .references(() => checkInForms.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    prompt: text('prompt').notNull(),
    type: checkInQuestionType('type').notNull().default('text'),
    required: boolean('required').notNull().default(false),
    config: jsonb('config').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('check_in_questions_form_idx').on(t.formId, t.position)],
)

export const checkInSchedules = pgTable(
  'check_in_schedules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    formId: uuid('form_id')
      .notNull()
      .references(() => checkInForms.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    // 0 = Sunday, matching extract(dow).
    weekdays: smallint('weekdays').array().notNull().default([]),
    startsOn: date('starts_on').notNull().defaultNow(),
    endsOn: date('ends_on'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('check_in_schedules_form_client_key').on(t.formId, t.clientId),
    index('check_in_schedules_client_idx').on(t.tenantId, t.clientId, t.isActive),
  ],
)

// One row per due date. Compliance only means something if the check-in that was never
// submitted still exists as a row.
export const checkIns = pgTable(
  'check_ins',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    // Both parents SET NULL: a submitted check-in outlives the form it came from.
    scheduleId: uuid('schedule_id').references(() => checkInSchedules.id, {
      onDelete: 'set null',
    }),
    formId: uuid('form_id').references(() => checkInForms.id, { onDelete: 'set null' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    dueOn: date('due_on').notNull(),
    status: checkInStatus('status').notNull().default('pending'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    // Set when the reminder cron has nudged this one — the idempotency key that stops a
    // re-fired job double-sending.
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('check_ins_client_form_due_key').on(t.clientId, t.formId, t.dueOn),
    index('check_ins_client_idx').on(t.tenantId, t.clientId, t.dueOn),
  ],
)

// prompt/type are denormalised: a trainer editing the form next month must not rewrite
// what a client answered last month.
export const checkInAnswers = pgTable(
  'check_in_answers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    checkInId: uuid('check_in_id')
      .notNull()
      .references(() => checkIns.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id').references(() => checkInQuestions.id, {
      onDelete: 'set null',
    }),
    prompt: text('prompt').notNull(),
    type: checkInQuestionType('type').notNull(),
    position: integer('position').notNull().default(0),
    textValue: text('text_value'),
    numberValue: numeric('number_value', { precision: 10, scale: 2 }),
    boolValue: boolean('bool_value'),
    // Storage object path in the private check-in-photos bucket, not a public URL.
    photoPath: text('photo_path'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('check_in_answers_question_key').on(t.checkInId, t.questionId),
    index('check_in_answers_check_in_idx').on(t.checkInId, t.position),
  ],
)

export const checkInMessages = pgTable(
  'check_in_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    checkInId: uuid('check_in_id')
      .notNull()
      .references(() => checkIns.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('check_in_messages_thread_idx').on(t.checkInId, t.createdAt)],
)

export type CheckInForm = typeof checkInForms.$inferSelect
export type CheckInQuestion = typeof checkInQuestions.$inferSelect
export type CheckInSchedule = typeof checkInSchedules.$inferSelect
export type CheckIn = typeof checkIns.$inferSelect
export type CheckInAnswer = typeof checkInAnswers.$inferSelect
export type CheckInMessage = typeof checkInMessages.$inferSelect

// --- Phase 3: segmentation -------------------------------------------------------------
// Staff-only labels used to address a mass email ("all Frederick clients"). Deliberately not
// readable by clients — see 20260815000001_client_tags.sql for why.

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // Case-insensitive in SQL (lower(name)); Drizzle records the column pair, and the migration
  // is authoritative for the expression.
  (t) => [uniqueIndex('tags_tenant_name_idx').on(t.tenantId, t.name)],
)

export const clientTags = pgTable(
  'client_tags',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.clientId, t.tagId] }),
    index('client_tags_tag_idx').on(t.tenantId, t.tagId),
  ],
)

export type Tag = typeof tags.$inferSelect
export type ClientTag = typeof clientTags.$inferSelect

// --- Phase 3: mass email ----------------------------------------------------------------
// One row per (tenant, person) carrying the unsubscribe token that makes a no-login opt-out
// possible, plus the record of what was actually sent. Both are written with the service role
// only — see 20260816000001_mass_email.sql for why an opt-out must be un-undoable.

export const emailRecipients = pgTable(
  'email_recipients',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    optedOutAt: timestamp('opted_out_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.profileId] })],
)

export const emailCampaigns = pgTable(
  'email_campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id').references(() => tags.id, { onDelete: 'set null' }),
    segmentName: text('segment_name').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    sentCount: integer('sent_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    sentBy: uuid('sent_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('email_campaigns_tenant_idx').on(t.tenantId, t.createdAt)],
)

export type EmailRecipient = typeof emailRecipients.$inferSelect
export type EmailCampaign = typeof emailCampaigns.$inferSelect

// --- Phase 3: program sales -------------------------------------------------------------
// The public storefront. `programs` is the only table `anon` can read, and only where
// is_published — see 20260816000002_program_sales.sql.

export const programs = pgTable(
  'programs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    // Null on a program that is not for sale; publishing needs both (20261012000001).
    slug: text('slug'),
    title: text('title').notNull(),
    summary: text('summary'),
    description: text('description'),
    priceCents: integer('price_cents'),
    // 'fixed': an ordered list sold as one (program_templates). 'calendar': weeks × days.
    kind: text('kind').notNull().default('fixed'),
    weeks: integer('weeks').notNull().default(1),
    currency: text('currency').notNull().default('usd'),
    isPublished: boolean('is_published').notNull().default(false),
    stripePriceId: text('stripe_price_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('programs_tenant_slug_idx').on(t.tenantId, t.slug)],
)

export const programPurchases = pgTable(
  'program_purchases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    programId: uuid('program_id').notNull().references(() => programs.id, { onDelete: 'restrict' }),
    clientId: uuid('client_id').references(() => profiles.id, { onDelete: 'set null' }),
    buyerEmail: text('buyer_email').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('usd'),
    // Stripe retries webhooks; this unique key is what stops a replay provisioning twice.
    stripeSessionId: text('stripe_session_id').notNull(),
    provisionedAt: timestamp('provisioned_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('program_purchases_session_idx').on(t.stripeSessionId),
    index('program_purchases_tenant_idx').on(t.tenantId, t.createdAt),
  ],
)

export type Program = typeof programs.$inferSelect
export type ProgramPurchase = typeof programPurchases.$inferSelect

// Waiver acceptances. Append-only and server-authored: there are no insert/update/delete
// policies at all, and accept_waiver() is the only way a row gets here — a signature you can
// edit is not a signature. The version is read from the tenant at accept time, so a client
// cannot claim to have agreed to terms they never saw.
export const waiverAcceptances = pgTable(
  'waiver_acceptances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    waiverVersion: integer('waiver_version').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('waiver_acceptances_client_idx').on(t.tenantId, t.clientId, t.waiverVersion)],
)

export type WaiverAcceptance = typeof waiverAcceptances.$inferSelect

// --- Phase 3.8: the trainer's to-do list (O12) -------------------------------------------
// Staff-only, like tags — a to-do that names a client is exactly what that client must never
// read. The optional client is held to the roster by a trigger; see 20261011000003_tasks.sql.

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    dueOn: date('due_on'),
    clientId: uuid('client_id').references(() => profiles.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    doneAt: timestamp('done_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tasks_tenant_open_idx').on(t.tenantId, t.doneAt, t.dueOn)],
)

export type Task = typeof tasks.$inferSelect

// --- Phase 4: calendar programs (O4) -------------------------------------------------------
// Weeks × days of the program's own workout copies, and the clients put on one from a start
// date. See 20261012000001_calendar_programs.sql for the copy model and the guards.

export const programWorkouts = pgTable(
  'program_workouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    programId: uuid('program_id').notNull().references(() => programs.id, { onDelete: 'cascade' }),
    week: integer('week').notNull(),
    day: integer('day').notNull(),
    position: integer('position').notNull().default(0),
    templateId: uuid('template_id')
      .notNull()
      .unique()
      .references(() => workoutTemplates.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('program_workouts_program_idx').on(t.programId, t.week, t.day, t.position)],
)

export const clientPrograms = pgTable(
  'client_programs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    programId: uuid('program_id').references(() => programs.id, { onDelete: 'set null' }),
    clientId: uuid('client_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    weeks: integer('weeks').notNull(),
    startOn: date('start_on').notNull(),
    purchaseId: uuid('purchase_id').references(() => programPurchases.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('client_programs_client_idx').on(t.tenantId, t.clientId, t.startOn)],
)

export type ProgramWorkoutRow = typeof programWorkouts.$inferSelect
export type ClientProgram = typeof clientPrograms.$inferSelect
