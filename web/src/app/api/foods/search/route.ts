import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { toCatalogFood } from '@/lib/nutrition-data'

// Food search (O7, step 2): the USDA everyday foods, ranked by public.search_foods. Signed-in
// users only — the function is not granted to anon, and the catalogue is readable only by
// `authenticated`. A GET so the browser can abort a stale keystroke's request.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')?.trim() ?? ''
  if (q.length < 2) return NextResponse.json({ foods: [] })

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to search foods.' }, { status: 401 })

  const { data, error } = await supabase.rpc('search_foods', { _q: q.slice(0, 80), _limit: 20 })
  if (error) return NextResponse.json({ error: 'Search is not available right now.' }, { status: 500 })
  return NextResponse.json({ foods: (data ?? []).map(toCatalogFood) })
}
