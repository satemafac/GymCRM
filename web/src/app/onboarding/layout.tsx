// Onboarding gets its own shell — no bottom nav, no tenant header. It's a focused, one-time
// task, and the app chrome would just offer escape hatches from the thing we're asking the
// client to finish. Deliberately outside the dashboard layout so its gate can redirect here
// without looping.
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-16 pt-10 sm:pt-16">{children}</div>
  )
}
