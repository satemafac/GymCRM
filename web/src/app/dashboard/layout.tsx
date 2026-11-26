import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  ArrowRightStartOnRectangleIcon,
  BuildingStorefrontIcon,
  ChatBubbleLeftRightIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline'
import { getSessionContext } from '@/lib/auth-context'
import { readBranding, brandingCss } from '@/lib/branding'
import { clientUnreadCount, staffUnreadCount } from '@/lib/message-data'
import { clientNav, phoneItems, sidebarGroups, trainerNav } from '@/lib/nav'
import { hasSessions } from '@/lib/client-type'
import { dueTaskCount } from '@/lib/task-data'
import { createClient } from '@/lib/supabase/server'
import { getNotifications } from '@/lib/scheduling-data'
import { hasAcceptedWaiver, waiverIsConfigured } from '@/lib/waiver-data'
import { signOut } from '@/app/actions/auth'
import { InstallPrompt } from '@/components/install-prompt'
import { PullToRefresh } from '@/components/pull-to-refresh'
import { BottomTabBar, SideNav } from '@/components/nav/app-tabs'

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
  // Both roles carry a message badge now. The trainer's phone bar is still full, so on a phone
  // his lives on the header's message icon; on a desktop, beside Clients in the sidebar.
  const messageUnread = ctx.isCoach
    ? await staffUnreadCount(supabase, ctx.active.tenant_id)
    : await clientUnreadCount(supabase, ctx.active.tenant_id)
  // Where everything lives is lib/nav.ts — one list, rendered as the phone's bottom bar and
  // as the desktop's grouped sidebar.
  const nav = ctx.isCoach
    ? trainerNav({
        activity: unread,
        messages: messageUnread,
        tasks: await dueTaskCount(supabase, ctx.active.tenant_id),
      })
    : clientNav({
        activity: unread,
        messages: messageUnread,
        hasProgramming: ctx.hasProgramming,
        hasNutrition: ctx.hasNutrition,
        hasSessions: hasSessions(ctx.clientType),
      })

  // His mark, if he has set one — this is the thing that makes it HIS app on a client's phone
  // rather than ours with his name typed in. Falls back to the name, which is what every
  // tenant has on day one. Shown once: in the header on a phone, atop the sidebar on desktop.
  const brand = logoSrc ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoSrc}
      alt={ctx.active.tenants?.name ?? ''}
      className="h-7 w-auto max-w-[9rem] object-contain"
    />
  ) : (
    <p className="truncate text-sm text-muted">{ctx.active.tenants?.name}</p>
  )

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

      <BottomTabBar items={phoneItems(nav)} />

      <PullToRefresh>
        {/* 7rem clears the fixed bar (48px row + 20px padding + border) with room to spare.
            A constant for the same reason the bar uses one: sizing this from
            env(safe-area-inset-bottom) misbehaved on the real device in both directions. */}
        <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:flex lg:gap-8 lg:pb-12 lg:pt-10">
          <SideNav
            groups={sidebarGroups(nav)}
            brand={
              // Same mark, but the name may take two lines here: the sidebar is narrow, and
              // "Untapped Potential Performance" truncated to "…Perform…" is not his name.
              logoSrc ? brand : (
                <p className="line-clamp-2 text-sm font-medium leading-snug text-fg">
                  {ctx.active.tenants?.name}
                </p>
              )
            }
          />

          <div className="min-w-0 flex-1 space-y-4 sm:space-y-6">
            <header className="flex items-center justify-between gap-3 lg:justify-end">
              <div className="flex min-w-0 items-center gap-2 lg:hidden">{brand}</div>
              <div className="flex shrink-0 items-center gap-2">
                <InstallPrompt />
                {/* The trainer's Messages, on a phone. His bottom bar is at its six-slot
                    ceiling (lib/nav.ts), so it lives where most messaging apps keep it. The
                    desktop sidebar has its own entry, so this hides there. */}
                {ctx.isCoach && (
                  <Link
                    href="/dashboard/messages"
                    aria-label={messageUnread ? `Messages, ${messageUnread} unread` : 'Messages'}
                    title="Messages"
                    className="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg lg:hidden"
                  >
                    <ChatBubbleLeftRightIcon className="h-5 w-5" aria-hidden />
                    {messageUnread > 0 && (
                      <span
                        className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold tabular-nums text-brand-foreground"
                        aria-hidden
                      >
                        {messageUnread > 9 ? '9+' : messageUnread}
                      </span>
                    )}
                  </Link>
                )}
                {/* Top-right is where account access lives. A client edits their intake; a
                    trainer edits the business identity clients see. */}
                {ctx.isCoach ? (
                  <Link
                    href="/dashboard/business"
                    aria-label="Business profile"
                    title="Business profile"
                    className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border border-border text-muted transition-colors hover:border-border-strong hover:text-fg lg:hidden"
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
