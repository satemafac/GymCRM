import { headers } from 'next/headers'

// The origin of the current request (e.g. https://untapped-potential-rho.vercel.app).
// Derived from the request host so redirect/confirmation links always match the
// domain the user is actually on, falling back to NEXT_PUBLIC_SITE_URL then localhost.
export async function getOrigin(): Promise<string> {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  if (host) {
    const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
    return `${proto}://${host}`
  }
  return process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
}
