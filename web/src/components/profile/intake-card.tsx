import { ageFromBirthDate, cmToFtIn, kgToLb } from '@/lib/units'
import { isProfileThin, type ProfileRow } from '@/lib/profile-data'
import { CLIENT_TYPE_LABELS } from '@/lib/client-type'

function Field({
  label,
  value,
  href,
}: {
  label: string
  value: string | null
  /** Makes the value actionable — a tap-to-mail or tap-to-call rather than something to retype. */
  href?: string | null
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className={`mt-0.5 truncate text-sm ${value ? 'text-fg' : 'text-subtle'}`}>
        {value && href ? (
          <a
            href={href}
            className="underline decoration-border underline-offset-4 transition-colors hover:decoration-brand"
          >
            {value}
          </a>
        ) : (
          (value ?? '—')
        )}
      </dd>
    </div>
  )
}

// The trainer's read-only view of a client's §3.8 intake. Height/weight are shown imperial
// (they're stored metric); age derives from birth_date so a stale hardcoded age can't drift.
export function IntakeCard({ profile }: { profile: ProfileRow }) {
  const ht = profile.heightCm != null ? cmToFtIn(profile.heightCm) : null
  const age = ageFromBirthDate(profile.birthDate)
  const thin = isProfileThin(profile)

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      {thin && (
        <p className="mb-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          This client hasn&apos;t filled in much yet — worth asking next session.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {/* Email was on the record and selected all along but never rendered, so a trainer
            could see a client's phone number and had no way to find their address — the one
            detail you need to contact someone who is not standing in front of you. */}
        <Field
          label="Email"
          value={profile.email}
          href={profile.email ? `mailto:${profile.email}` : null}
        />
        <Field
          label="Phone"
          value={profile.phone}
          href={profile.phone ? `tel:${profile.phone.replace(/[^+\d]/g, '')}` : null}
        />
        <Field label="Gender" value={profile.gender} />
        <Field label="Age" value={age != null ? String(age) : null} />
        <Field label="Height" value={ht ? `${ht.feet}′ ${ht.inches}″` : null} />
        <Field
          label="Weight"
          value={profile.weightKg != null ? `${kgToLb(profile.weightKg)} lb` : null}
        />
        <Field label="Trains" value={profile.trainingFrequency} />
        {/* Read-only here on purpose: the editable control lives on the roster, next to the
            other things the trainer decides about a client rather than things they told him. */}
        <Field
          label="Type"
          value={profile.clientType ? CLIENT_TYPE_LABELS[profile.clientType] : null}
        />
      </dl>

      {(profile.goals || profile.limitations) && (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          {profile.goals && (
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Goals</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-sm text-fg">{profile.goals}</dd>
            </div>
          )}
          {profile.limitations && (
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">
                Injuries / limitations
              </dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-sm text-fg">{profile.limitations}</dd>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
