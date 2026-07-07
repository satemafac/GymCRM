import Link from 'next/link'

export default function CheckEmailPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center">
        <h1 className="text-xl font-medium text-fg">Confirm your email</h1>
        <p className="mt-2 text-sm text-muted">
          We just sent you a confirmation link. <span className="text-fg">Click it to activate your
          account</span>, then come back and log in — your workspace is set up automatically once you
          confirm.
        </p>
        <Link
          href="/login"
          className="mt-6 inline-block rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-border-strong hover:text-fg"
        >
          Back to log in
        </Link>
      </div>
    </div>
  )
}
