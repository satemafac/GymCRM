import { z } from 'zod'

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

export const acceptInviteSchema = z.object({
  token: z.string().uuid('Invalid invitation'),
  fullName: z.string().min(2, 'Enter your name'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export const inviteSchema = z.object({
  email: z.string().email('Enter a valid email'),
  role: z.enum(['client', 'trainer']).default('client'),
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
})

export const bookingRequestSchema = z.object({
  tenantId: z.string().uuid(),
  locationId: z.string().uuid().optional().nullable(),
  trainerId: z.string().uuid().optional().nullable(),
  startsAt: z.string().min(1, 'Pick a time'),
  endsAt: z.string().min(1, 'Pick a time'),
  note: z.string().max(500).optional(),
})

export const adjustCreditsSchema = z.object({
  clientId: z.string().uuid(),
  amount: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'Amount cannot be zero'),
  note: z.string().optional(),
})

export type SignInInput = z.infer<typeof signInSchema>
export type SignUpTrainerInput = z.infer<typeof signUpTrainerSchema>
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>
export type InviteInput = z.infer<typeof inviteSchema>
export type LocationInput = z.infer<typeof locationSchema>
export type AvailabilityRuleInput = z.infer<typeof availabilityRuleSchema>
export type AvailabilityBlockInput = z.infer<typeof availabilityBlockSchema>
export type PackageInput = z.infer<typeof packageSchema>
export type BookingRequestInput = z.infer<typeof bookingRequestSchema>
export type AdjustCreditsInput = z.infer<typeof adjustCreditsSchema>
