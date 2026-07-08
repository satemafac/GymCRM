import Image from 'next/image'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-sm">
        {/* Logo as an intentional badge: soft brand aura + cyan→green hairline frame
            (echoing the logo's cyan-brain / green-muscle split) so the black square
            reads as a deliberate element instead of a floating box. */}
        <div className="relative mx-auto mb-8 w-40">
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-5 -z-10 rounded-full opacity-40 blur-2xl"
            style={{
              background:
                'radial-gradient(closest-side, color-mix(in oklab, var(--color-brand) 42%, transparent), color-mix(in oklab, var(--color-accent) 30%, transparent) 60%, transparent)',
            }}
          />
          <div className="rounded-3xl bg-gradient-to-br from-accent/40 via-white/5 to-brand/40 p-px shadow-[0_18px_40px_-14px_rgba(0,0,0,0.9)]">
            <div className="relative overflow-hidden rounded-3xl bg-black">
              <Image
                src="/brand/untapped-logo.png"
                alt="Untapped Potential"
                width={160}
                height={160}
                priority
                className="h-auto w-full"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-3xl bg-gradient-to-b from-white/10 to-transparent to-[30%]"
              />
            </div>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
