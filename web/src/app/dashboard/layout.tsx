import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  ArrowRightStartOnRectangleIcon,
  BuildingStorefrontIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { readBranding, brandingCss } from '@/lib/branding'
import { clientUnreadCount } from '@/lib/message-data'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { hasAcceptedWaiver, waiverIsConfigured } from '@/lib/waiver-data'
import { signOut } from '@/app/actions/auth'
import { InstallPrompt } from '@/components/install-prompt'
import { PullToRefresh } from '@/components/pull-to-refresh'
import { BottomTabBar, SideTabs, type Tab } from '@/components/nav/app-tabs'

// Six is the hard ceiling on a 375px phone — at 11px labels that leaves ~54px of text
// room per tab, which "Check-ins" only just fits. Do not add a seventh.
//
// Workouts holds the slot Library used to: the builder is where the trainer actually
// works, and the exercise library is the raw material for it, reached from that screen.
// A library is a resource for programming, not a peer destination. Check-ins earns its own
// slot instead — it is the client's ranked #1 want, and burying the trainer's half of it
// behind a link would be the wrong side of that trade.
function trainerTabs(unread: number): Tab[] {
  return [
    // exact: /dashboard is the index. Without this it prefix-matches every child route,
    // so standing in the exercise library lit up "Today".
    { key: 'today', href: '/dashboard', label: 'Today', exact: true },
    { key: 'clients', href: '/dashboard/clients', label: 'Clients' },
    // The library is reached from Workouts and feeds it, so it keeps Workouts lit rather
    // than leaving no tab active — you are still inside programming.
    { key: 'workouts', href: '/dashboard/workouts', label: 'Workouts', owns: ['/dashboard/library'] },
    { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins' },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', badge: unread },
    { key: 'schedule', href: '/dashboard/scheduling', label: 'Schedule' },
  ]
}

// An in-person client loses Workouts entirely — they book sessions and check in, and the
// programming is sold separately. Check-ins stay: they are the trainer's #1 feature and have
// nothing to do with whether someone trains online.
//
// Hiding the tab is the cosmetic half. The real gate is RLS (20260822000003), which returns
// zero template rows to the same client — a tab you can reach by typing the URL is not
// something you can charge for.
function clientTabs(unread: number, hasProgramming: boolean, messages: number): Tab[] {
  return [
    { key: 'today', href: '/dashboard', label: 'Sessions', exact: true },
    ...(hasProgramming
      ? [{ key: 'workouts', href: '/dashboard/workouts', label: 'Workouts' } as Tab]
      : []),
    { key: 'checkins', href: '/dashboard/check-ins', label: 'Check-ins' },
    // A client has exactly one conversation, so this is a tab rather than something buried
    // in Activity. The badge is replies from their trainer they haven't opened yet.
    { key: 'messages', href: '/dashboard/messages', label: 'Messages', badge: messages },
    { key: 'alerts', href: '/dashboard/alerts', label: 'Activity', badge: unread },
  ]
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getSessionContext()
  if (!ctx) redirect('/login')

  // Before a workspace exists the page renders the setup form; no shell, since every tab
  // would lead nowhere.
  if (!ctx.active) return <>{children}</>

  // A newly-accepted client has an empty profile — send them through onboarding once before
  // they land in the app. Clients only: staff don't have an intake, and skipping stamps
  // onboarded_at so this fires exactly once. /onboarding lives outside this layout, so the
  // redirect can't loop.
  if (!ctx.isCoach && !ctx.onboardedAt) redirect('/onboarding')

  const supabase = await createClient()

  // The waiver gate. Only fires once the trainer has actually written one, and compares
  // VERSIONS rather than checking for any acceptance at all — editing the text bumps the
  // version, which is what makes amended terms re-prompt instead of silently applying to
  // people who agreed to something else. /waiver lives outside this layout, so no loop.
  if (!ctx.isCoach && waiverIsConfigured(ctx.active)) {
    const version = ctx.active.tenants!.waiver_version
    if (!(await hasAcceptedWaiver(supabase, ctx.active.tenant_id, ctx.profileId, version))) {
      redirect('/waiver')
    }
  }

  const { unread } = await getNotifications(supabase, ctx.active.tenant_id, 1)

  // Branding rides on the session context, so this costs no extra query. The bucket is
  // public, so the URL needs no signing round trip either.
  const branding = readBranding(ctx.active.tenants?.branding)
  const logoSrc = branding.logoUrl
    ? supabase.storage.from('branding').getPublicUrl(branding.logoUrl).data.publicUrl
    : null
  const accentCss = brandingCss(branding.accentColor)
  // The trainer's nav is at its six-tab ceiling, so his unread messages surface on Today
  // instead of a tab; only the client's count is needed here.
  const messageUnread = ctx.isCoach ? 0 : await clientUnreadCount(supabase, ctx.active.tenant_id)
  const tabs = ctx.isCoach
    ? trainerTabs(unread)
    : clientTabs(unread, ctx.hasProgramming, messageUnread)

  return (
    <>
      {/* OUTSIDE PullToRefresh, and it must stay that way. Pull-to-refresh puts a transform
          on its wrapper, and a transformed ancestor becomes the containing block for
          position:fixed — so nesting the bar inside made it ride down the screen with the
          page on every pull instead of staying pinned to the bottom. */}
      {/* Two custom properties, injected once for the whole signed-in app. Narrow on
          purpose: a tenant can recolour the accent and nothing else, so the worst a bad hex
          can do is make one colour ugly rather than make the app unreadable. */}
      {accentCss && <style>{accentCss}</style>}

      <BottomTabBar tabs={tabs} />

      <PullToRefresh>
        {/* 7rem clears the fixed bar (48px row + 20px padding + border) with room to spare.
            A constant for the same reason the bar uses one: sizing this from
            env(safe-area-inset-bottom) misbehaved on the real device in both directions. */}
        <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:flex lg:gap-8 lg:pb-12 lg:pt-10">
          <SideTabs tabs={tabs} />

          <div className="min-w-0 flex-1 space-y-4 sm:space-y-6">
            <header className="flex items-center justify-between gap-3">
              {/* His mark, if he has set one — this is the thing that makes it HIS app on a
                  client's phone rather than ours with his name typed in. Falls back to the
                  name, which is what every tenant has on day one. */}
              <div className="flex min-w-0 items-center gap-2">
                {logoSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoSrc}
                    alt={ctx.active.tenants?.name ?? ''}
                    className="h-7 w-auto max-w-[9rem] object-contain"
                  />
                ) : (
                  <p className="truncate text-sm text-muted">{ctx.active.tenants?.name}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <InstallPrompt />
                {/* Top-right is where account access lives. A client edits their intake; a
                    trainer edits the business identity clients see. */}
                {ctx.isCoach ? (
                  <Link
                    href="/dashboard/business"
                    aria-label="Business profile"
                    title="Business profile"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <BuildingStorefrontIcon className="h-5 w-5" aria-hidden />
                  </Link>
                ) : (
                  <Link
                    href="/dashboard/profile"
                    aria-label="Your details"
                    title="Your details"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <UserCircleIcon className="h-5 w-5" aria-hidden />
                  </Link>
                )}
                <form action={signOut}>
                  <button
                    type="submit"
                    aria-label="Sign out"
                    title="Sign out"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <ArrowRightStartOnRectangleIcon className="h-5 w-5" aria-hidden />
                  </button>
                </form>
              </div>
            </header>

            {children}
          </div>
        </div>
      </PullToRefresh>
    </>
  )
}
