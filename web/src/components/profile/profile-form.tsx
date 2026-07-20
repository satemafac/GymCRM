'use client'

import { useActionState } from 'react'
import { Input, Label, SubmitButton } from '@/components/ui/form'
import { cmToFtIn, kgToLb } from '@/lib/units'
import type { ActionState } from '@/app/actions/profile'
import type { ProfileRow } from '@/lib/profile-data'

// A single-select "pill" group, rendered as native radios so it stays keyboard- and
// screen-reader-navigable. The label wraps the input (has-[:checked] styles the pill), and
// the set is a fieldset so the legend names the group. Praised in the competitor UX
// teardown — the one input pattern their client's tools got right.
function Pills({
  legend,
  name,
  options,
  defaultValue,
}: {
  legend: string
  name: string
  options: { value: string; label: string }[]
  defaultValue?: string | null
}) {
  return (
    <fieldset>
      <legend className="mb-1 block text-sm text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-border bg-elevated px-4 text-sm text-muted transition-[transform,color,border-color,background-color] duration-100 ease-out has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-brand-foreground has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand active:scale-95"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              defaultChecked={defaultValue === o.value}
              className="absolute h-0 w-0 opacity-0"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ProfileForm({
  profile,
  action,
  submitLabel,
  skipAction,
}: {
  profile: ProfileRow | null
  /** useActionState-compatible: completeOnboarding on the flow, saveProfile on the editor. */
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>
  submitLabel: string
  /** A plain form action, present only during onboarding. Rendered as its OWN form — a
      button inside the main form can't carry a different action, and forms can't nest. */
  skipAction?: () => Promise<void>
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, undefined)

  const ht = profile?.heightCm != null ? cmToFtIn(profile.heightCm) : null
  const weightLb = profile?.weightKg != null ? kgToLb(profile.weightKg) : null

  return (
    <>
      <form action={formAction} className="space-y-5">
        <div>
          <Label htmlFor="fullName">Name</Label>
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            defaultValue={profile?.fullName ?? ''}
            required
          />
        </div>

        <div>
          <Label htmlFor="phone">Phone</Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="(301) 555-0142"
            defaultValue={profile?.phone ?? ''}
          />
        </div>

        <Pills
          legend="Gender"
          name="gender"
          defaultValue={profile?.gender}
          options={[
            { value: 'Female', label: 'Female' },
            { value: 'Male', label: 'Male' },
            { value: 'Non-binary', label: 'Non-binary' },
            { value: 'Prefer not to say', label: 'Prefer not to say' },
          ]}
        />

        <div>
          <Label htmlFor="birthDate">Date of birth</Label>
          <Input id="birthDate" name="birthDate" type="date" defaultValue={profile?.birthDate ?? ''} />
        </div>

        <div>
          <Label htmlFor="heightFeet">Height</Label>
          <div className="flex items-center gap-2">
            <Input
              id="heightFeet"
              name="heightFeet"
              type="number"
              inputMode="numeric"
              min={1}
              max={8}
              placeholder="5"
              defaultValue={ht ? ht.feet : ''}
              className="tabular-nums"
            />
            <span className="text-sm text-muted">ft</span>
            <Input
              name="heightInches"
              type="number"
              inputMode="numeric"
              min={0}
              max={11}
              placeholder="10"
              defaultValue={ht ? ht.inches : ''}
              aria-label="Height, inches"
              className="tabular-nums"
            />
            <span className="text-sm text-muted">in</span>
          </div>
        </div>

        <div>
          <Label htmlFor="weightLb">Weight</Label>
          <div className="flex items-center gap-2">
            <Input
              id="weightLb"
              name="weightLb"
              type="number"
              inputMode="decimal"
              placeholder="165"
              defaultValue={weightLb ?? ''}
              className="tabular-nums"
            />
            <span className="text-sm text-muted">lb</span>
          </div>
        </div>

        <Pills
          legend="How often do you train?"
          name="trainingFrequency"
          defaultValue={profile?.trainingFrequency}
          options={[
            { value: '1-2x / week', label: '1–2× / wk' },
            { value: '3-4x / week', label: '3–4× / wk' },
            { value: '5-6x / week', label: '5–6× / wk' },
            { value: 'Daily', label: 'Daily' },
          ]}
        />

        <Pills
          legend="How do you train with your coach?"
          name="clientType"
          defaultValue={profile?.clientType}
          options={[
            { value: 'in_person', label: 'In person' },
            { value: 'virtual', label: 'Virtual' },
            { value: 'hybrid', label: 'Hybrid' },
          ]}
        />

        <div>
          <Label htmlFor="goals">What are you working toward?</Label>
          <textarea
            id="goals"
            name="goals"
            rows={3}
            placeholder="Get stronger, lose 15 lb, run a 10k without stopping…"
            defaultValue={profile?.goals ?? ''}
            className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
          />
        </div>

        <div>
          <Label htmlFor="limitations">Injuries or limitations your coach should know about</Label>
          <textarea
            id="limitations"
            name="limitations"
            rows={3}
            placeholder="Left knee ACL repair 2023, tight lower back in the mornings…"
            defaultValue={profile?.limitations ?? ''}
            className="w-full rounded-lg border border-border bg-elevated px-3 py-2 text-base text-fg placeholder:text-subtle outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"
          />
        </div>

        {state?.error && <p className="text-sm text-danger">{state.error}</p>}
        {state?.ok && <p className="text-sm text-brand">{state.ok}</p>}

        <SubmitButton>{submitLabel}</SubmitButton>
      </form>

      {skipAction && (
        <form action={skipAction} className="mt-2">
          <button
            type="submit"
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center text-sm text-muted transition-colors hover:text-fg"
          >
            I&apos;ll do this later
          </button>
        </form>
      )}
    </>
  )
}
