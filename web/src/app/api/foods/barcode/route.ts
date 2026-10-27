import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { toCatalogFood } from '@/lib/nutrition-data'
import { barcodeCandidates, offFoodId } from '@/lib/barcode'
import { mapOffProduct, OFF_USER_AGENT, offProductUrl, type OffMapping } from '@/lib/open-food-facts'

// Barcode lookup (O7, step 3). Signed-in users only, like search. A barcode is read from the
// catalogue when someone has scanned it before; otherwise Open Food Facts is asked, and a usable
// answer is cached in `foods` as `off:<code>` so the next scan — anyone's — is a database read.
//
// The cache write uses the service role (only migrations and this route write `foods`), so it
// happens only after `mapOffProduct` has turned the product into a row it vouches for. The
// answer says whether it was stored: the log's `food_id` references `foods`, so an entry may
// name the product only once it is there.
const TIMEOUT_MS = 6000

type Answer = { status: number; body: Record<string, unknown> }

const refusal = (status: number, reason: string, error: string): Answer => ({ status, body: { reason, error } })

async function askOpenFoodFacts(code: string): Promise<OffMapping | 'failed'> {
  try {
    const res = await fetch(offProductUrl(code), {
      headers: { 'User-Agent': OFF_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    // v2 answers an unknown barcode with 404 and `status: 0`; the mapping reads that as not found.
    if (!res.ok && res.status !== 404) return 'failed'
    return mapOffProduct(code, await res.json())
  } catch {
    return 'failed'
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const candidates = barcodeCandidates(params.get('code') ?? '', params.get('format'))
  if (!candidates.length) {
    return NextResponse.json({ reason: 'invalid', error: 'That isn’t a valid barcode — check the numbers under the bars.' }, { status: 400 })
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to look up a barcode.' }, { status: 401 })

  // Scanned before? Then it is already ours to read, without asking anyone.
  const { data: cached } = await supabase.from('foods').select('*').in('id', candidates.map(offFoodId))
  for (const code of candidates) {
    const row = cached?.find((r) => r.id === offFoodId(code))
    if (row) return NextResponse.json({ food: toCatalogFood(row), stored: true, code })
  }

  // Ask Open Food Facts, reading by reading (an 8-digit code can be two different products).
  let answer: Answer | null = null
  for (const code of candidates) {
    const result = await askOpenFoodFacts(code)
    if (result === 'failed') {
      answer ??= refusal(502, 'lookup_failed', 'Couldn’t reach Open Food Facts just now. Try again, or type it in below.')
      continue
    }
    if (!result.ok) {
      // A product that exists says more than one that doesn't, so it wins the message.
      if (!answer || answer.body.reason === 'not_found') {
        answer =
          result.reason === 'not_found'
            ? refusal(404, 'not_found', 'This product isn’t in Open Food Facts yet. Type it in below, off the label.')
            : refusal(422, 'no_nutrition', `${result.message} Type it in below, off the label.`)
      }
      continue
    }

    const { error } = await createAdminClient().from('foods').upsert(result.row, { onConflict: 'id' })
    if (error) console.error('barcode cache write failed', code, error.message)
    return NextResponse.json({ food: toCatalogFood(result.row), stored: !error, code })
  }
  const final = answer ?? refusal(502, 'lookup_failed', 'Couldn’t look that up just now.')
  return NextResponse.json(final.body, { status: final.status })
}
