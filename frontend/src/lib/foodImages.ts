import type { DietType } from "./types";

export const FOOD_IMAGES = {
  dosa: "/images/dosa.jpg",
  paneer: "/images/paneer.jpg",
  biryani: "/images/biryani.jpg",
  coastal: "/images/coastal.jpg",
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

export function getCuisineImage(cuisine?: string | null, name?: string | null): string {
  const c = (cuisine || "").toLowerCase();
  const n = (name || "").toLowerCase();

  if (
    n.includes("biryani") ||
    n.includes("pulao") ||
    n.includes("handi") ||
    n.includes("kebab") ||
    c.includes("biryani") ||
    c.includes("hyderabadi") ||
    c.includes("mughlai")
  ) {
    return FOOD_IMAGES.biryani;
  }

  if (
    n.includes("dosa") ||
    n.includes("idli") ||
    n.includes("uttapam") ||
    n.includes("vada") ||
    n.includes("pongal") ||
    n.includes("pesarattu") ||
    n.includes("filter coffee") ||
    n.includes("kaapi") ||
    c.includes("south indian") ||
    c.includes("udupi")
  ) {
    return FOOD_IMAGES.dosa;
  }

  if (
    n.includes("prawn") ||
    n.includes("fish") ||
    n.includes("appam") ||
    n.includes("stew") ||
    n.includes("coastal") ||
    n.includes("khichdi") ||
    n.includes("curry") ||
    c.includes("coastal") ||
    c.includes("seafood") ||
    c.includes("kerala") ||
    c.includes("maharashtrian") ||
    c.includes("healthy") ||
    c.includes("salad")
  ) {
    return FOOD_IMAGES.coastal;
  }

  if (
    n.includes("paneer") ||
    n.includes("tikka") ||
    n.includes("dal") ||
    n.includes("kulcha") ||
    n.includes("naan") ||
    n.includes("paratha") ||
    n.includes("chaat") ||
    n.includes("butter") ||
    c.includes("north indian") ||
    c.includes("punjabi") ||
    c.includes("street food") ||
    c.includes("chinese") ||
    c.includes("desserts")
  ) {
    return FOOD_IMAGES.paneer;
  }

  return FOOD_IMAGES.dosa;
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
