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
}

export default withSerwist(nextConfig)
