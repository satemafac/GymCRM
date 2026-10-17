"""Build the USDA everyday-foods migration (O7, nutrition step 2) from FoodData Central downloads.

Source: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central.
fdc.nal.usda.gov — public domain (CC0 1.0). The three files, from /download-datasets:

  FoodData_Central_survey_food_json_2024-10-31.zip       FNDDS 2021-2023, foods "as eaten"
  FoodData_Central_foundation_food_json_2026-04-30.zip   Foundation Foods
  FoodData_Central_sr_legacy_food_json_2018-04.zip       SR Legacy (final release)

Usage (unzipped JSON files, in that order; run with python3 -I):

  python3 -I scripts/build-usda-foods.py survey.json foundation.json sr_legacy.json \\
      > supabase/migrations/20261017000002_usda_foods.sql

Each food keeps its name, its category, calories and macros per 100 g, and up to six household
portions with their weight in grams. Identical names (case-insensitive) collapse onto the
friendliest source: survey foods first (names as people eat them), then Foundation, then SR Legacy.
"""

import json
import sys

PRIORITY = {"fndds": 0, "foundation": 1, "sr": 2}
MAX_PORTIONS = 6


def nutrients(food):
    by_number = {}
    for n in food.get("foodNutrients") or []:
        num = (n.get("nutrient") or {}).get("number")
        unit = ((n.get("nutrient") or {}).get("unitName") or "").lower()
        amount = n.get("amount")
        if num and amount is not None:
            by_number.setdefault(num, (amount, unit))
    def g(num):
        v = by_number.get(num)
        return float(v[0]) if v else None
    protein, fat, carbs = g("203"), g("204"), g("205")
    # Energy in kcal: the food's own figure, else its Atwater figures, else 4/4/9 from the macros.
    kcal = None
    for num in ("208", "958", "957"):
        v = by_number.get(num)
        if v and v[1] == "kcal":
            kcal = float(v[0])
            break
    if kcal is None and None not in (protein, fat, carbs):
        kcal = 4 * protein + 4 * carbs + 9 * fat
    if kcal is None:
        return None
    # "Carbohydrate, by difference" is what is left after the rest are weighed, and for some meats
    # it comes out a shade below zero (bison, ground: -0.15 g). Nobody eats negative carbs.
    clamp = lambda v: max(0.0, v or 0.0)
    return {"kcal": max(0.0, kcal), "protein": clamp(protein), "carbs": clamp(carbs), "fat": clamp(fat)}


def number(x):
    return str(int(x)) if float(x).is_integer() else f"{x:g}"


def portions(food, source):
    out = []
    for p in sorted(food.get("foodPortions") or [], key=lambda p: p.get("sequenceNumber") or 99):
        grams = p.get("gramWeight") or 0
        if grams <= 0:
            continue
        unit = (p.get("measureUnit") or {}).get("name") or ""
        abbr = (p.get("measureUnit") or {}).get("abbreviation") or ""
        if source == "fndds":
            label = (p.get("portionDescription") or "").strip()
        else:
            if unit == "RACC":  # a labelling reference amount, not a measure anyone uses
                continue
            amount = p.get("amount") or 1
            what = (p.get("modifier") or "").strip()
            if unit and unit != "undetermined":
                what = f"{abbr or unit} {what}".strip() if what else (abbr or unit)
            label = f"{number(amount)} {what}".strip()
        if not label or label.lower().startswith("quantity not specified") or label.isdigit():
            continue
        label = label[:60]
        if any(l == label for l, _ in out):
            continue
        out.append((label, round(float(grams), 1)))
        if len(out) >= MAX_PORTIONS:
            break
    return out


def rows(path, key, source):
    with open(path) as f:
        foods = json.load(f)[key]
    for food in foods:
        if not isinstance(food, dict):  # the files carry the odd null entry
            continue
        n = nutrients(food)
        name = (food.get("description") or "").strip()
        if not n or not name:
            continue
        if source == "fndds":
            category = (food.get("wweiaFoodCategory") or {}).get("wweiaFoodCategoryDescription")
        else:
            category = (food.get("foodCategory") or {}).get("description")
        yield {
            "id": f"usda:{source}:{food['fdcId']}",
            "source": source,
            "name": name[:200],
            "category": (category or None) and category[:100],
            "n": n,
            "portions": portions(food, source),
        }


def sql_text(s):
    return "null" if s is None else "'" + s.replace("'", "''") + "'"


def main(survey, foundation, sr):
    best = {}
    for path, key, source in ((survey, "SurveyFoods", "fndds"), (foundation, "FoundationFoods", "foundation"), (sr, "SRLegacyFoods", "sr")):
        for r in rows(path, key, source):
            k = r["name"].lower()
            if k not in best or PRIORITY[r["source"]] < PRIORITY[best[k]["source"]]:
                best[k] = r
    foods = sorted(best.values(), key=lambda r: (PRIORITY[r["source"]], r["name"].lower()))
    counts = {s: sum(1 for r in foods if r["source"] == s) for s in PRIORITY}
    print(f"-- USDA everyday foods (O7, nutrition step 2): {len(foods)} foods —"
          f" {counts['fndds']} survey (FNDDS 2021-2023), {counts['foundation']} Foundation (04/2026),"
          f" {counts['sr']} SR Legacy (04/2018).")
    print("-- Generated by web/scripts/build-usda-foods.py from FoodData Central's downloads; do not edit by hand.")
    print("-- Source: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. fdc.nal.usda.gov (CC0 1.0).")
    print("-- Re-running it replaces the USDA rows in place: logged food keeps its own numbers either way.")
    print()
    batch = []
    def flush():
        if not batch:
            return
        print("insert into public.foods (id, source, name, category, rank, calories, protein_g, carbs_g, fat_g, portions) values")
        print(",\n".join(batch))
        print("on conflict (id) do update set name = excluded.name, category = excluded.category, rank = excluded.rank,"
              " calories = excluded.calories, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,"
              " fat_g = excluded.fat_g, portions = excluded.portions;")
        print()
        batch.clear()
    for r in foods:
        n = r["n"]
        portions_json = json.dumps([{"label": l, "grams": g} for l, g in r["portions"]], separators=(",", ":"))
        batch.append(
            f"({sql_text(r['id'])}, 'usda', {sql_text(r['name'])}, {sql_text(r['category'])}, {PRIORITY[r['source']]},"
            f" {round(n['kcal'], 1)}, {round(n['protein'], 2)}, {round(n['carbs'], 2)}, {round(n['fat'], 2)}, {sql_text(portions_json)}::jsonb)"
        )
        if len(batch) >= 1000:
            flush()
    flush()
    print(f"-- {len(foods)} rows", file=sys.stderr)
    print(f"-- by source: {counts}", file=sys.stderr)
    print(f"-- with portions: {sum(1 for r in foods if r['portions'])}", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("usage: build-usda-foods.py survey.json foundation.json sr_legacy.json > migration.sql")
    main(*sys.argv[1:])
