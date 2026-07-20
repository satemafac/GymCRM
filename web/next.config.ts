import withSerwistInit from '@serwist/next'
import type { NextConfig } from 'next'

const withSerwist = withSerwistInit({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  // Avoid stale caching while developing; the SW is active in preview/production.
  disable: process.env.NODE_ENV === 'development',
})

const nextConfig: NextConfig = {
  // web/ is self-contained (own node_modules + lockfile); pin tracing here so Next
  // doesn't infer a parent-directory workspace root from stray lockfiles.
  outputFileTracingRoot: import.meta.dirname,

  experimental: {
    serverActions: {
      // The avatar upload posts a File through a server action, whose body defaults to a
      // 1MB cap — a real phone photo is 2-5MB and was rejected in production before our
      // code ran (the generic "server error" red screen). The client now downscales to a
      // small thumbnail first, so this is really just insurance for the rare
      // couldn't-downscale fallback path. Comfortably under Vercel's 4.5MB request limit.
      bodySizeLimit: '3mb',
    },
  },
}

export default withSerwist(nextConfig)
