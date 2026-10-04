-- The client agreement now tracks Policies, and a change to what a client reads re-asks them.
--
-- Found 2026-10-04 while preparing a demo. Since 2026-09-09 the agreement's draft quotes the
-- trainer's own cancellation window and session expiry ("Cancel more than 24 hours before a
-- session…", "…expire 90 days after purchase"). But the numbers were filled in ONCE, when the
-- draft was dropped into the editor, and saved as literal text. Change Policies afterwards and
-- the app enforces the new number while every client's agreement still states the old one —
-- the exact failure lib/waiver-template.ts was written to prevent: "a term the client agreed
-- to that the app does not honour". Nothing re-asked anyone, because the version trigger
-- (20260822000001) only watched `waiver_text`, and the text never changed.
--
-- The fix is to store the agreement with its placeholders ({{business}}, {{cancelWindow}},
-- {{validity}}) and fill them in when it is READ, so it always states what the app does — and
-- to bump the version whenever the agreement AS A CLIENT READS IT changes, whichever input
-- moved: the wording, a quoted policy number, or the business name it quotes. An edit that
-- leaves the reading identical (e.g. "24 hours" → "{{cancelWindow}}" while the window is 24)
-- does not re-ask anyone, because nobody's terms changed.

-- ---------------------------------------------------------------------------
-- 1. The agreement as a client reads it
-- ---------------------------------------------------------------------------

-- MUST stay in step with renderAgreement() in src/lib/waiver-template.ts and with the
-- fallbacks in src/lib/policies.ts (24 hours, 90 days, validity at least 1 day).
-- `verify:agreement` reads this file and checks the tokens, defaults and wording match.
--
-- It is only ever compared, never shown: the app renders the agreement itself. A drift here
-- would therefore show up as a missed or a spurious re-ask, which is why the suite guards it.
create or replace function public._agreement_as_read(_text text, _name text, _policies jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(coalesce(_text, ''),
           '{{business}}', coalesce(nullif(btrim(_name), ''), 'the business')),
           '{{cancelWindow}}', p.h || case when p.h = 1 then ' hour' else ' hours' end),
           '{{validity}}', p.d || case when p.d = 1 then ' day' else ' days' end)
  from (
    select
      case when (_policies ->> 'cancellation_window_hours') ~ '^[0-9]{1,9}$'
           then (_policies ->> 'cancellation_window_hours')::integer
           else 24 end as h,
      case when (_policies ->> 'credit_validity_days') ~ '^[0-9]{1,9}$'
            and (_policies ->> 'credit_validity_days')::integer >= 1
           then (_policies ->> 'credit_validity_days')::integer
           else 90 end as d
  ) p
$$;

-- Internal: called only by the trigger below, which is SECURITY DEFINER. Same treatment as
-- _apply_credit and _refresh_credit_deadline — no role calls it directly.
revoke execute on function public._agreement_as_read(text, text, jsonb)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Re-ask when the reading changes
-- ---------------------------------------------------------------------------

-- Replaces the 20260822000001 version, which compared `waiver_text` alone. The pin is kept:
-- an update naming waiver_version still cannot move it in either direction.
--
-- SECURITY DEFINER so it can call the revoked helper whoever performs the update — the trainer
-- (business profile save), postgres (set_tenant_policies, set_tenant_branding) or service_role.
-- It reads nothing but OLD and NEW, so running as the owner widens nothing.
create or replace function public.tenants_bump_waiver_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public._agreement_as_read(new.waiver_text, new.name, new.policies)
     is distinct from public._agreement_as_read(old.waiver_text, old.name, old.policies) then
    new.waiver_version := old.waiver_version + 1;
  else
    -- Pin it, so a crafted update naming waiver_version can't move it either.
    new.waiver_version := old.waiver_version;
  end if;
  return new;
end;
$$;

-- A trigger function cannot be called outside a trigger, but it is SECURITY DEFINER now, so
-- it gets the same explicit revoke as every other definer function in this schema.
revoke execute on function public.tenants_bump_waiver_version() from public, anon, authenticated;

-- The trigger itself (tenants_bump_waiver_version, BEFORE UPDATE on public.tenants) is
-- unchanged and keeps pointing at this function.

-- ---------------------------------------------------------------------------
-- 3. Link agreements that were saved from the draft
-- ---------------------------------------------------------------------------

-- An agreement saved before today holds the numbers as literal text. Swap each of the
-- draft's own number phrases back to its placeholder — but ONLY where the literal equals the
-- value in force now, so the agreement reads exactly as it did. The trigger above sees an
-- identical reading and leaves the version alone: nobody is re-asked by this migration.
--
-- Wording a trainer wrote themselves is never touched unless it uses the draft's exact
-- phrases, and an agreement whose numbers already disagree with Policies is left literal
-- (linking it would change what clients read without asking them — that is a decision for
-- the trainer, and the Policies screen now tells him the agreement doesn't follow it).
--
-- Only rows whose text actually changes are written: an untouched row would still get a new
-- `updated_at`, which the logo URL uses as its cache-buster.
with linked as (
  select t.id,
    replace(replace(replace(replace(t.waiver_text,
      'expire ' || public._agreement_as_read('{{validity}}', t.name, t.policies) || ' after purchase',
      'expire {{validity}} after purchase'),
      'expire ' || public._agreement_as_read('{{validity}}', t.name, t.policies) || ' from that date',
      'expire {{validity}} from that date'),
      'Cancel more than ' || public._agreement_as_read('{{cancelWindow}}', t.name, t.policies) || ' before a session',
      'Cancel more than {{cancelWindow}} before a session'),
      'I release ' || public._agreement_as_read('{{business}}', t.name, t.policies) || ' and its trainers',
      'I release {{business}} and its trainers') as text
  from public.tenants t
  where coalesce(t.waiver_text, '') <> ''
)
update public.tenants t
set waiver_text = l.text
from linked l
where l.id = t.id
  and l.text is distinct from t.waiver_text;
