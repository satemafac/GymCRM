// Where Stripe returns after a successful payment.
//
// Deliberately says nothing it cannot know. Provisioning happens in the webhook, which may not
// have landed by the time the browser gets here, so this page promises an email rather than
// claiming an account already exists — a "your account is ready" that isn't yet would send
// someone to a login that rejects them.

export default function ThanksPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-xl font-medium text-fg">Payment received</h1>
        <p className="mt-2 text-sm text-muted">
          Thank you. Check your email in the next minute or two — we&rsquo;re sending a sign-in
          link that opens your programme.
        </p>
        <p className="mt-3 text-sm text-subtle">
          Nothing after five minutes? Check spam, then reply to the receipt Stripe sent you.
        </p>
      </div>
    </main>
  )
}
