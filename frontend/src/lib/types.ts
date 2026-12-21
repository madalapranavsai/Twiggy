export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  default_budget: number;
  kind: string;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  is_veg: boolean;
  is_egg: boolean;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  untrusted_text: string;
  injection_detected: boolean;
  lat: number;
  lng: number;
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  matching_dishes: Dish[];
}

export interface CartItem {
  dish_id: string;
  dish_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface Cart {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number | null;
  warnings: string[];
}

export interface OrderEventItem {
  status: string;
  note: string;
  timestamp: string;
}

export interface Order {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status:
    | "PLACED"
    | "ACCEPTED"
    | "PREPARING"
    | "OUT_FOR_DELIVERY"
    | "DELIVERED"
    | "CANCELLED";
  items: Array<{
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  remaining_eta_minutes: number;
  placed_at: string;
  history: OrderEventItem[];
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
  latency_ms?: number;
  is_error?: boolean;
  pending?: boolean;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant" | "system_order";
  content: string;
  tool_calls?: ToolCallTrace[];
  order_event?: {
    order_id: string;
    restaurant_name: string;
    status: string;
    note: string;
    remaining_eta_minutes: number;
    timestamp: string;
  };
  created_at?: string;
}

export interface ContextSuggestions {
  ist_time: string;
  meal_slot: string;
  greeting: string;
  city: string;
  weather: {
    condition: string;
    temp_c: string;
    vibe: string;
  };
  picks: Array<{
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    dish_id: string;
    dish_name: string;
    price: number;
    eta_minutes: number;
  }>;
  usual_prompt: string | null;
}

export interface GroupSession {
  code: string;
  title: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  status: string;
  items: Array<{
    id: string;
    participant_name: string;
    participant_diet: string;
    participant_allergens: string[];
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  share_path: string;
}

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const ALLERGENS = [
  { id: "peanut", label: "Peanut" },
  { id: "tree_nut", label: "Tree Nut" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "soy", label: "Soy" },
  { id: "egg", label: "Egg" },
  { id: "shellfish", label: "Shellfish" },
] as const;
