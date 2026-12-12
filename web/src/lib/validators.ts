import { z } from 'zod'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { MUSCLES } from '@/lib/muscles'
import { SERIES_ENDS, SERIES_MAX_WEEKS } from '@/lib/weekly-series'
import { normaliseTempo } from '@/lib/prescription'

// Phone stored canonically as E.164 (+13015550142), the way weight is stored in kg — one
// unambiguous form, formatted for display in the UI. Blank is allowed (phone is optional);
// a non-blank number must actually be dialable, or the form says so rather than saving
// junk the trainer can't call. Default region US, since that's the client base; an entry
// carrying its own + country code is parsed as given. This lives server-side only
// (validators.ts is imported by server actions), so libphonenumber's metadata never ships
// to the browser.
const phoneField = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((value, ctx) => {
    if (!value) return null
    const parsed = parsePhoneNumberFromString(value, 'US')
    if (!parsed || !parsed.isValid()) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number, e.g. (301) 555-0142' })
      return z.NEVER
    }
    return parsed.number
  })

export const signInSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export const signUpTrainerSchema = z
  .object({
    fullName: z.string().min(2, 'Enter your name'),
    businessName: z.string().min(2, 'Enter your business name'),
    email: z.string().email('Enter a valid email'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export const acceptInviteSchema = z
  .object({
    token: z.string().uuid('Invalid invitation'),
    fullName: z.string().min(2, 'Enter your name'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  // A new client sets this password once and lives with it — a typo means they're locked
  // out and into the reset flow on day one. Same guard the trainer signup already uses.
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

// Setting a new password: the reset-link landing, and any future "change password" screen.
export const updatePasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export const inviteSchema = z.object({
  email: z.string().email('Enter a valid email'),
  role: z.enum(['client', 'trainer']).default('client'),
})

// Inviting several people at once. Terrence moves a roster across from Acuity by hand
// (2026-09-07 ¶531-548, no import tooling by his own choice), and one-at-a-time is the
// opposite of "we don't enter your data" — so he pastes a list.
//
// Role is per-send, not per-address: a paste is one intent. Mixing a client and a second
// trainer in one box would need per-line syntax, and syntax in a textarea is how a trainer
// ends up inviting someone called `trainer:bob@x.com`.
export const bulkInviteSchema = z.object({
  emails: z
    .array(z.string().email())
    .min(1, 'Add at least one email address')
    // 200 is far past his roster and still bounded — a paste of a whole spreadsheet column
    // should fail loudly rather than fire hundreds of invitations.
    .max(200, 'That is more than 200 addresses — send them in smaller batches'),
  role: z.enum(['client', 'trainer']).default('client'),
})

// The trainer's logo and accent colour. `tenants.branding` is a jsonb blob written through
// an RPC (20260923000001), which re-validates both — this is the friendly half.
export const brandingSchema = z.object({
  // A 6-digit hex or nothing. It is interpolated into a CSS custom property, so a free-text
  // value would be a style-injection sink: `red;}body{display:none` is valid text.
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Use a colour like #4FB584')
    .optional()
    .or(z.literal('')),
})

// A message in the client <-> trainer conversation. The table's check constraint bounds it
// too (20260926000001); this is the half that says so in a sentence.
export const messageSchema = z.object({
  clientId: z.string().uuid('Missing conversation'),
  body: z
    .string()
    .trim()
    .min(1, 'Write something first')
    .max(4000, 'That is a long one — split it into a couple of messages'),
})

export const emailSchema = z.object({
  email: z.string().email('Enter a valid email'),
})

// --- Phase 1: scheduling + credits -----------------------------------------

export const locationSchema = z.object({
  name: z.string().min(2, 'Enter a location name'),
  slug: z.string().optional(),
  timezone: z.string().default('America/New_York'),
  address: z.string().optional(),
  isActive: z.coerce.boolean().default(true),
})

export const availabilityRuleSchema = z.object({
  locationId: z.string().uuid().optional().nullable(),
  trainerId: z.string().uuid().optional().nullable(),
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  slotMinutes: z.coerce.number().int().positive().default(60),
})

export const availabilityBlockSchema = z.object({
  locationId: z.string().uuid().optional().nullable(),
  startsAt: z.string().min(1, 'Start is required'),
  endsAt: z.string().min(1, 'End is required'),
  reason: z.string().optional(),
})

export const packageSchema = z.object({
  name: z.string().min(2, 'Enter a package name'),
  description: z.string().optional(),
  kind: z.enum(['package', 'subscription']).default('package'),
  sessionCount: z.coerce.number().int().min(0),
  priceCents: z.coerce.number().int().min(0),
  currency: z.string().default('usd'),
  interval: z.enum(['week', 'month']).optional(),
  creditValidityDays: z.coerce.number().int().positive().optional(),
  // Checkbox: absent when unticked, so coerce presence rather than parsing a boolean.
  grantsProgramming: z.coerce.boolean().optional(),
})

// Editing a package (O22). Its type stays what it was made as: orders and subscriptions were
// sold as one or the other.
export const packageUpdateSchema = packageSchema.omit({ kind: true, currency: true }).extend({
  id: z.string().uuid(),
})

export const bookingRequestSchema = z.object({
  tenantId: z.string().uuid(),
  locationId: z.string().uuid().optional().nullable(),
  trainerId: z.string().uuid().optional().nullable(),
  startsAt: z.string().min(1, 'Pick a time'),
  endsAt: z.string().min(1, 'Pick a time'),
  note: z.string().max(500).optional(),
})

// The trainer books a client in. Sibling of bookingRequestSchema: clientId is REQUIRED
// (there is no "me" to fall back on — staff never book themselves) and the note is the
// trainer's, so it lands in the same client_note column the client would have written.
export const createBookingSchema = z.object({
  tenantId: z.string().uuid(),
  clientId: z.string().uuid({ message: 'Pick a client' }),
  locationId: z.string().uuid().optional().nullable(),
  startsAt: z.string().min(1, 'Pick a time'),
  endsAt: z.string().min(1, 'Pick a time'),
  note: z.string().max(500).optional(),
})

// Moving a confirmed session (O24 c): the new start and end, typed as studio wall-clock time.
export const moveBookingSchema = z.object({
  bookingId: z.string().uuid(),
  startsAt: z.string().min(1, 'Pick a time'),
  endsAt: z.string().min(1, 'Pick a time'),
})

// Booking a client in every week (O5). The first session is typed like any other — studio
// wall-clock, "2026-10-27T18:00" — and the database works out every later week from that
// date and time in the studio's zone, so 6 PM stays 6 PM when the clocks change.
export const bookingSeriesSchema = z
  .object({
    tenantId: z.string().uuid(),
    clientId: z.string().uuid({ message: 'Pick a client' }),
    locationId: z.string().uuid().optional().nullable(),
    startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'Pick a time'),
    minutes: z.coerce.number().int().min(15).max(240),
    note: z.string().max(500).optional(),
    ends: z.enum(SERIES_ENDS, { message: 'Pick how the weekly sessions end' }),
    count: z.coerce.number().int().min(1, 'At least one session').max(SERIES_MAX_WEEKS, `At most ${SERIES_MAX_WEEKS} sessions`).optional(),
    untilOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick an end date').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.ends === 'count' && !v.count) ctx.addIssue({ code: 'custom', message: 'How many sessions?', path: ['count'] })
    if (v.ends === 'date' && !v.untilOn) ctx.addIssue({ code: 'custom', message: 'Pick an end date', path: ['untilOn'] })
    if (v.ends === 'date' && v.untilOn && v.untilOn < v.startsAt.slice(0, 10)) {
      ctx.addIssue({ code: 'custom', message: 'The end date is before the first session', path: ['untilOn'] })
    }
  })

// Editing an exercise's muscle map. Terrence asked to do this himself rather than send a
// third review spreadsheet back (2026-09-07 ¶100-101). The vocabulary is checked here AND by
// a check constraint on the table (20260810000001) — the constraint is the real guard; this
// one exists so an unknown value comes back as a sentence rather than a Postgres error.
export const exerciseMusclesSchema = z.object({
  exerciseId: z.string().uuid('Missing exercise'),
  primary: z.array(z.enum(MUSCLES)).max(MUSCLES.length),
  secondary: z.array(z.enum(MUSCLES)).max(MUSCLES.length),
})

export const adjustCreditsSchema = z.object({
  clientId: z.string().uuid(),
  amount: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'Amount cannot be zero'),
  note: z.string().optional(),
})

// --- Phase 2: coaching core -------------------------------------------------

// Reps and weight are STRINGS on purpose, and stay that way through validation: "8-10",
// "AMRAP" and "bodyweight" are all real prescriptions a trainer writes, and coercing them
// to numbers would throw away the intent to save a cast.

export const workoutTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Give the workout a name').max(120),
  notes: z.string().trim().max(500).optional(),
})

// Renaming in place (O1) — the same rules as creating, plus which workout.
export const updateWorkoutTemplateSchema = workoutTemplateSchema.extend({
  id: z.string().uuid('Missing workout'),
})

export const templateItemSchema = z.object({
  templateId: z.string().uuid('Missing workout'),
  exerciseId: z.string().uuid('Pick an exercise'),
  sets: z.coerce.number().int().min(1, 'Sets must be at least 1').max(20, 'That is a lot of sets'),
  reps: z.string().trim().max(40).optional(),
  weight: z.string().trim().max(40).optional(),
  // Prescribed rest between sets, in seconds — what the client's rest timer counts down.
  // Capped at 10 minutes: anything longer is a break, not a rest interval.
  restSeconds: z.coerce.number().int().min(0).max(600).optional(),
  // O9 step 1 (20261119000001): his spec's three per-row numbers. Tempo is read by
  // normaliseTempo — "31x0" is stored "3-1-X-0" — and blank is no tempo.
  tempo: z
    .string()
    .optional()
    .refine((v) => normaliseTempo(v) !== undefined, 'Tempo is four counts, like 3-1-X-0 (X for explosive)')
    .transform((v) => normaliseTempo(v) ?? undefined),
  intensityPct: z.coerce
    .number()
    .min(1, 'Intensity is a percentage of their max, 1 to 100')
    .max(100, 'Intensity is a percentage of their max, 1 to 100')
    .multipleOf(0.5, 'Intensity goes in half percents, like 72.5')
    .optional(),
  rpe: z.coerce
    .number()
    .min(1, 'RPE runs from 1 to 10')
    .max(10, 'RPE runs from 1 to 10')
    .multipleOf(0.5, 'RPE goes in half points, like 8.5')
    .optional(),
  // O9: an accessory row progresses lighter, with more reps ("10–15% lighter, 2–4 more reps").
  tier: z.enum(['primary', 'accessory']).default('primary'),
  groupLabel: z.string().trim().max(8).optional(),
  notes: z.string().trim().max(300).optional(),
})

// Editing a row already in a workout — the fix for "there's no functions for me to just edit
// block one, I would have to delete block one and then redo block one" (Terrence, 2026-09).
// Derived from templateItemSchema rather than written again, so adding a row and editing one
// cannot drift into accepting different things. `exerciseId` is included: swapping the
// movement while keeping the prescription is part of editing a row.
export const updateTemplateItemSchema = templateItemSchema
  .omit({ templateId: true })
  .extend({ id: z.string().uuid('Missing exercise row') })

// Renaming, recategorising, re-linking or annotating an exercise — from the builder, the
// library or the exercise's own page (O16), all through one form. This edits the exercise
// EVERYWHERE — every workout that uses it and every client's history — which the UI says in
// words, because in the builder it is not what "edit" means on the row beside it.
//
// `notes` is the exercise's own how-to text (shown on its How to tab), not a workout row's
// coaching note. Absent means "leave it alone"; present and blank means "clear it".
export const updateExerciseSchema = z.object({
  exerciseId: z.string().uuid('Missing exercise'),
  name: z.string().trim().min(1, 'Give the exercise a name').max(120),
  category: z.string().trim().min(1, 'Pick a category').max(60),
  videoUrl: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000, 'Keep the notes under 2,000 characters').optional(),
})

export const assignWorkoutSchema = z.object({
  templateId: z.string().uuid('Pick a workout'),
  clientId: z.string().uuid('Pick a client'),
  // Date-only, not a datetime: a workout is assigned to a DAY, and letting a timestamp in
  // here is how timezone bugs get planted.
  scheduledOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date')
    .optional(),
})

export const checkInFormSchema = z.object({
  name: z.string().trim().min(1, 'Give the form a name').max(120),
  description: z.string().trim().max(300).optional(),
})

export const checkInQuestionSchema = z.object({
  formId: z.string().uuid('Missing form'),
  prompt: z.string().trim().min(1, 'Write the question').max(300),
  type: z.enum(['text', 'number', 'scale', 'yes_no', 'photo']),
  required: z.boolean().default(false),
  config: z
    .object({
      min: z.coerce.number().int().optional(),
      max: z.coerce.number().int().optional(),
      unit: z.string().trim().max(16).optional(),
    })
    .default({})
    // A scale that runs backwards would render an inverted slider and store values nobody
    // can interpret later.
    .refine((c) => c.min == null || c.max == null || c.min < c.max, {
      message: 'The scale must run from low to high',
    }),
})

export const checkInScheduleSchema = z.object({
  formId: z.string().uuid('Pick a form'),
  clientId: z.string().uuid('Pick a client'),
  // 0 = Sunday, matching extract(dow). Deduped so a doubled checkbox can't widen the array
  // past what the DB expects.
  weekdays: z
    .array(z.coerce.number().int().min(0).max(6))
    .min(1, 'Pick at least one day')
    .max(7)
    .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
})

export const checkInMessageSchema = z.object({
  checkInId: z.string().uuid('Missing check-in'),
  body: z.string().trim().min(1, 'Write something first').max(2000),
})

export type SignInInput = z.infer<typeof signInSchema>
export type SignUpTrainerInput = z.infer<typeof signUpTrainerSchema>
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>
export type CreateBookingInput = z.infer<typeof createBookingSchema>
export type BookingSeriesInput = z.infer<typeof bookingSeriesSchema>
export type ExerciseMusclesInput = z.infer<typeof exerciseMusclesSchema>
export type InviteInput = z.infer<typeof inviteSchema>
export type BulkInviteInput = z.infer<typeof bulkInviteSchema>
export type BrandingInput = z.infer<typeof brandingSchema>
export type MessageInput = z.infer<typeof messageSchema>
export type UpdateTemplateItemInput = z.infer<typeof updateTemplateItemSchema>
export type UpdateExerciseInput = z.infer<typeof updateExerciseSchema>
export type LocationInput = z.infer<typeof locationSchema>
export type AvailabilityRuleInput = z.infer<typeof availabilityRuleSchema>
export type AvailabilityBlockInput = z.infer<typeof availabilityBlockSchema>
export type PackageInput = z.infer<typeof packageSchema>
export type BookingRequestInput = z.infer<typeof bookingRequestSchema>
export type AdjustCreditsInput = z.infer<typeof adjustCreditsSchema>
export type WorkoutTemplateInput = z.infer<typeof workoutTemplateSchema>
export type TemplateItemInput = z.infer<typeof templateItemSchema>
export type AssignWorkoutInput = z.infer<typeof assignWorkoutSchema>
export type CheckInFormInput = z.infer<typeof checkInFormSchema>
export type CheckInQuestionInput = z.infer<typeof checkInQuestionSchema>
export type CheckInScheduleInput = z.infer<typeof checkInScheduleSchema>
export type CheckInMessageInput = z.infer<typeof checkInMessageSchema>

// --- Client onboarding (PRD §3.8) -------------------------------------------

// Height and weight come in as imperial (feet/inches, pounds) and are converted to the
// canonical metric columns in the action via lib/units — the schema only bounds the raw
// entries so a fat-fingered "500" lb or "9" ft is caught before it reaches the DB.
// Every field except the name is optional: onboarding is a guided step, not a wall, and the
// PRD is explicit that goals/injury-history are wanted but a client who skips one still
// completes onboarding.
export const onboardingSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your name').max(120),
  phone: phoneField,
  gender: z.string().trim().max(40).optional(),
  // yyyy-mm-dd from a <input type="date">; a real date, not just any string.
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date')
    .optional(),
  heightFeet: z.coerce.number().int().min(1).max(8).optional(),
  heightInches: z.coerce.number().min(0).max(11.9).optional(),
  weightLb: z.coerce.number().min(30, 'That looks too low').max(1200, 'That looks too high').optional(),
  goals: z.string().trim().max(2000).optional(),
  limitations: z.string().trim().max(2000).optional(),
  trainingFrequency: z.string().trim().max(60).optional(),
})

export type OnboardingInput = z.infer<typeof onboardingSchema>

// How a client trains. Off the intake form and onto the trainer's client page, because it
// decides whether someone sees programming that is sold separately. Enum values are the DB's
// ('virtual'); the UI labels it "Online", which is the word the trainer uses.
export const clientTypeSchema = z.object({
  clientId: z.string().uuid(),
  clientType: z.enum(['in_person', 'virtual', 'hybrid']),
})
export type ClientTypeInput = z.infer<typeof clientTypeSchema>

// The trainer's editable business identity — the name clients see and a short "about your
// coach" bio.
export const businessSchema = z.object({
  name: z.string().trim().min(2, 'Enter a business name').max(120),
  bio: z.string().trim().max(2000).optional(),
  // Generous cap: a waiver is a legal document, not a blurb, and truncating one silently
  // would be worse than refusing it.
  waiverText: z.string().trim().max(20000).optional(),
})
export type BusinessInput = z.infer<typeof businessSchema>

// The two tenant policy knobs the business screen edits. Bounds mirror the CHECKs inside
// set_tenant_policies, so a bad value is refused by the form rather than by Postgres.
// Reminder times (O20b/c): whole hours on the studio's clock. The workout hour may be "off".
export const reminderTimesSchema = z.object({
  checkInHour: z.coerce.number().int().min(0, 'Pick an hour').max(23, 'Pick an hour'),
  workoutHour: z.union([z.literal('off'), z.coerce.number().int().min(0, 'Pick an hour').max(23, 'Pick an hour')]),
})

export const policiesSchema = z.object({
  cancellationWindowHours: z.coerce
    .number()
    .int()
    .min(0, 'Cannot be negative')
    .max(336, 'Keep the window under two weeks'),
  creditValidityDays: z.coerce
    .number()
    .int()
    .min(1, 'Must be at least a day')
    .max(3650, 'Keep validity under ten years'),
})
export type PoliciesInput = z.infer<typeof policiesSchema>

// Trainer override on a client's credit expiry. An empty date means "never expires", which
// is why `until` is optional rather than required-with-a-sentinel.
export const creditDeadlineSchema = z.object({
  clientId: z.string().uuid(),
  until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date')
    .optional(),
})

// Starting a form-check video upload. The path is built server-side from the session, so
// nothing here names a storage key — only what is being filmed and how big it is.
export const formVideoStartSchema = z.object({
  assignmentId: z.string().uuid(),
  templateItemId: z.string().uuid().nullish(),
  exerciseName: z.string().trim().min(1).max(120),
  contentType: z.string().trim().min(1).max(80),
  sizeBytes: z.coerce.number().int().positive(),
})

// The trainer's critique. Required: an empty review would mark the video answered while
// telling the client nothing, which is worse than leaving it in the queue.
export const formVideoReviewSchema = z.object({
  id: z.string().uuid(),
  trainerNote: z.string().trim().min(1, 'Write some feedback first').max(4000),
})

// A client tag — the label a mass email is addressed to ("Frederick", "12-week program").
// Capped at 40 to match the column constraint, and trimmed so " VIP " and "VIP" are the same
// segment rather than two that quietly split a mailing list.
export const tagNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a tag name')
  .max(40, 'Keep tag names under 40 characters')

// A mass email. The tag is optional — no tag means the whole roster. Length caps are generous
// (this is a coaching note, not a newsletter) but bounded, so a runaway paste can't become a
// megabyte in every client's inbox.
export const campaignSchema = z.object({
  tagId: z.string().uuid().optional(),
  subject: z.string().trim().min(2, 'Give the email a subject').max(150),
  body: z.string().trim().min(2, 'Write a message').max(5000, 'Keep it under 5000 characters'),
})
export type CampaignInput = z.infer<typeof campaignSchema>

// A sellable program. The slug becomes a public URL, so it is shape-checked here as well as in
// the database — the constraint is the guarantee, this is the readable error.
export const programSchema = z.object({
  title: z.string().trim().min(2, 'Give the program a title').max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,60}$/, 'Use lowercase letters, numbers and hyphens'),
  summary: z.string().trim().max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  // Priced in whole dollars in the form; a free program is a giveaway, not a sale.
  priceDollars: z.coerce.number().positive('Set a price above zero').max(10000),
})
export type ProgramInput = z.infer<typeof programSchema>

// A trainer's to-do (O12). A date input posts YYYY-MM-DD or nothing; the client is optional and,
// when present, must be one of his — the database refuses anyone else (20261011000003).
export const taskSchema = z.object({
  title: z.string().trim().min(1, 'Write the task first').max(300, 'Keep it under 300 characters'),
  dueOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')
    .optional(),
  clientId: z.string().uuid('Pick a client from the list').optional(),
})

export const updateTaskSchema = taskSchema.extend({
  id: z.string().uuid('Missing task'),
})

export type TaskInput = z.infer<typeof taskSchema>

// Calendar programs (O4). A program is weeks × days; day 1 is the client's first day.
export const calendarProgramSchema = z.object({
  title: z.string().trim().min(1, 'Give the program a name').max(120),
  summary: z.string().trim().max(500).optional(),
  weeks: z.coerce.number().int().min(1, 'At least one week').max(52, 'Up to 52 weeks'),
})

export const updateCalendarProgramSchema = calendarProgramSchema.omit({ weeks: true }).extend({
  id: z.string().uuid('Missing program'),
})

export const programWorkoutSchema = z
  .object({
    programId: z.string().uuid('Missing program'),
    week: z.coerce.number().int().min(1).max(52),
    day: z.coerce.number().int().min(1, 'Pick a day').max(7, 'Pick a day'),
    // A workout from the library to copy in, or a name for a blank one.
    source: z.string().uuid('Pick a workout').optional(),
    name: z.string().trim().max(120).optional(),
  })
  .refine((v) => v.source || v.name, { message: 'Pick a workout, or name a new one' })

export const assignProgramSchema = z.object({
  programId: z.string().uuid('Missing program'),
  clientId: z.string().uuid('Pick a client'),
  startOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a start date'),
})

// Selling a calendar program (O8): what the storefront needs. Same price and link rules as the
// products sold before (programSchema), plus up to ten "what you get" lines for the checklist.
export const programSaleSchema = z.object({
  id: z.string().uuid('Missing program'),
  slug: programSchema.shape.slug,
  priceDollars: programSchema.shape.priceDollars,
  description: z.string().trim().max(5000).optional(),
  benefits: z
    .array(z.string().trim().min(1).max(120, 'Keep each "what you get" line under 120 characters'))
    .max(10, 'Up to ten "what you get" lines'),
})

// Nutrition, tracking only (O7). An entry is what a client ate, with the numbers off the label
// (or a food's, once search lands): calories as given, macros in grams to one decimal.
const grams = (label: string) =>
  z.coerce.number({ message: `${label} must be a number` }).min(0, `${label} cannot be negative`).max(1000, `${label} looks too high`)

export const foodEntrySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a day'),
  name: z.string().trim().min(1, 'What did you eat?').max(200),
  amount: z.string().trim().max(60).optional(),
  calories: z.coerce.number({ message: 'Calories must be a number' }).int('Calories are a whole number').min(0).max(10000, 'Calories look too high'),
  protein: grams('Protein'),
  carbs: grams('Carbs'),
  fat: grams('Fat'),
  // Typed in, or picked from the catalogue (step 2) — the id then says which food it was.
  source: z.enum(['quick', 'usda', 'off']).default('quick'),
  foodId: z.string().max(80).optional(),
})

// His targets for a client: grams of each; the calories follow (nutrition_goals.calories).
const goalGrams = (label: string, max: number) =>
  z.coerce.number({ message: `${label} must be a number` }).int(`${label} is a whole number of grams`).min(0).max(max, `${label} looks too high`)

export const nutritionGoalSchema = z
  .object({
    clientId: z.string().uuid('Missing client'),
    protein: goalGrams('Protein', 1000),
    carbs: goalGrams('Carbs', 2000),
    fat: goalGrams('Fat', 1000),
  })
  .refine((v) => v.protein + v.carbs + v.fat > 0, 'Set at least one target')

// A client's max for one lift, entered by the trainer (20261206000001). Pounds in the form; the
// action stores kg. The database's own check (over 0, at most 600 kg) is the last word.
export const clientMaxSchema = z.object({
  clientId: z.string().uuid('Missing client'),
  exerciseId: z.string().uuid('Pick a lift'),
  maxLb: z.coerce.number({ message: 'Give the max in pounds' }).positive('Give the max in pounds').max(1300, 'That max is over 1300 lb'),
  testedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a valid date')
    .optional(),
})

