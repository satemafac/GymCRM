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

export type SignInInput = z.infer<typeof signInSchema>
export type SignUpTrainerInput = z.infer<typeof signUpTrainerSchema>
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>
export type InviteInput = z.infer<typeof inviteSchema>
