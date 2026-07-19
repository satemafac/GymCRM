import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// URL-safe slug for tenant subdomains / booking links.
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

// Human-friendly datetime, e.g. "Fri, Jul 10, 9:00 AM". Optionally in a location tz.
export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

// Cents → currency string, e.g. 12000 → "$120.00".
export function formatMoney(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100)
}

// NOTE: supportedTimezones() deliberately does NOT live here — see lib/timezones.ts.
// This module is imported by client components for `cn`, and a server-only function
// sitting alongside it is how the tzdata hydration mismatch got written in the first place.
