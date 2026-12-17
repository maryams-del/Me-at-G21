/**
 * bake^m costing: ingredients (noon pack prices), the three recipes, packaging, and the price list.
 * From the owner's "Cost per batch" sheet (prices checked on noon, 22 Nov 2026). Pack prices and packaging
 * can be changed in the app (stored per owner); everything else is derived. Amounts are in major units (e.g. SAR).
 */

export type Ingredient = { name: string; pack: string; price: number; size: number; unit: "g" | "ml" | "pcs" | "portions" | "bundle" };

export const INGREDIENTS = {
  flour: { name: "All-purpose flour", pack: "Aloula All Purpose Patent Flour, 1 kg", price: 3.95, size: 1000, unit: "g" },
  milk: { name: "Fresh milk", pack: "Almarai Fresh Full Fat Milk, 2.85 L", price: 16.5, size: 2850, unit: "ml" },
  milkPowder: { name: "Milk powder", pack: "Almarai Full Cream Powder Milk, 400 g", price: 25.75, size: 400, unit: "g" },
  eggs: { name: "Eggs", pack: "Rahima Premium White Eggs, 30", price: 23.5, size: 30, unit: "pcs" },
  sugar: { name: "Sugar", pack: "SIS Fine Sugar, 5 kg", price: 42.25, size: 5000, unit: "g" },
  oil: { name: "Sunflower oil", pack: "Halah Pure Sunflower Oil, 1.5 L", price: 15.95, size: 1500, unit: "ml" },
  butter: { name: "Unsalted butter", pack: "Almarai Unsalted Butter, 200 g", price: 16.1, size: 200, unit: "g" },
  yeast: { name: "Instant yeast", pack: "SAF Instant Yeast, 500 g", price: 19, size: 500, unit: "g" },
  salt: { name: "Salt", pack: "remas Iodized Table Salt, 700 g", price: 2.25, size: 700, unit: "g" },
  cheeseTriangles: { name: "Cheese triangles", pack: "La Vache Qui Rit, 32 portions", price: 20.95, size: 32, unit: "portions" },
  honey: { name: "Honey", pack: "SARY Natural Honey, 1 kg", price: 36.85, size: 1000, unit: "g" },
  nutella: { name: "Nutella", pack: "Nutella jar, 1 kg", price: 49.95, size: 1000, unit: "g" },
  nido: { name: "Nido milk powder", pack: "Nido pouch, 2.25 kg", price: 106.95, size: 2250, unit: "g" },
  bakingPowder: { name: "Baking powder", pack: "Al Alali Baking Powder, 100 g", price: 3.9, size: 100, unit: "g" },
  cream: { name: "Cooking cream", pack: "Puck Cooking Cream, 200 ml", price: 7.9, size: 200, unit: "ml" },
  cardamom: { name: "Cardamom (elaichi)", pack: "Zain Premium Cardamom, 100 g", price: 31.95, size: 100, unit: "g" },
  garlicPowder: { name: "Garlic powder", pack: "Zeina Garlic Powder, 120 g", price: 6.75, size: 120, unit: "g" },
  garlic: { name: "Fresh garlic", pack: "Garlic, 1 bundle (about 4 bulbs)", price: 2.95, size: 1, unit: "bundle" },
  rosemary: { name: "Dried rosemary", pack: "Esnad Rosemary, 35 g", price: 9.75, size: 35, unit: "g" },
  parsley: { name: "Dried parsley", pack: "Esnad Parsley, 22 g", price: 12.95, size: 22, unit: "g" },
  mozzarella: { name: "Mozzarella", pack: "The Three Cows Mozzarella, 400 g", price: 25.05, size: 400, unit: "g" },
  parmesan: { name: "Parmesan", pack: "Ladnah Parmesan Wedge, 150 g", price: 17.5, size: 150, unit: "g" },
  chicken: { name: "Chicken mince", pack: "Chicken (breast / mince), 1 kg (Carrefour)", price: 28.95, size: 1000, unit: "g" },
  greenPepper: { name: "Green pepper (capsicum)", pack: "Green pepper, 1 kg (estimate)", price: 8, size: 1000, unit: "g" },
  olives: { name: "Green olives", pack: "Sliced green olives, 450 g jar (estimate)", price: 8, size: 450, unit: "g" },
  onion: { name: "Onion", pack: "Onions, 1 kg (estimate)", price: 4, size: 1000, unit: "g" },
  coriander: { name: "Fresh coriander", pack: "Coriander bunch, about 50 g (estimate)", price: 1, size: 50, unit: "g" },
  blackPepper: { name: "Black pepper", pack: "Ground black pepper, 100 g (Carrefour)", price: 9.95, size: 100, unit: "g" },
  sesame: { name: "Sesame seeds", pack: "Sesame seeds, 250 g (LuLu)", price: 7.5, size: 250, unit: "g" },
  cumin: { name: "Cumin seeds", pack: "Cumin seeds, 100 g (estimate)", price: 6, size: 100, unit: "g" },
  redChilli: { name: "Crushed red chilli", pack: "Crushed red chilli, 100 g (estimate)", price: 7, size: 100, unit: "g" },
  mixedHerbs: { name: "Mixed herbs", pack: "Mixed herbs, 30 g (estimate)", price: 9, size: 30, unit: "g" },
  chickenPowder: { name: "Chicken powder", pack: "Chicken powder (stock), 250 g (estimate)", price: 14, size: 250, unit: "g" },
  soySauce: { name: "Soy sauce", pack: "Soy sauce, 250 ml (estimate)", price: 7, size: 250, unit: "ml" },
  ketchup: { name: "Tomato ketchup", pack: "Ketchup, 500 g (estimate)", price: 8, size: 500, unit: "g" },
  cheddar: { name: "Cheddar", pack: "Grated cheddar, 200 g (estimate)", price: 15, size: 200, unit: "g" },
  selfRaising: { name: "Self-raising flour", pack: "Riyadh Food Self Raising Flour, 1 kg (Carrefour)", price: 6, size: 1000, unit: "g" },
  walnuts: { name: "Walnuts", pack: "Walnuts, 500 g (Carrefour)", price: 25.95, size: 500, unit: "g" },
  vanilla: { name: "Vanilla", pack: "Foster Clark's vanilla essence, 28 ml", price: 5.5, size: 28, unit: "ml" },
  brownSugar: { name: "Dark brown sugar", pack: "Dark brown sugar, 1 kg (estimate)", price: 9, size: 1000, unit: "g" },
  cinnamon: { name: "Cinnamon powder", pack: "Ground cinnamon, 100 g (estimate)", price: 7, size: 100, unit: "g" },
  creamCheese: { name: "Cream cheese", pack: "Cream cheese block, 200 g (estimate)", price: 11, size: 200, unit: "g" },
  icingSugar: { name: "Powdered sugar", pack: "Icing sugar, 500 g (estimate)", price: 6, size: 500, unit: "g" },
} satisfies Record<string, Ingredient>;
export type IngredientKey = keyof typeof INGREDIENTS;

export const PACKAGING = {
  pkg_honey_small: { name: "Honeycomb · small round tray", price: 1.5 },
  pkg_honey_mini: { name: "Honeycomb · mini loaf box", price: 1.5 },
  pkg_honey_round: { name: "Honeycomb · round tray", price: 2 },
  pkg_honey_feast: { name: "Honeycomb · feast deal (2 trays)", price: 4 },
  pkg_jamun_10: { name: "Gulab jamun · 10", price: 1.5 },
  pkg_jamun_20: { name: "Gulab jamun · 20", price: 2 },
  pkg_jamun_40: { name: "Gulab jamun · 40", price: 3 },
  pkg_garlic: { name: "Garlic bread", price: 2 },
  pkg_chicken: { name: "Chicken bread (loaf box)", price: 2 },
  pkg_cake_loaf: { name: "Walnut cake · loaf box", price: 2 },
  pkg_cake_bundt: { name: "Walnut cake · bundt box", price: 4 },
} as const;
export type PackagingKey = keyof typeof PACKAGING;
export const COST_KEYS = [...Object.keys(INGREDIENTS), ...Object.keys(PACKAGING)] as string[];

/** Owner's own prices (from settings) over the defaults. */
export type CostPrices = Record<string, number>;
export function resolvePrices(overrides: unknown): CostPrices {
  const out: CostPrices = {};
  for (const [k, v] of Object.entries(INGREDIENTS)) out[k] = v.price;
  for (const [k, v] of Object.entries(PACKAGING)) out[k] = v.price;
  if (overrides && typeof overrides === "object") {
    for (const [k, v] of Object.entries(overrides as Record<string, unknown>)) if (k in out && typeof v === "number" && v >= 0) out[k] = v;
  }
  return out;
}

export type RecipeLine = {
  ing?: IngredientKey;
  label?: string; // when it isn't a bought ingredient (e.g. water)
  original: string;
  used: number; // in the ingredient's pack unit
  grams: string; // shown in the grams column
  gramsN?: number; // for scaling
  part?: "filling-cc" | "filling-nutella" | "cheesy";
  note?: string;
};
export type Tangzhong = { flourG: number; milkMl: number; restFlourG: number; restMilkMl: number };
export type Recipe = { /** Show a one-loaf table: every amount divided by this. */ oneLoaf?: number; /** Off the menu: kept for past orders, hidden from Costs and Recipes. */ retired?: boolean; tangzhong?: Tangzhong; key: "honeycomb" | "jamun" | "garlic" | "chicken" | "walnut" | "focaccia" | "cinnamon"; name: string; makes: string; pieces: number; utilities: number; sections: { title?: string; lines: RecipeLine[] }[]; notes?: string[]; /** Optional dropdowns under the recipe (toppings, storing). Not part of the recipe's cost. */ extras?: RecipeExtra[] };
export type RecipeExtra = { title: string; intro?: string; lines?: RecipeLine[]; steps?: string[] };

export const NUTELLA_PER_PIECE_G = 15;
/** Extra chicken option: about 80 g more mince per loaf (half as much again), plus a little more sauce and spice. */
export const EXTRA_CHICKEN_G = 80;
export const EXTRA_SAUCE = 0.6;
/** A walnut cake loaf takes 500 g of the ~925 g batch. */
export const WALNUT_LOAF_SHARE = 500 / 925;

export const RECIPES: Recipe[] = [
  {
    key: "honeycomb", name: "Honeycomb bread (khaliat nahal)", makes: "20 big balls", pieces: 20, utilities: 0.5546,
    sections: [
      { lines: [
        { ing: "flour", original: "3½ cups", used: 440, grams: "440 g", gramsN: 440 },
        { ing: "milk", original: "1 cup", used: 240, grams: "≈ 247 g (240 ml)", gramsN: 247 },
        { ing: "milkPowder", original: "2 tbsp", used: 14, grams: "14 g", gramsN: 14 },
        { ing: "eggs", original: "2 (1 dough + 1 egg wash)", used: 2, grams: "≈ 100 g (2 eggs)", gramsN: 100 },
        { ing: "sugar", original: "3 tbsp dough + 1 cup syrup", used: 238, grams: "238 g (38 + 200)", gramsN: 238 },
        { ing: "oil", original: "4 tbsp", used: 60, grams: "≈ 55 g (60 ml)", gramsN: 55 },
        { ing: "butter", original: "4 tbsp, melted", used: 57, grams: "57 g", gramsN: 57 },
        { ing: "yeast", original: "1½ tsp", used: 5, grams: "5 g", gramsN: 5 },
        { ing: "salt", original: "½ tsp", used: 3, grams: "3 g", gramsN: 3 },
        { ing: "honey", original: "1 tbsp", used: 21, grams: "21 g", gramsN: 21 },
      ] },
      { title: "Fillings", lines: [
        { ing: "cheeseTriangles", original: "6–8 triangles", used: 8, grams: "≈ 120 g (8 × 15 g)", gramsN: 120, part: "filling-cc", note: "Cream cheese versions" },
        { ing: "nutella", original: "about 1 tbsp per ball", used: NUTELLA_PER_PIECE_G * 20, grams: `≈ ${NUTELLA_PER_PIECE_G} g a ball, 300 g for 20`, gramsN: 300, part: "filling-nutella", note: "Nutella versions" },
      ] },
    ],
    notes: ["No saffron in the syrup."],
    // 5% of the flour cooked with 5× its weight in milk (1 : 5); totals stay the same.
    tangzhong: { flourG: 22, milkMl: 110, restFlourG: 418, restMilkMl: 130 },
  },
  {
    key: "jamun", name: "Gulab jamun", makes: "40 pieces (or 30 big)", pieces: 40, utilities: 0.36, retired: true,
    sections: [
      { lines: [
        { ing: "nido", original: "2 cups", used: 240, grams: "240 g", gramsN: 240 },
        { ing: "flour", original: "½ cup", used: 62, grams: "62 g", gramsN: 62 },
        { ing: "salt", original: "a pinch", used: 1, grams: "≈ 1 g", gramsN: 1 },
        { ing: "bakingPowder", original: "1 tsp", used: 4, grams: "4 g", gramsN: 4 },
        { ing: "cream", original: "1½ boxes (200 ml each)", used: 300, grams: "≈ 300 g (300 ml)", gramsN: 300 },
      ] },
      { title: "Syrup", lines: [
        { label: "Water", original: "3½ cups", used: 0, grams: "≈ 830 g (830 ml)", gramsN: 830 },
        { ing: "sugar", original: "2½ cups", used: 500, grams: "≈ 500 g", gramsN: 500 },
        { ing: "cardamom", original: "2–3 elaichi", used: 0.75, grams: "≈ 0.5–0.75 g", gramsN: 0.75 },
      ] },
      { title: "Frying", lines: [
        { ing: "oil", original: "for deep frying", used: 250, grams: "≈ 230 g used up (250 ml)", gramsN: 230, note: "Oil soaked up or thrown away" },
      ] },
    ],
  },
  {
    key: "garlic", name: "Pull-apart garlic bread", makes: "1 loaf (9×5-inch pan, about 12 pieces)", pieces: 1, utilities: 0.7,
    sections: [
      { lines: [
        { ing: "yeast", original: "2 tsp", used: 6, grams: "6 g", gramsN: 6 },
        { ing: "sugar", original: "1 tbsp", used: 12, grams: "12 g", gramsN: 12 },
        { ing: "milk", original: "180 ml", used: 180, grams: "≈ 185 g (180 ml)", gramsN: 185 },
        { ing: "butter", original: "43 g + 71 g + 14 g", used: 128, grams: "128 g (dough + garlic butter + brushing)", gramsN: 128 },
        { ing: "eggs", original: "1", used: 1, grams: "≈ 50 g", gramsN: 50 },
        { ing: "flour", original: "291 g", used: 291, grams: "291 g", gramsN: 291 },
        { ing: "salt", original: "1¼ tsp", used: 7, grams: "7 g", gramsN: 7 },
        { ing: "garlicPowder", original: "1 tsp", used: 3, grams: "3 g", gramsN: 3 },
        { ing: "garlic", original: "4–5 cloves", used: 0.25, grams: "≈ 20–25 g", gramsN: 22 },
        { ing: "rosemary", original: "2 tsp + 2 tsp", used: 2, grams: "≈ 2 g", gramsN: 2 },
        { ing: "parsley", original: "2 tsp", used: 1, grams: "≈ 1 g", gramsN: 1 },
      ] },
      { title: "Cheesy version", lines: [
        { ing: "mozzarella", original: "47.5 g", used: 47.5, grams: "47.5 g", gramsN: 47.5, part: "cheesy" },
        { ing: "parmesan", original: "47.5 g", used: 47.5, grams: "47.5 g", gramsN: 47.5, part: "cheesy" },
      ] },
    ],
  },
  {
    key: "chicken", name: "Chicken bread", makes: "3 standard loaves (divide the dough by weight, about 270–280 g each)", pieces: 3, utilities: 0.45,
    // Shows a "One loaf" table: every amount ÷ 3.
    oneLoaf: 3,
    sections: [
      { title: "Dough (Fauzia's Kitchen)", lines: [
        { ing: "flour", original: "4 cups (all-purpose / patent)", used: 500, grams: "500 g", gramsN: 500 },
        { ing: "yeast", original: "1 tbsp", used: 9, grams: "9 g", gramsN: 9 },
        { ing: "milkPowder", original: "2 tbsp (optional)", used: 14, grams: "14 g", gramsN: 14 },
        { ing: "salt", original: "1 tsp", used: 6, grams: "6 g", gramsN: 6 },
        { ing: "sugar", original: "1 tsp", used: 4, grams: "4 g", gramsN: 4 },
        { ing: "bakingPowder", original: "¼ tsp", used: 1, grams: "1 g", gramsN: 1 },
        { ing: "oil", original: "¼ cup (60 ml)", used: 60, grams: "≈ 55 g (60 ml)", gramsN: 55 },
        { ing: "eggs", original: "1", used: 1, grams: "≈ 50 g", gramsN: 50 },
        { label: "Slightly warm water", original: "as needed", used: 0, grams: "≈ 250 g, added slowly until medium-soft", gramsN: 250 },
      ] },
      { title: "Chicken filling (FoodFusion braided bread + capsicum)", lines: [
        { ing: "oil", original: "3–4 tbsp", used: 52, grams: "≈ 48 g (3½ tbsp)", gramsN: 48 },
        { ing: "garlic", original: "1 tbsp, chopped", used: 0.075, grams: "≈ 9 g (about 3 cloves)", gramsN: 9 },
        { ing: "onion", original: "1 cup, chopped", used: 150, grams: "≈ 150 g (1 medium)", gramsN: 150 },
        { ing: "greenPepper", original: "your addition, chopped", used: 120, grams: "≈ 120 g (1 medium)", gramsN: 120, note: "Not in FoodFusion's recipe" },
        { ing: "chicken", original: "500 g mince", used: 500, grams: "500 g", gramsN: 500 },
        { ing: "cumin", original: "1 tsp, roasted & crushed", used: 2, grams: "≈ 2 g", gramsN: 2 },
        { ing: "blackPepper", original: "1 tsp", used: 2.5, grams: "≈ 2.5 g", gramsN: 2.5 },
        { ing: "salt", original: "1 tsp (to taste)", used: 6, grams: "≈ 6 g", gramsN: 6 },
        { ing: "redChilli", original: "2 tsp, crushed", used: 3, grams: "≈ 3 g", gramsN: 3 },
        { ing: "mixedHerbs", original: "1 tsp", used: 1, grams: "≈ 1 g", gramsN: 1 },
        { ing: "chickenPowder", original: "½ tbsp", used: 5, grams: "≈ 5 g", gramsN: 5 },
        { ing: "flour", original: "2 tbsp", used: 16, grams: "≈ 16 g", gramsN: 16 },
        { ing: "soySauce", original: "1 tbsp", used: 15, grams: "≈ 16 g (15 ml)", gramsN: 16 },
        { ing: "ketchup", original: "2 tbsp", used: 34, grams: "≈ 34 g", gramsN: 34 },
        { ing: "milk", original: "½ cup", used: 120, grams: "≈ 124 g (120 ml)", gramsN: 124 },
        { ing: "cheddar", original: "½ cup, grated", used: 50, grams: "≈ 50 g", gramsN: 50 },
        { ing: "coriander", original: "a handful, chopped", used: 10, grams: "≈ 10 g", gramsN: 10 },
      ] },
      { title: "Topping", lines: [
        { ing: "mozzarella", original: "grated, over the filling", used: 90, grams: "≈ 90 g (about 30 g a loaf)", gramsN: 90, note: "No amount in the recipe — my estimate" },
        { ing: "eggs", original: "1, beaten, for brushing", used: 1, grams: "≈ 50 g", gramsN: 50 },
        { ing: "redChilli", original: "a pinch, crushed", used: 0.5, grams: "≈ 0.5 g", gramsN: 0.5 },
        { ing: "sesame", original: "a sprinkle", used: 5, grams: "≈ 5 g", gramsN: 5 },
        { ing: "butter", original: "melted, brushed after baking", used: 14, grams: "≈ 14 g", gramsN: 14 },
      ] },
    ],
    notes: [
      "Filling: sauté garlic and onion in the oil until soft, add the mince and brown it, then the capsicum, spices, herbs and chicken powder. Stir in the flour, soy sauce, ketchup and milk and cook until dry. Mix in the cheddar and coriander and let it cool completely.",
      "Extra chicken loaf: cook about 80 g more mince with that loaf's filling (half as much again).",
      "Bake at 200 °C for about 25 minutes (FoodFusion bakes at 180 °C for 20), then brush with melted butter.",
      "Keep refrigerated (no more than 2 hours out, 1 hour if hot). Best within 2 days.",
    ],
  },
  {
    key: "walnut", name: "Walnut cake", makes: "1 bundt cake, or 1 loaf (500 g of batter) + about 8 cupcakes", pieces: 1, utilities: 0.6,
    sections: [
      { lines: [
        { ing: "butter", original: "200 g", used: 200, grams: "200 g", gramsN: 200 },
        { ing: "selfRaising", original: "200 g", used: 200, grams: "200 g", gramsN: 200 },
        { ing: "sugar", original: "200 g", used: 200, grams: "200 g", gramsN: 200 },
        { ing: "eggs", original: "4", used: 4, grams: "≈ 200 g (4 eggs)", gramsN: 200 },
        { ing: "vanilla", original: "vanilla extract (about 1 tsp)", used: 5, grams: "≈ 5 g (1 tsp)", gramsN: 5 },
        { ing: "walnuts", original: "100 g", used: 100, grams: "100 g", gramsN: 100 },
      ] },
    ],
    notes: [
      "The whole batch is about 925 g of batter. A loaf takes 500 g (about 54%) and bakes to about 490 g; the rest makes about 8 cupcakes.",
      "Bake at 170–175 °C (about 160 °C with a fan): loaf 40–50 minutes, bundt 45–55 minutes. Check with a skewer from 40 minutes; cover loosely with foil if the top browns too fast.",
      "Cool 10 minutes in the tin, then on a rack before boxing. Keeps 3–4 days airtight at room temperature, or a week in the fridge.",
      "Real butter tastes best here. Baker's Choice blended fat works but the cake tastes flatter.",
    ],
  },
  {
    // Not on the menu or price list yet, so it isn't costed (olive oil has no pack price here).
    key: "focaccia", name: "Focaccia", makes: "1 slab (9×13-inch / 23×33 cm pan)", pieces: 1, utilities: 0.6,
    sections: [
      { title: "Dough", lines: [
        { label: "Warm water", original: "1¾ cups", used: 0, grams: "≈ 415 g (415 ml)", gramsN: 415 },
        { ing: "sugar", original: "2 tsp", used: 8, grams: "8 g", gramsN: 8 },
        { ing: "yeast", original: "2¼ tsp (1½ tsp)", used: 7, grams: "7 g (5 g)", gramsN: 7, note: "Brackets: if keeping some dough for 2 days" },
        { ing: "flour", original: "4 cups", used: 500, grams: "500 g", gramsN: 500 },
        { ing: "salt", original: "2 tsp", used: 12, grams: "≈ 12 g", gramsN: 12 },
      ] },
      { title: "Olive oil and topping", lines: [
        { label: "Extra-virgin olive oil, rising bowl", original: "2 tbsp", used: 0, grams: "≈ 27 g (30 ml)", gramsN: 27 },
        { label: "Extra-virgin olive oil, pan", original: "2 tbsp", used: 0, grams: "≈ 27 g (30 ml)", gramsN: 27 },
        { label: "Extra-virgin olive oil, over the dough", original: "2 tbsp", used: 0, grams: "≈ 27 g (30 ml)", gramsN: 27 },
        { label: "Flaky salt and chopped fresh rosemary", original: "optional, to taste", used: 0, grams: "to taste" },
      ] },
    ],
    notes: [
      "Adapted from Love and Lemons (loveandlemons.com/focaccia), with normal sugar and instant yeast in the recipe's own amounts.",
      "Mix: stir the yeast and sugar into the flour, add the lukewarm water (35–40 °C) and then the salt. Once it comes together, knead on medium for 5 minutes. The dough should be very sticky, so don't add flour; oil your hands.",
      "First rise: oiled bowl, covered, until doubled. The recipe says 1–1½ hours; with instant yeast, check from 45 minutes.",
      "Shape: oil the pan, turn the dough in the oil and press it to the edges. If it springs back, rest it a few minutes and press again.",
      "Second rise: covered, until doubled. The recipe says about 45 minutes; check from 30. Heat the oven to 220 °C (425 °F) in the meantime.",
      "Drizzle with the last of the oil, press oiled fingers right down to the pan to dimple it, and add the toppings.",
      "Bake 20–30 minutes until golden brown. Cool a little before slicing.",
    ],
    extras: [
      {
        title: "Make it pizza",
        intro: "For the whole 9×13-inch pan. Dimple the dough, add these, then one of the fillings below, and bake straight away.",
        lines: [
          { label: "Olive oil, over the dough", original: "1 tbsp (instead of 2)", used: 0, grams: "≈ 14 g (15 ml)", gramsN: 14 },
          { label: "Thick pizza sauce", original: "about ½ cup", used: 0, grams: "120–150 g", gramsN: 135 },
          { ing: "mozzarella", original: "2–2½ cups, grated", used: 225, grams: "200–250 g", gramsN: 225, note: "Low-moisture, not the fresh kind in water" },
          { ing: "parmesan", original: "2 tbsp, grated", used: 10, grams: "≈ 10 g", gramsN: 10 },
          { label: "Dried oregano", original: "1 tsp", used: 0, grams: "≈ 1 g", gramsN: 1 },
        ],
        steps: [
          "Spoon the sauce into the dimples instead of covering everything; too much makes the middle soggy.",
          "Add the mozzarella, then the filling in a light layer. Finish with the Parmesan and oregano, and go easy on flaky salt.",
          "Bake at 220 °C on a lower rack for 22–30 minutes, until the bottom is golden.",
          "Crisper base: bake with only the sauce for 12–15 minutes, then add the cheese and filling for another 10–15.",
        ],
      },
      {
        title: "Cherry tomato filling",
        intro: "For the whole pan.",
        lines: [
          { label: "Cherry tomatoes, halved", original: "about 1½ cups", used: 0, grams: "≈ 250 g", gramsN: 250 },
          { ing: "garlic", original: "2 cloves, finely chopped", used: 0.05, grams: "≈ 6 g", gramsN: 6 },
          { label: "Olive oil", original: "1 tbsp", used: 0, grams: "≈ 14 g (15 ml)", gramsN: 14 },
          { ing: "salt", original: "¼ tsp", used: 1.5, grams: "≈ 1.5 g", gramsN: 1.5 },
          { label: "Fresh basil", original: "a small handful", used: 0, grams: "≈ 10 g", gramsN: 10 },
        ],
        steps: [
          "Salt the halved tomatoes, leave them cut side down on kitchen paper for 10 minutes, then pat dry so the bread doesn't get soggy.",
          "Toss with the garlic and oil and press them into the dimples, cut side up.",
          "Add the basil after baking, so it doesn't burn.",
        ],
      },
      {
        title: "Veggie filling",
        intro: "For the whole pan.",
        lines: [
          { ing: "greenPepper", original: "½ cup, thinly sliced", used: 60, grams: "≈ 60 g (½ medium)", gramsN: 60 },
          { ing: "onion", original: "½ cup, thinly sliced", used: 55, grams: "≈ 55 g (½ small)", gramsN: 55 },
          { label: "Mushrooms, sliced", original: "1 cup", used: 0, grams: "≈ 70 g", gramsN: 70 },
          { ing: "olives", original: "¼ cup, sliced", used: 35, grams: "≈ 35 g", gramsN: 35 },
        ],
        steps: [
          "Fry the mushrooms in a dry pan until their water has gone, then let them cool.",
          "Slice the pepper and onion thinly so they cook through, and drain the olives well.",
          "Scatter everything over the cheese in a light layer.",
        ],
      },
      {
        title: "Storing dough overnight",
        intro: "Bake some today and the rest tomorrow. Let all the dough do its first rise together, then divide it.",
        lines: [
          { label: "Half the dough", original: "8-inch (20 cm) square pan", used: 0, grams: "≈ 470 g each" },
          { label: "A third of the dough", original: "9×5-inch loaf tin (thick) or 7–8 inch round (thinner)", used: 0, grams: "≈ 315 g each" },
        ],
        steps: [
          "Today's piece: press it into its oiled pan, let it do the second rise (30–45 minutes), then dimple, top and bake.",
          "Tomorrow's pieces: no second rise yet. Put each in its own oiled container with room to double, oil the top, cover tightly and refrigerate straight away.",
          "Tomorrow: spread 1–2 tbsp of olive oil in the baking pan, tip in the cold dough and push it out with oiled fingers. If it springs back, rest it 15–20 minutes and push again.",
          "Cover and leave somewhere warm for 1½–2 hours, until puffy. Then dimple, top and bake.",
          "Or chill the dough already in its oiled baking pan, covered tightly. Let a glass or ceramic pan come to room temperature before it goes in the hot oven, as it can crack.",
          "Baking smaller pieces at 220 °C: check a half from 18 minutes, a thin round from 15 and a loaf tin from 20. For a third as pizza, use about 3 tbsp of sauce and 70–80 g of mozzarella.",
          "Chilled dough is best within 24 hours, 48 at most. If it puffs up a lot in the fridge, press it down.",
          "Keeping some for the day after tomorrow: use 1½ tsp (5 g) of yeast for the whole batch instead of 2¼ tsp (7 g). The first rise then takes about 1½–2 hours.",
          "To keep it longer, freeze the oiled dough in a sealed bag for up to a month. Thaw overnight in the fridge, then follow the steps for tomorrow.",
        ],
      },
    ],
  },
  {
    key: "cinnamon", name: "Cinnamon rolls (with cream cheese frosting)", makes: "6 croissant-shaped + 3 classic rolls (about 1.2 kg of dough), or about 40 minis of 30 g dough", pieces: 9, utilities: 0.6,
    sections: [
      { title: "Dough", lines: [
        { ing: "flour", original: "600 g all-purpose flour", used: 600, grams: "600 g", gramsN: 600 },
        { ing: "yeast", original: "12 g instant dry yeast", used: 12, grams: "12 g", gramsN: 12 },
        { ing: "sugar", original: "65 g white sugar", used: 65, grams: "65 g", gramsN: 65 },
        { ing: "salt", original: "1 tsp", used: 6, grams: "≈ 6 g", gramsN: 6 },
        { ing: "butter", original: "85 g softened butter (not melted)", used: 85, grams: "85 g", gramsN: 85 },
        { ing: "eggs", original: "1 large egg", used: 1, grams: "≈ 50 g (1 egg)", gramsN: 50 },
        { ing: "milk", original: "1½ cups", used: 360, grams: "≈ 370 g (360 ml)", gramsN: 370 },
        { ing: "vanilla", original: "2 tsp vanilla extract", used: 10, grams: "≈ 10 g (2 tsp)", gramsN: 10 },
      ] },
      { title: "Filling", lines: [
        { ing: "butter", original: "100 g softened butter", used: 100, grams: "100 g", gramsN: 100 },
        { ing: "brownSugar", original: "150 g dark brown sugar", used: 150, grams: "150 g", gramsN: 150 },
        { ing: "cinnamon", original: "30 g cinnamon powder", used: 30, grams: "30 g", gramsN: 30 },
      ] },
      { title: "Before baking", lines: [
        { ing: "cream", original: "¾ cup heavy cream", used: 180, grams: "≈ 180 g (180 ml)", gramsN: 180 },
      ] },
      { title: "Cream cheese frosting", lines: [
        { ing: "creamCheese", original: "110 g cream cheese", used: 110, grams: "110 g", gramsN: 110 },
        { ing: "butter", original: "70 g butter", used: 70, grams: "70 g", gramsN: 70 },
        { ing: "icingSugar", original: "180 g powdered sugar", used: 180, grams: "180 g", gramsN: 180 },
        { ing: "vanilla", original: "1 tsp vanilla extract", used: 5, grams: "≈ 5 g (1 tsp)", gramsN: 5 },
        { ing: "milk", original: "Milk, as needed", used: 15, grams: "≈ 15 g (1 tbsp)", gramsN: 15 },
      ] },
    ],
    notes: [
      "Filling too stiff and sticky to spread? It has a lot of sugar and cinnamon for the butter. For a spreadable filling use 130 g very soft butter, 130 g brown sugar (light, or half light and half dark), 15 g cinnamon and a pinch of salt: beat the butter alone until creamy, then beat in the rest until fluffy. Loosen with 1–2 tbsp of the heavy cream if needed, and spread on dough at room temperature.",
      "Minis: about 30 g of dough each (about 40 from the batch). They bake in roughly 12–15 minutes instead of the full-size time.",
    ],
  },
];

export const lineCost = (l: RecipeLine, p: CostPrices) => (l.ing ? (p[l.ing] / INGREDIENTS[l.ing].size) * l.used : 0);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const linesOf = (r: Recipe) => r.sections.flatMap((s) => s.lines);

/** What one full recipe costs: the base (no fillings/cheese), each optional part, and utilities. */
export function recipeCost(r: Recipe, p: CostPrices) {
  const lines = linesOf(r).map((l) => ({ ...l, cost: lineCost(l, p) }));
  const base = sum(lines.filter((l) => !l.part).map((l) => l.cost)) + r.utilities;
  const part = (k: RecipeLine["part"]) => sum(lines.filter((l) => l.part === k).map((l) => l.cost));
  return { lines, base, utilities: r.utilities, creamCheese: part("filling-cc"), nutella: part("filling-nutella"), cheesy: part("cheesy") };
}

/* ───── Price list (selling prices from the sheet) and how each menu item is costed ───── */

export const HONEY_SIZES = [
  { name: "Small round (8 pcs)", pieces: 8, pkg: "pkg_honey_small", words: "small/small round/8 piece/8pc/8 pc" },
  { name: "Mini loaf (10 pcs)", pieces: 10, pkg: "pkg_honey_mini", words: "mini/loaf/10 piece/10pc/10 pc" },
  { name: "Round (20 pcs)", pieces: 20, pkg: "pkg_honey_round", words: "round/20 piece/20pc/20 pc" },
  { name: "Feast deal (2 rounds)", pieces: 40, pkg: "pkg_honey_feast", words: "feast/deal/2 rounds/two rounds" },
] as const;
type Flavour = "classic" | "cc" | "nutella" | "hh" | "hpcc" | "hpnut";
export const HONEY_FLAVOURS: { key: Flavour; name: string; words: string; prices: [number, number, number, number] }[] = [
  { key: "classic", name: "Classic", words: "classic/plain/original/no filling/without filling", prices: [14, 16, 30, 60] },
  { key: "cc", name: "Cream cheese", words: "cream cheese/creamcheese/cheese filling", prices: [17, 21, 40, 79] },
  { key: "nutella", name: "Nutella", words: "nutella/chocolate", prices: [25, 30, 58, 115] },
  { key: "hh", name: "Half & half", words: "half and half/half half/half n half/mix/mixed/both/cream cheese and nutella/nutella and cream cheese", prices: [21, 26, 49, 97] },
  { key: "hpcc", name: "Half plain & cream cheese", words: "half plain and cream cheese/plain and cream cheese/classic and cream cheese/half plain half cream cheese/half classic half cream cheese", prices: [16, 19, 35, 70] },
  { key: "hpnut", name: "Half plain & Nutella", words: "half plain and nutella/plain and nutella/classic and nutella/half plain half nutella/half classic half nutella", prices: [20, 23, 44, 88] },
];
const HONEY_PRODUCT_WORDS = "honeycomb/honey comb/khaliat/khaliat nahal/nahal/honeycomb bread";

export type PriceListItem = { product: string; variant: string; price: number; matchWords: string; /** Off the menu (e.g. gulab jamun): not added or re-priced. */ retired?: boolean };
export const PRICE_LIST: PriceListItem[] = [
  ...HONEY_FLAVOURS.flatMap((f) => HONEY_SIZES.map((s, k) => ({ product: "Honeycomb bread", variant: `${f.name} · ${s.name}`, price: f.prices[k], matchWords: `${HONEY_PRODUCT_WORDS}, ${f.words}, ${s.words}` }))),
  ...[[10, 18], [20, 32], [40, 62]].map(([n, price]) => ({ product: "Gulab jamun", variant: `${n} pcs`, price, matchWords: `gulab/jamun/gulab jamun, ${n} piece/${n}pc/${n} pc/${n} jamun/${n}`, retired: true })),
  { product: "Garlic bread", variant: "With cheese", price: 49, matchWords: "garlic/garlic bread/pull apart, with cheese/cheesy/cheese" },
  { product: "Garlic bread", variant: "Without cheese", price: 35, matchWords: "garlic/garlic bread/pull apart, without cheese/no cheese/plain/classic" },
  // "chicken bread" only (not bare "chicken"), so "…, Extra chicken" stays on the same line.
  // Plain "walnut cake" reads as the loaf; "bundt" / "ring" picks the bundt.
  { product: "Walnut cake", variant: "Loaf", price: 35, matchWords: "walnut cake/walnut loaf/walnut" },
  { product: "Walnut cake", variant: "Bundt cake", price: 70, matchWords: "walnut cake/walnut loaf/walnut, bundt/ring/whole cake/big cake" },
  { product: "Chicken bread", variant: "Standard loaf", price: 22, matchWords: "chicken bread/chicken loaf" },
  { product: "Chicken bread", variant: "Standard loaf, extra chicken", price: 27, matchWords: "chicken bread/chicken loaf, extra chicken/double chicken/more chicken" },
];

function honeyFlavour(v: string): Flavour {
  const s = v.toLowerCase();
  const half = /\bhalf\b/.test(s), plain = /\b(plain|classic|no filling)\b/.test(s), cc = /cream ?cheese/.test(s), nut = /nutella|chocolate/.test(s);
  if (half && plain && cc) return "hpcc";
  if (half && plain && nut) return "hpnut";
  if ((cc && nut) || /half\s*(&|and|n)?\s*half/.test(s)) return "hh";
  if (cc) return "cc";
  if (nut) return "nutella";
  return "classic";
}
function honeySize(v: string) {
  const s = v.toLowerCase();
  if (/feast/.test(s)) return HONEY_SIZES[3];
  if (/small/.test(s)) return HONEY_SIZES[0];
  if (/mini|loaf/.test(s)) return HONEY_SIZES[1];
  if (/round/.test(s)) return HONEY_SIZES[2];
  const n = Number(s.match(/(\d+)\s*(pcs|pieces|piece|pc)/)?.[1]);
  return HONEY_SIZES.find((x) => x.pieces === n) ?? null;
}

/** Cost of one menu item (ingredients share + utilities + packaging), or null if it isn't one of the costed products. */
export function itemCost(product: string, variant: string | null, p: CostPrices): { cost: number; detail: string } | null {
  const prod = product.toLowerCase(), v = variant ?? "";
  if (/honey|khaliat|nahal/.test(prod)) {
    const size = honeySize(v);
    if (!size) return null;
    const r = recipeCost(RECIPES[0], p);
    const per = r.base / RECIPES[0].pieces, cc = r.creamCheese / 20, nut = (p.nutella / INGREDIENTS.nutella.size) * NUTELLA_PER_PIECE_G;
    const f = honeyFlavour(v);
    const fill = { classic: 0, cc, nutella: nut, hh: (cc + nut) / 2, hpcc: cc / 2, hpnut: nut / 2 }[f];
    const pkg = p[size.pkg];
    return { cost: size.pieces * (per + fill) + pkg, detail: `${size.pieces} × ${(per + fill).toFixed(2)} + ${pkg.toFixed(2)} packaging` };
  }
  if (/jamun/.test(prod)) {
    const n = Number(v.match(/(\d+)/)?.[1]);
    if (!n) return null;
    const r = recipeCost(RECIPES[1], p);
    const per = r.base / RECIPES[1].pieces;
    const pkgKey = n <= 10 ? "pkg_jamun_10" : n <= 20 ? "pkg_jamun_20" : "pkg_jamun_40";
    return { cost: n * per + p[pkgKey], detail: `${n} × ${per.toFixed(2)} + ${p[pkgKey].toFixed(2)} packaging` };
  }
  if (/walnut/.test(prod)) {
    const base = recipeCost(RECIPES.find((x) => x.key === "walnut")!, p).base;
    if (/bundt|ring|whole/i.test(v)) return { cost: base + p.pkg_cake_bundt, detail: `whole batch + ${p.pkg_cake_bundt.toFixed(2)} box` };
    return { cost: base * WALNUT_LOAF_SHARE + p.pkg_cake_loaf, detail: `54% of the batch (500 g batter) + ${p.pkg_cake_loaf.toFixed(2)} box` };
  }
  if (/chicken/.test(prod)) {
    const r = recipeCost(RECIPES.find((x) => x.key === "chicken")!, p);
    const per = r.base / 3;
    const extra = /extra|double|more chicken/i.test(v) ? (p.chicken / INGREDIENTS.chicken.size) * EXTRA_CHICKEN_G + EXTRA_SAUCE : 0;
    return { cost: per + extra + p.pkg_chicken, detail: `⅓ batch${extra ? " + extra chicken" : ""} + ${p.pkg_chicken.toFixed(2)} box` };
  }
  if (/garlic/.test(prod)) {
    const r = recipeCost(RECIPES[2], p);
    const cheesy = /with cheese|cheesy/i.test(v) && !/without|no cheese/i.test(v);
    return { cost: r.base + (cheesy ? r.cheesy : 0) + p.pkg_garlic, detail: `1 loaf${cheesy ? " + cheese" : ""} + ${p.pkg_garlic.toFixed(2)} packaging` };
  }
  return null;
}

/** Recipes on the menu now, and the ingredient / packaging prices they use (for the price form). */
export const ACTIVE_RECIPES = RECIPES.filter((r) => !r.retired);
export const ACTIVE_COST_KEYS = new Set<string>([
  ...ACTIVE_RECIPES.flatMap((r) => r.sections.flatMap((s) => s.lines.map((l) => l.ing).filter((x): x is IngredientKey => !!x))),
  "nutella",
  ...Object.keys(PACKAGING).filter((k) => !k.startsWith("pkg_jamun")),
]);
