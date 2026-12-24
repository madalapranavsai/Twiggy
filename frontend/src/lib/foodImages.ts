import type { DietType } from "./types";

export const FOOD_IMAGES = {
  dosa: "/images/dosa.jpg",
  idliVada: "/images/idli_vada.jpg",
  paneer: "/images/paneer.jpg",
  thali: "/images/thali.jpg",
  biryani: "/images/biryani.jpg",
  coastal: "/images/coastal.jpg",
  seafood: "/images/seafood.jpg",
  chinese: "/images/chinese.jpg",
  dimsum: "/images/dimsum.jpg",
  chaat: "/images/chaat.jpg",
  healthyBowl: "/images/healthy_bowl.jpg",
  desserts: "/images/desserts.jpg",
} as const;

export const DIETS: ReadonlyArray<{
  id: DietType;
  label: string;
  sub: string;
  dot: string;
}> = [
  { id: "veg", label: "Pure Veg", sub: "100% vegetarian dishes", dot: "#059669" },
  {
    id: "jain",
    label: "Jain",
    sub: "No onion, garlic, or roots",
    dot: "#047857",
  },
  {
    id: "eggetarian",
    label: "Eggetarian",
    sub: "Veg + egg dishes",
    dot: "#D97706",
  },
  {
    id: "nonveg",
    label: "Non-Veg",
    sub: "All cuisines & meats",
    dot: "#DC2626",
  },
];

export function dietLabel(id: string): string {
  const hit = DIETS.find((d) => d.id === id);
  return hit ? hit.label : id;
}

export function formatInr(amount: number | string | null | undefined): string {
  const n = Math.round(Number(amount) || 0);
  return `₹${n.toLocaleString("en-IN")}`;
}

export function priceBandLabel(priceBand: number): string {
  if (priceBand <= 1) return "₹280 for two";
  if (priceBand === 2) return "₹450 for two";
  if (priceBand === 3) return "₹650 for two";
  return "₹900 for two";
}

function stableHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

function pickFromPool(pool: readonly string[], seed: string): string {
  if (pool.length === 1) return pool[0];
  return pool[stableHash(seed) % pool.length];
}

export function getCuisineImage(
  cuisine?: string | null,
  name?: string | null,
  seed?: string | null
): string {
  const c = (cuisine || "").toLowerCase();
  const n = (name || "").toLowerCase();
  const key = seed || name || cuisine || "default";

  // 1. Specific dish / restaurant name matches for highest visual relevance
  if (
    n.includes("gulab") ||
    n.includes("jamun") ||
    n.includes("rasmalai") ||
    n.includes("kulfi") ||
    n.includes("halwa") ||
    n.includes("jalebi") ||
    n.includes("kheer") ||
    n.includes("payasam") ||
    n.includes("ladoo") ||
    n.includes("barfi") ||
    n.includes("brownie") ||
    n.includes("ice cream") ||
    n.includes("cake") ||
    n.includes("sweet") ||
    n.includes("mithai") ||
    n.includes("dessert")
  ) {
    return FOOD_IMAGES.desserts;
  }

  if (
    n.includes("chaat") ||
    n.includes("pani puri") ||
    n.includes("sev puri") ||
    n.includes("pav") ||
    n.includes("samosa") ||
    n.includes("kachori") ||
    n.includes("bhel") ||
    n.includes("tikki") ||
    n.includes("golgappa") ||
    n.includes("dahi puri")
  ) {
    return FOOD_IMAGES.chaat;
  }

  if (
    n.includes("salad") ||
    n.includes("bowl") ||
    n.includes("quinoa") ||
    n.includes("millet") ||
    n.includes("avocado") ||
    n.includes("smoothie") ||
    n.includes("sprout") ||
    n.includes("oats") ||
    n.includes("protein") ||
    n.includes("keto")
  ) {
    return FOOD_IMAGES.healthyBowl;
  }

  if (
    n.includes("momo") ||
    n.includes("dimsum") ||
    n.includes("dim sum") ||
    n.includes("fried rice") ||
    n.includes("schezwan") ||
    n.includes("wonton") ||
    n.includes("spring roll")
  ) {
    return FOOD_IMAGES.dimsum;
  }

  if (
    n.includes("noodle") ||
    n.includes("hakka") ||
    n.includes("manchurian") ||
    n.includes("chilli") ||
    n.includes("chili") ||
    n.includes("chowmein") ||
    n.includes("dragon")
  ) {
    return FOOD_IMAGES.chinese;
  }

  if (
    n.includes("idli") ||
    n.includes("vada") ||
    n.includes("upma") ||
    n.includes("pongal") ||
    n.includes("sambar") ||
    n.includes("tiffin") ||
    n.includes("kaapi") ||
    n.includes("filter coffee")
  ) {
    return FOOD_IMAGES.idliVada;
  }

  if (n.includes("dosa") || n.includes("uttapam") || n.includes("pesarattu")) {
    return FOOD_IMAGES.dosa;
  }

  if (
    n.includes("biryani") ||
    n.includes("pulao") ||
    n.includes("dum") ||
    n.includes("mandi")
  ) {
    return FOOD_IMAGES.biryani;
  }

  if (
    n.includes("prawn") ||
    n.includes("fish") ||
    n.includes("crab") ||
    n.includes("lobster") ||
    n.includes("pomfret") ||
    n.includes("surmai") ||
    n.includes("squid") ||
    n.includes("malabar") ||
    n.includes("mangalorean")
  ) {
    return FOOD_IMAGES.seafood;
  }

  if (n.includes("appam") || n.includes("stew") || n.includes("coastal")) {
    return FOOD_IMAGES.coastal;
  }

  if (
    n.includes("dal") ||
    n.includes("naan") ||
    n.includes("roti") ||
    n.includes("kulcha") ||
    n.includes("paratha") ||
    n.includes("thali") ||
    n.includes("chole") ||
    n.includes("rajma") ||
    n.includes("makhani") ||
    n.includes("butter chicken") ||
    n.includes("korma")
  ) {
    return FOOD_IMAGES.thali;
  }

  if (
    n.includes("paneer") ||
    n.includes("tikka") ||
    n.includes("tandoori") ||
    n.includes("kebab") ||
    n.includes("kabab") ||
    n.includes("bhurji")
  ) {
    return FOOD_IMAGES.paneer;
  }

  // 2. Cuisine pools with deterministic per-restaurant/per-dish rotation
  if (c.includes("south indian") || c.includes("udupi")) {
    return pickFromPool([FOOD_IMAGES.dosa, FOOD_IMAGES.idliVada], key);
  }
  if (c.includes("north indian") || c.includes("punjabi") || c.includes("mughlai")) {
    return pickFromPool([FOOD_IMAGES.thali, FOOD_IMAGES.paneer], key);
  }
  if (c.includes("chinese") || c.includes("asian")) {
    return pickFromPool([FOOD_IMAGES.chinese, FOOD_IMAGES.dimsum], key);
  }
  if (c.includes("seafood") || c.includes("coastal") || c.includes("kerala")) {
    return pickFromPool([FOOD_IMAGES.seafood, FOOD_IMAGES.coastal], key);
  }
  if (c.includes("street food") || c.includes("chaat")) {
    return FOOD_IMAGES.chaat;
  }
  if (c.includes("healthy") || c.includes("salad")) {
    return FOOD_IMAGES.healthyBowl;
  }
  if (c.includes("dessert") || c.includes("sweet") || c.includes("bakery")) {
    return FOOD_IMAGES.desserts;
  }
  if (c.includes("biryani") || c.includes("hyderabadi")) {
    return FOOD_IMAGES.biryani;
  }

  return pickFromPool(
    [
      FOOD_IMAGES.dosa,
      FOOD_IMAGES.thali,
      FOOD_IMAGES.biryani,
      FOOD_IMAGES.paneer,
      FOOD_IMAGES.chaat,
      FOOD_IMAGES.chinese,
    ],
    key
  );
}

export function spiceMeta(level: number): {
  label: string;
  textColor: string;
  barColor: string;
} {
  if (level <= 1) {
    return { label: "Mild", textColor: "text-[#57534E]", barColor: "bg-[#EA580C]" };
  }
  if (level === 2) {
    return { label: "Medium", textColor: "text-[#57534E]", barColor: "bg-[#EA580C]" };
  }
  if (level <= 4) {
    return {
      label: "Spicy",
      textColor: level === 4 ? "text-red-700" : "text-[#C2410C]",
      barColor: level === 4 ? "bg-red-600" : "bg-[#EA580C]",
    };
  }
  return { label: "Fiery", textColor: "text-red-700", barColor: "bg-red-600" };
}
