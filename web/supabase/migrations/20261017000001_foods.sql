-- Food search (O7, nutrition step 2): a catalogue of foods to log from, instead of typing a label.
--
-- The catalogue is reference data shared by every workspace, like a dictionary, so it carries no
-- tenant_id: anyone signed in may read it and nobody writes it but a migration. The USDA's
-- everyday foods arrive in the next migration (20261017000002, generated from FoodData Central);
-- Open Food Facts products, looked up by barcode, will be cached here too (`source` = 'off').
--
-- Numbers are per 100 g. A logged food keeps the numbers it was logged with (food_logs), so
-- refreshing the catalogue never rewrites anybody's history.

create table public.foods (
  id          text primary key,               -- 'usda:fndds:2705385', later 'off:0123456789012'
  source      text not null,
  name        text not null,
  category    text,
  search_text text generated always as (lower(name)) stored,
  -- How readily it comes up: survey foods (named as eaten) 0, Foundation 1, SR Legacy 2.
  rank        smallint not null default 2,
  calories    numeric(7, 1) not null,
  protein_g   numeric(6, 2) not null default 0,
  carbs_g     numeric(6, 2) not null default 0,
  fat_g       numeric(6, 2) not null default 0,
  -- Household measures: [{"label": "1 cup", "grams": 246}]. Grams are always offered as well.
  portions    jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  constraint foods_source check (source in ('usda', 'off')),
  constraint foods_name check (char_length(btrim(name)) between 1 and 200),
  constraint foods_numbers check (
    calories between 0 and 1000 and protein_g between 0 and 100 and carbs_g between 0 and 100 and fat_g between 0 and 100
  ),
  constraint foods_portions check (jsonb_typeof(portions) = 'array')
);

alter table public.foods enable row level security;

create policy foods_read on public.foods for select to authenticated using (true);

grant select on public.foods to authenticated;
grant select, insert, update, delete on public.foods to service_role;

-- What a log entry was logged from, when it came from the catalogue. Set null if the food is
-- ever removed: the entry's own numbers are what count.
alter table public.food_logs
  add column if not exists food_id text references public.foods (id) on delete set null;

-- Search. Every word typed must appear in the name; then the ranking follows how USDA names
-- foods — "Food, descriptor, descriptor" — so the part before the first comma says what the food
-- IS, and that decides first:
--   0  it is exactly what was typed       ("chicken breast" → "Chicken breast, rotisserie"), or
--      it is the second part under a broad heading, as survey foods name fish and meat ("salmon" →
--      "Fish, salmon, raw") — only under a heading, or "eggs" would bring up "Taquito, egg" first
--   1  it is one of the words typed      ("white rice"     → "Rice, white, cooked")
--   2  the name starts with the first word as a whole word
--   3  anything else that contains them all
-- then the friendlier source, then the shorter name. Plurals are let go on both sides, so "eggs"
-- finds "Egg, whole" and "strawberries" still finds "Strawberries, raw". Until this ranking,
-- "eggs" brought up Eggnog first and "salmon" Salmon salad, then canned sockeye.
create function public.search_foods(_q text, _limit integer default 20)
returns setof public.foods
language sql
stable
security invoker
set search_path = ''
as $$
  with cleaned as (
    select regexp_replace(
             lower(regexp_replace(coalesce(_q, ''), '[^[:alnum:][:space:]]', ' ', 'g')),
             '([[:alpha:]]{3,})s\M', '\1', 'g') as q
  ),
  words as (
    select n, w
    from cleaned, unnest(regexp_split_to_array(btrim(cleaned.q), '\s+')) with ordinality as t(w, n)
    where w <> ''
  ),
  phrase as (select string_agg(w, ' ' order by n) as p, min(w) filter (where n = 1) as first from words)
  select f.*
  from public.foods f, phrase
  where phrase.p is not null
    and not exists (select 1 from words where position(words.w in f.search_text) = 0)
  order by
    case
      when regexp_replace(btrim(split_part(f.search_text, ',', 1)), '([[:alpha:]]{3,})s\M', '\1', 'g') = phrase.p
        or (btrim(split_part(f.search_text, ',', 1)) in ('fish', 'beef', 'pork', 'lamb', 'veal', 'chicken', 'turkey', 'duck', 'cheese')
            and regexp_replace(btrim(split_part(f.search_text, ',', 2)), '([[:alpha:]]{3,})s\M', '\1', 'g') = phrase.p) then 0
      when regexp_replace(btrim(split_part(f.search_text, ',', 1)), '([[:alpha:]]{3,})s\M', '\1', 'g') in (select w from words) then 1
      when f.search_text ~ ('^' || phrase.first || '\M') then 2
      else 3
    end,
    f.rank,
    length(f.name),
    f.name
  limit greatest(1, least(coalesce(_limit, 20), 50))
$$;

revoke execute on function public.search_foods(text, integer) from public, anon;
grant execute on function public.search_foods(text, integer) to authenticated, service_role;
