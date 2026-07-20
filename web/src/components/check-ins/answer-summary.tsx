/* eslint-disable @next/next/no-img-element */
import type { AnswerRow } from '@/lib/check-in-data'

// next/image is not usable here: these are time-limited signed URLs from a private bucket,
// so the optimiser would cache a link that expires — and re-signing on every render defeats
// the cache anyway. A plain <img> with explicit sizing is the honest choice.
function renderValue(a: AnswerRow, photoUrls: Record<string, string>) {
  switch (a.type) {
    case 'number':
    case 'scale':
      return a.numberValue == null ? (
        <span className="text-subtle">No answer</span>
      ) : (
        <span className="tabular-nums">{a.numberValue}</span>
      )
    case 'yes_no':
      return a.boolValue == null ? (
        <span className="text-subtle">No answer</span>
      ) : (
        <span>{a.boolValue ? 'Yes' : 'No'}</span>
      )
    case 'photo': {
      const url = a.photoPath ? photoUrls[a.photoPath] : undefined
      if (!url) return <span className="text-subtle">No photo</span>
      return (
        <img
          src={url}
          alt={a.prompt}
          className="mt-1 max-h-80 w-auto rounded-lg border border-border"
        />
      )
    }
    default:
      return a.textValue ? (
        <span className="whitespace-pre-wrap">{a.textValue}</span>
      ) : (
        <span className="text-subtle">No answer</span>
      )
  }
}

export function AnswerSummary({
  answers,
  photoUrls,
}: {
  answers: AnswerRow[]
  photoUrls: Record<string, string>
}) {
  if (answers.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
        Not submitted yet.
      </p>
    )
  }

  return (
    <dl className="space-y-3">
      {answers.map((a) => (
        <div key={a.id} className="rounded-xl border border-border bg-card p-4">
          <dt className="text-sm text-muted">{a.prompt}</dt>
          <dd className="mt-1 text-base text-fg">{renderValue(a, photoUrls)}</dd>
        </div>
      ))}
    </dl>
  )
}
