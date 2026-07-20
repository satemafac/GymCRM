import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { createClient } from '@/lib/supabase/server'
import {
  getAnswers,
  getCheckIn,
  getMessages,
  getQuestions,
  signPhotos,
} from '@/lib/check-in-data'
import { CheckInForm } from '@/components/check-ins/check-in-form'
import { CheckInThread } from '@/components/check-ins/check-in-thread'
import { AnswerSummary } from '@/components/check-ins/answer-summary'
import { formatDay } from '@/components/check-ins/check-in-list'

export default async function CheckInPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  const supabase = await createClient()
  // RLS is the gate: someone else's check-in simply returns no row.
  const checkIn = await getCheckIn(supabase, id)
  if (!checkIn) notFound()

  const [questions, answers, messages] = await Promise.all([
    // The form may be gone — deleting it leaves the history behind on purpose. Answers
    // carry their own prompt and type, so a formless check-in still reads back correctly;
    // it just can't be filled in any more.
    checkIn.formId ? getQuestions(supabase, checkIn.formId) : Promise.resolve([]),
    getAnswers(supabase, id),
    getMessages(supabase, id),
  ])

  // The client fills it in; the trainer reads it and replies.
  const canAnswer = !ctx.isCoach && checkIn.status !== 'reviewed' && !!checkIn.formId
  const photoUrls = await signPhotos(
    supabase,
    answers.map((a) => a.photoPath).filter((p): p is string => !!p),
  )

  return (
    <>
      <Link
        href="/dashboard/check-ins"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden />
        Check-ins
      </Link>

      <h1 className="mt-2 text-2xl font-medium text-fg">{checkIn.title}</h1>
      <p className="mt-1 text-sm text-muted">
        {ctx.isCoach && checkIn.clientName ? `${checkIn.clientName} · ` : ''}
        Due {formatDay(checkIn.dueOn)}
      </p>

      <section className="mt-6">
        {canAnswer ? (
          <CheckInForm
            checkInId={id}
            questions={questions}
            answers={answers}
            submitted={checkIn.status === 'submitted'}
          />
        ) : (
          <AnswerSummary answers={answers} photoUrls={Object.fromEntries(photoUrls)} />
        )}
      </section>

      {/* The thread opens once there's something to talk about. Replying to a check-in
          nobody has filled in yet would be talking into an empty room. */}
      {(answers.length > 0 || messages.length > 0) && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted">
            {ctx.isCoach ? 'Reply' : 'Messages'}
          </h2>
          <CheckInThread
            checkInId={id}
            messages={messages}
            meId={ctx.profileId}
            placeholder={
              ctx.isCoach ? 'Great work this week — one thing to focus on…' : 'Add a note…'
            }
          />
        </section>
      )}
    </>
  )
}
