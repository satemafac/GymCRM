import { redirect } from 'next/navigation'
import { ClipboardDocumentListIcon } from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { ComingSoon } from '@/components/ui/coming-soon'

export default async function CheckInsPage() {
  const ctx = await getSessionContext()
  if (!ctx?.active) redirect('/dashboard')

  return (
    <>
      <h1 className="text-2xl font-medium text-fg">Check-ins</h1>

      {ctx.isCoach ? (
        <ComingSoon
          icon={<ClipboardDocumentListIcon className="h-6 w-6" />}
          title="Check-in forms and replies"
          description="Build your own check-in form — text, numbers, scales, yes/no and photos, with no cap on questions — put it on a recurring schedule, and reply to each submission in a shared timeline."
          meanwhile={<>You&apos;ll also get compliance at a glance: who&apos;s submitted, who&apos;s overdue.</>}
        />
      ) : (
        <ComingSoon
          icon={<ClipboardDocumentListIcon className="h-6 w-6" />}
          title="Your check-ins"
          description="Answer your trainer's check-in questions and add progress photos. Everything stays in one timeline with their replies, so you can look back over months of progress."
        />
      )}
    </>
  )
}
