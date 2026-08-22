// Same chrome-free shell as onboarding, and for the same reason: this is a focused,
// one-time gate, and the app's nav would just offer ways around the thing we're asking the
// client to read. Outside the dashboard layout so its redirect can't loop.
export default function WaiverLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-16 pt-10 sm:pt-16">{children}</div>
  )
}
