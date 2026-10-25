// The barcode scanner (O7, step 3) — which numbers are real (lib/barcode.ts) and what an Open
// Food Facts product may put in the shared catalogue (lib/open-food-facts.ts). Pure unit tests;
// no network. The fixtures follow OFF's documented v2 shape: `{ status, product: { …, nutriments } }`
// with numbers that may arrive as strings.
//
// The mapping is the boundary: the lookup route writes its output into `foods` with the service
// role, and `foods` is read by every workspace. So every way a crowd-edited product can be wrong
// is asserted here as refused or repaired, not trusted.
import { barcodeCandidates, checkDigit, expandUpcE, hasValidCheckDigit } from '../src/lib/barcode'
import { mapOffProduct, offIsDrink, offName, offServing } from '../src/lib/open-food-facts'
import { toCatalogFood } from '../src/lib/nutrition-data'
import { amountLabel } from '../src/lib/nutrition'

let pass = 0,
  fail = 0
const ok = (label: string, cond: boolean) => {
  if (cond) pass++
  else fail++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`)
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// --- Check digits -------------------------------------------------------------------------------
ok('EAN-13 check digit (Nutella, 3017624010701)', checkDigit('301762401070') === 1 && hasValidCheckDigit('3017624010701'))
ok('UPC-A check digit (036000291452)', hasValidCheckDigit('036000291452'))
ok('EAN-8 check digit (96385074)', hasValidCheckDigit('96385074'))
ok('one wrong digit fails the check', !hasValidCheckDigit('3017624010702') && !hasValidCheckDigit('3017624011701'))
ok('two digits swapped fail the check', !hasValidCheckDigit('3017624001701'))

// --- What to look a code up as ------------------------------------------------------------------
ok('a valid EAN-13 is looked up as itself', same(barcodeCandidates('3017624010701'), ['3017624010701']))
ok('spaces and dashes as printed under the bars are let go', same(barcodeCandidates(' 3 017624-010701 '), ['3017624010701']))
ok('UPC-A becomes the EAN-13 it equals, so one product has one id', same(barcodeCandidates('036000291452'), ['0036000291452']))
ok('a misread EAN-13 is not looked up at all', barcodeCandidates('3017624010702').length === 0)
ok('a misread UPC-A is not looked up at all', barcodeCandidates('036000291453').length === 0)
ok('letters are not a barcode', barcodeCandidates('30176240107O1').length === 0)
ok('other lengths are not a grocery barcode', barcodeCandidates('12345').length === 0 && barcodeCandidates('123456789012345').length === 0)
ok('UPC-E 01234565 writes out as UPC-A 012345000065', expandUpcE('01234565') === '012345000065')
ok('UPC-E with a last digit 0–2 moves it into the maker number (04252614 → 042100005264)', expandUpcE('04252614') === '042100005264')
ok('UPC-E with a bad check digit is not one', expandUpcE('01234566') === null)
ok('UPC-E must start with number system 0 or 1', expandUpcE('21234565') === null)
ok('a scanned EAN-8 is looked up as itself', same(barcodeCandidates('96385074', 'ean_8'), ['96385074']))
// 01234565 also passes as an EAN-8, so the scanner's format is what puts the UPC-E reading first.
ok('a scanned UPC-E is looked up as the full EAN-13 first', same(barcodeCandidates('01234565', 'upc_e'), ['0012345000065', '01234565']))
ok('a UPC-E that is no EAN-8 is looked up only as the EAN-13', same(barcodeCandidates('04252614'), ['0042100005264']))
// 00000000 is valid read either way, so a typed one (no format) tries both, EAN-8 first.
ok('a typed 8-digit code valid both ways is tried both ways', same(barcodeCandidates('00000000'), ['00000000', '0000000000000']))
ok('…and the scanner\'s format decides which first', same(barcodeCandidates('00000000', 'upc_e'), ['0000000000000', '00000000']))

// --- Open Food Facts → a catalogue row ----------------------------------------------------------
const nutella = {
  code: '3017624010701',
  status: 1,
  status_verbose: 'product found',
  product: {
    code: '3017624010701',
    product_name: 'Nutella',
    brands: 'Ferrero,Nutella',
    serving_size: '15 g',
    serving_quantity: 15,
    serving_quantity_unit: 'g',
    nutriments: {
      'energy-kcal_100g': 539,
      'energy-kj_100g': 2252,
      energy_100g: 2252,
      proteins_100g: 6.3,
      carbohydrates_100g: 57.5,
      fat_100g: 30.9,
    },
  },
}
const m = mapOffProduct('3017624010701', nutella)
ok('a complete product maps', m.ok)
if (m.ok) {
  ok('cached under off:<code> with source off', m.row.id === 'off:3017624010701' && m.row.source === 'off')
  ok('per-100 g numbers carried as given', m.row.calories === 539 && m.row.protein_g === 6.3 && m.row.carbs_g === 57.5 && m.row.fat_g === 30.9)
  ok('the brand is not repeated when the name already carries it', m.row.name === 'Nutella')
  ok('a bare "15 g" serving is "1 serving", 15 g', same(m.row.portions, [{ label: '1 serving', grams: 15 }]))
  ok('ranked after the USDA foods in search', m.row.rank > 2)
  ok('nothing to note about a complete product', m.notes.length === 0)
}

const withBrand = (p: Record<string, unknown>) => ({ status: 1, product: { brands: 'Fage', ...p } })
ok('the brand leads a name that lacks it', offName({ product_name: 'Total 0% Greek yogurt', brands: 'Fage, Fage UK' }) === 'Fage Total 0% Greek yogurt')
ok(
  'a company brand that already says the name stays out of it (the real Coca-Cola record)',
  offName({ product_name: 'Coca-Cola Original', product_name_en: 'Coca-Cola', brands: 'COCA-COLA SERVICES SA/NV' }) === 'Coca-Cola',
)
ok('the English name is preferred', offName({ product_name: 'Yaourt grec', product_name_en: 'Greek yogurt', brands: '' }) === 'Greek yogurt')
ok('the generic name stands in for a missing product name', offName({ generic_name: 'Oat drink' }) === 'Oat drink')
ok('control characters and runs of spaces do not reach the catalogue', offName({ product_name: 'Oat\u0000  \n bar' }) === 'Oat bar')

const long = mapOffProduct('3017624010701', withBrand({ product_name: 'x'.repeat(400), nutriments: { 'energy-kcal_100g': 100 } }))
ok('a name is cut to the catalogue\'s 200 characters', long.ok && long.row.name.length === 200 && long.row.name.endsWith('…'))

const kjOnly = mapOffProduct('3017624010701', withBrand({ product_name: 'Rye crispbread', nutriments: { 'energy-kj_100g': 1500, proteins_100g: 9, carbohydrates_100g: 70, fat_100g: 2 } }))
ok('kilojoules alone are converted to kcal (1500 kJ → 358.5)', kjOnly.ok && kjOnly.row.calories === 358.5)
ok('…and the conversion is noted', kjOnly.ok && kjOnly.notes.some((n) => /kilojoules/.test(n)))
const energyOnly = mapOffProduct('3017624010701', withBrand({ product_name: 'Rye crispbread', nutriments: { energy_100g: '1500' } }))
ok('OFF\'s plain `energy` (kJ, sent as a string) is converted too', energyOnly.ok && energyOnly.row.calories === 358.5)
const kjAsKcal = mapOffProduct('3017624010701', withBrand({ product_name: 'Crisps', nutriments: { 'energy-kcal_100g': 2240, 'energy-kj_100g': 2240 } }))
ok('kilojoules typed into the kcal box: the kJ figure is believed instead', kjAsKcal.ok && kjAsKcal.row.calories === 535.4)
ok('decimal commas are read ("6,3")', (() => {
  const r = mapOffProduct('3017624010701', withBrand({ product_name: 'Skyr', nutriments: { 'energy-kcal_100g': '63', proteins_100g: '11,0', carbohydrates_100g: '4', fat_100g: '0,2' } }))
  return r.ok && r.row.protein_g === 11 && r.row.fat_g === 0.2
})())

const refused = (label: string, body: unknown, reason: string) => {
  const r = mapOffProduct('3017624010701', body)
  ok(label, !r.ok && r.reason === reason && r.message.length > 0)
}
refused('status 0 is "not found"', { code: '3017624010701', status: 0, status_verbose: 'product not found' }, 'not_found')
refused('no body at all is "not found"', null, 'not_found')
refused('a product with no name is refused', withBrand({ product_name: '  ', nutriments: { 'energy-kcal_100g': 100 } }), 'no_name')
refused('a product with no energy figure is "no nutrition info"', withBrand({ product_name: 'Mystery bar', nutriments: { proteins_100g: 10 } }), 'no_nutrition')
refused('a product with no nutriments at all is "no nutrition info"', withBrand({ product_name: 'Mystery bar' }), 'no_nutrition')
refused('more than 1,000 kcal in 100 g (and no kJ to fall back on) is refused', withBrand({ product_name: 'Oil', nutriments: { 'energy-kcal_100g': 3700 } }), 'implausible')
refused('negative calories are refused', withBrand({ product_name: 'Water', nutriments: { 'energy-kcal_100g': -5 } }), 'implausible')
refused('a macro over 100 g in 100 g is refused', withBrand({ product_name: 'Whey', nutriments: { 'energy-kcal_100g': 380, proteins_100g: 800 } }), 'implausible')
refused('a negative macro is refused', withBrand({ product_name: 'Whey', nutriments: { 'energy-kcal_100g': 380, fat_100g: -1 } }), 'implausible')
refused('macros adding up to more than the food are refused', withBrand({ product_name: 'Bar', nutriments: { 'energy-kcal_100g': 400, proteins_100g: 60, carbohydrates_100g: 60, fat_100g: 10 } }), 'implausible')

const hair = mapOffProduct('3017624010701', withBrand({ product_name: 'Sugar', nutriments: { 'energy-kcal_100g': 400, carbohydrates_100g: 100.4 } }))
ok('a label rounding a hair over 100 g is read as 100, and noted', hair.ok && hair.row.carbs_g === 100 && hair.notes.some((n) => /100\.4/.test(n)))
const noMacros = mapOffProduct('3017624010701', withBrand({ product_name: 'Diet cola', nutriments: { 'energy-kcal_100g': 0.4 } }))
ok('missing macros are logged as 0 and noted', noMacros.ok && noMacros.row.protein_g === 0 && noMacros.notes.length === 3)

// --- The serving --------------------------------------------------------------------------------
ok('"1 bar (40 g)" is 1 bar, 40 g', same(offServing({ serving_size: '1 bar (40 g)', serving_quantity: 40, serving_quantity_unit: 'g' }), { label: '1 bar', grams: 40 }))
ok('an older product with only the printed text is read off it', same(offServing({ serving_size: '2 biscuits (25g)' }), { label: '2 biscuits', grams: 25 }))
ok('"1 portion = 30 g" loses its "="', same(offServing({ serving_size: '1 portion = 30 g' }), { label: '1 portion', grams: 30 }))
ok('a drink keeps its serving in ml', same(offServing({ serving_size: '1 can (330 ml)', serving_quantity: 330, serving_quantity_unit: 'ml' }), { label: '1 can', grams: 330, unit: 'ml' }))
ok('a serving with no weight is no portion (grams are always offered)', offServing({ serving_size: '1 slice' }) === null)
ok('an ounce-only serving is no portion rather than a guess', offServing({ serving_size: '1 oz', serving_quantity: 1, serving_quantity_unit: 'oz' }) === null)
ok('an absurd serving is no portion', offServing({ serving_size: '99999 g', serving_quantity: 99999, serving_quantity_unit: 'g' }) === null)
ok('a long serving name is cut to fit the log\'s amount', (offServing({ serving_size: `${'very '.repeat(20)}big bowl (300 g)` })?.label.length ?? 99) <= 40)

// --- And back out, as the chooser reads it -----------------------------------------------------
const cola = mapOffProduct('5449000000996', withBrand({ product_name: 'Coca-Cola', brands: 'Coca-Cola', serving_size: '1 can (330 ml)', serving_quantity: 330, serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 42, carbohydrates_100g: 10.6 } }))
ok('a drink maps', cola.ok)
if (cola.ok) {
  const food = toCatalogFood(cola.row as unknown as Record<string, unknown>)
  ok('the catalogue reads a drink as measured in ml', food.unit === 'ml' && food.portions[0].grams === 330)
  ok('an amount of a drink reads in ml, not grams', amountLabel(1, null, 250, food.unit) === '250 ml')
}
if (m.ok) ok('a food reads in grams', toCatalogFood(m.row as unknown as Record<string, unknown>).unit === 'g')

// A drink whose label gives no serving is still a drink: the packet says so ("0,5 l").
ok('a packet in ml holds a drink', offIsDrink({ product_quantity_unit: 'ml' }) && !offIsDrink({ product_quantity_unit: 'g' }))
ok(
  'and without that field, its printed quantity says it ("0,5 l", "33 cl" but not "400 g")',
  offIsDrink({ quantity: '0,5 l' }) && offIsDrink({ quantity: '33 cl' }) && !offIsDrink({ quantity: '400 g e' }) && !offIsDrink({}),
)
const bottle = mapOffProduct('5000112548167', withBrand({ product_name: 'Coca-Cola Light', brands: 'Coca-Cola', product_quantity_unit: 'ml', quantity: '0,5 l', nutriments: { 'energy-kcal_100g': 0.2 } }))
ok('a drink with no serving maps', bottle.ok && bottle.row.portions.length === 0 && bottle.row.unit === 'ml')
if (bottle.ok) {
  const food = toCatalogFood(bottle.row as unknown as Record<string, unknown>)
  ok('and reads in ml with no serving to say so — 250 ml, not 250 g', food.unit === 'ml' && amountLabel(1, null, 250, food.unit) === '250 ml')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail === 0 ? 0 : 1)
