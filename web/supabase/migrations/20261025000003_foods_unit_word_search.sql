-- Two fixes to the food catalogue (O7), both found walking the barcode scanner on 2026-10-25.
--
-- 1. A drink reads in ml even when its label gives no serving. Open Food Facts' figures for a
--    drink are per 100 ml, and until now only a serving could say so (`portions[].unit`), so a
--    bottle with no serving size logged "250 g". `unit` says it for the food itself. Every USDA
--    food is per 100 g, the default.
alter table public.foods
  add column if not exists unit text not null default 'g';
alter table public.foods
  add constraint foods_unit check (unit in ('g', 'ml'));

-- 2. Search: a word typed that ends a word in a name ranks before one that only starts a word, and
--    that before one buried inside a word. Every name that contains the words still comes back
--    ("burger" must find "Cheeseburger"), and the three tiers that say what the food IS are
--    unchanged. Only the last tier is split, because "cola" brought
--    up "Pina Colada", then "Chocolate dip", ahead of the colas:
--   3  every word typed ends a word in the name   ("Rum and cola", "Coca-Cola", "Blueberries")
--   4  every word typed starts a word in the name ("Pina Colada")
--   5  anything else that contains them all       ("Chocolate dip")
--    Ending a word ranks with being one, because food names are compounds whose LAST part says
--    what they are: blue-berries, cheese-burger, wal-nut, chick-pea. Ranking whole words alone
--    above them sent "berries" to babyfood and a breakfast cereal before blueberries.
-- A word reaches the patterns only after `cleaned` has kept letters, digits and spaces, so it
-- cannot carry regex syntax.
create or replace function public.search_foods(_q text, _limit integer default 20)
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
      -- The plural is let go here as it is above: "berries" is cleaned to "berrie", which still
      -- ends "berries, mixed" and "blueberries, raw".
      when not exists (select 1 from words where f.search_text !~ (words.w || 's?\M')) then 3
      when not exists (select 1 from words where f.search_text !~ ('\m' || words.w)) then 4
      else 5
    end,
    f.rank,
    length(f.name),
    f.name
  limit greatest(1, least(coalesce(_limit, 20), 50))
$$;

-- `create or replace` keeps the grants; restated so this file reads complete.
revoke execute on function public.search_foods(text, integer) from public, anon;
grant execute on function public.search_foods(text, integer) to authenticated, service_role;
