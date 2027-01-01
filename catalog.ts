import type {
  CardTone,
  CategorySlug,
  DispatchTime,
  FulfillmentOption,
  Product,
  SellerProfile,
  SubscriptionPlan,
  UgandaRegion,
} from '../types/marketplace';

export interface SubscriptionPlanMeta {
  id: SubscriptionPlan;
  label: string;
  amountUgx: number;
  durationDays: number;
  cadence: string;
  summary: string;
  highlight?: boolean;
}

export const SUBSCRIPTION_PAY_PHONE = '0755576121';
export const SUBSCRIPTION_PAY_PHONE_DISPLAY = '0755 576 121';

export const SUBSCRIPTION_PLANS: SubscriptionPlanMeta[] = [
  {
    id: 'daily',
    label: 'Daily Plan',
    amountUgx: 1000,
    durationDays: 1,
    cadence: 'per day',
    summary: '24-hour seller listing access. Ideal for quick single-day sales.',
  },
  {
    id: 'weekly',
    label: 'Weekly Plan',
    amountUgx: 2500,
    durationDays: 7,
    cadence: 'per week',
    summary: '7 days of unlimited product posting across all categories.',
    highlight: true,
  },
  {
    id: 'monthly',
    label: 'Monthly Plan',
    amountUgx: 4500,
    durationDays: 30,
    cadence: 'per month',
    summary: '30 full days of product posting — best value for active shops.',
  },
];

export const SUBSCRIPTION_PLAN_MAP: Record<SubscriptionPlan, SubscriptionPlanMeta> =
  SUBSCRIPTION_PLANS.reduce(
    (acc, plan) => {
      acc[plan.id] = plan;
      return acc;
    },
    {} as Record<SubscriptionPlan, SubscriptionPlanMeta>,
  );

export function isSellerSubscribed(profile: SellerProfile | null): boolean {
  if (!profile) return false;
  return (
    profile.subscriptionStatus === 'active' &&
    typeof profile.subscriptionExpiresAtMs === 'number' &&
    profile.subscriptionExpiresAtMs > Date.now()
  );
}

export function formatDateShort(ms: number | undefined): string {
  if (!ms || ms <= 0) return '—';
  return new Date(ms).toLocaleDateString('en-UG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export interface CategoryMeta {
  slug: CategorySlug;
  label: string;
  emoji: string;
  description: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { slug: 'electronics', label: 'Electronics', emoji: '📺', description: 'TVs, audio, cables, home appliances' },
  { slug: 'phones', label: 'Phones & Tablets', emoji: '📱', description: 'Smartphones, power banks, accessories' },
  { slug: 'fashion', label: 'Fashion', emoji: '👗', description: 'Kitenge, Ankara, footwear & apparel' },
  { slug: 'home', label: 'Home & Furniture', emoji: '🛋️', description: 'Sofas, beds, kitchenware & decor' },
  { slug: 'vehicles', label: 'Vehicles', emoji: '🏍️', description: 'Motorcycles, spares & automotive' },
  { slug: 'agriculture', label: 'Agriculture', emoji: '🌽', description: 'Grains, coffee, seeds & farm inputs' },
  { slug: 'beauty', label: 'Beauty & Health', emoji: '💄', description: 'Skincare, shea butter & hair care' },
  { slug: 'supermarket', label: 'Supermarket', emoji: '🛒', description: 'Rice, cooking oil & pantry staples' },
  { slug: 'kids', label: 'Baby & Kids', emoji: '👶', description: 'School bags, clothes & baby essentials' },
  { slug: 'sports', label: 'Sports & Outdoors', emoji: '⚽', description: 'Footballs, jerseys & fitness gear' },
];

export const CATEGORY_MAP: Record<CategorySlug, CategoryMeta> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.slug] = item;
    return acc;
  },
  {} as Record<CategorySlug, CategoryMeta>,
);

export const TONE_CLASSES: Record<CardTone, string> = {
  sky: 'from-sky-100 via-sky-50 to-white',
  lime: 'from-lime-100 via-green-50 to-white',
  rose: 'from-rose-100 via-pink-50 to-white',
  teal: 'from-teal-100 via-teal-50 to-white',
  indigo: 'from-indigo-100 via-indigo-50 to-white',
  pink: 'from-pink-100 via-rose-50 to-white',
  amber: 'from-amber-100 via-amber-50 to-white',
  slate: 'from-slate-200 via-slate-100 to-white',
  emerald: 'from-emerald-100 via-lime-50 to-white',
};

export const TONE_OPTIONS: { value: CardTone; label: string }[] = [
  { value: 'sky', label: 'Sky Blue' },
  { value: 'lime', label: 'Fresh Lime' },
  { value: 'rose', label: 'Soft Rose' },
  { value: 'teal', label: 'Teal Mist' },
  { value: 'indigo', label: 'Cool Indigo' },
  { value: 'pink', label: 'Warm Pink' },
  { value: 'amber', label: 'Sun Amber' },
  { value: 'slate', label: 'Cloud Slate' },
  { value: 'emerald', label: 'Emerald Leaf' },
];

export const EMOJI_CHOICES = [
  '📦', '📱', '📺', '🔋', '🔌', '💻', '🎧', '👗', '👔', '👟', '👜',
  '🛋️', '🪑', '🛏️', '🏍️', '🚗', '🌽', '🌱', '🌾', '☕', '🧴', '💧',
  '💄', '🛢️', '🍚', '🎒', '👶', '⚽', '🛒', '🛠️',
];

export const UGANDA_REGIONS: Record<UgandaRegion, string[]> = {
  Central: [
    'Kampala', 'Wakiso', 'Mukono', 'Entebbe', 'Masaka', 'Mpigi', 'Luwero', 'Mityana', 'Kayunga', 'Mubende',
  ],
  Western: [
    'Mbarara', 'Fort Portal', 'Kasese', 'Kabale', 'Hoima', 'Bushenyi', 'Masindi', 'Ntungamo', 'Rukungiri', 'Kabarole',
  ],
  Eastern: [
    'Jinja', 'Mbale', 'Soroti', 'Tororo', 'Iganga', 'Kamuli', 'Kapchorwa', 'Bugiri', 'Busia', 'Pallisa',
  ],
  Northern: [
    'Gulu', 'Lira', 'Arua', 'Kitgum', 'Nebbi', 'Moroto', 'Apac', 'Pader', 'Adjumani', 'Yumbe',
  ],
};

export const UGANDA_BANKS = [
  'Stanbic Bank Uganda',
  'Centenary Bank',
  'dfcu Bank',
  'Equity Bank Uganda',
  'Absa Bank Uganda',
  'Standard Chartered Uganda',
  'Housing Finance Bank',
  'PostBank Uganda',
  'DTB Uganda',
  'Bank of Africa Uganda',
];

export const FULFILLMENT_LABELS: Record<FulfillmentOption, { title: string; subtitle: string }> = {
  pickup: {
    title: 'Buyer Pickup at Shop',
    subtitle: 'Customers collect directly from your shop or arcade counter.',
  },
  self_delivery: {
    title: 'My Own Rider / Boda Delivery',
    subtitle: 'Dispatch orders locally using your own delivery riders.',
  },
  kisakye_courier: {
    title: 'Kisakye Nationwide Courier',
    subtitle: 'Ship parcels across all Ugandan regions via partner couriers.',
  },
};

export const DISPATCH_LABELS: Record<DispatchTime, string> = {
  same_day: 'Same day dispatch',
  '1_2_days': 'Within 1–2 business days',
  '3_5_days': 'Within 3–5 business days',
};

export interface PromoBanner {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  cta: string;
  gradient: string;
  target: 'deals' | 'wholesale' | 'seller-register';
}

export const PROMO_BANNERS: PromoBanner[] = [
  {
    id: 'arrivals',
    kicker: 'New on Kisakye',
    title: 'Fresh arrivals this week',
    subtitle: 'Sourced directly from verified sellers across Uganda',
    cta: 'Shop deals',
    gradient: 'from-[#0f766e] via-[#0d9488] to-[#14b8a6]',
    target: 'deals',
  },
  {
    id: 'wholesale',
    kicker: 'Wholesale market',
    title: 'Buy in bulk & save more',
    subtitle: 'Direct Kikuubo & farm-gate prices in UGX',
    cta: 'Browse wholesale',
    gradient: 'from-[#073b74] via-[#0a4d94] to-[#0c55a3]',
    target: 'wholesale',
  },
  {
    id: 'sell',
    kicker: 'Grow your business',
    title: 'Start selling on Kisakye',
    subtitle: 'Set up your verified shop and receive MoMo payouts',
    cta: 'Register as seller',
    gradient: 'from-[#c2410c] via-[#ea580c] to-[#f97316]',
    target: 'seller-register',
  },
];

export const INITIAL_CATALOG: Product[] = [
  {
    id: '2f82d768-e71c-4de0-8a43-60006dedd0e2',
    sellerShopName: 'Nasser Power Accessories',
    title: 'Extension cable',
    description: 'Heavy-duty 5-way surge-protected power extension cable suitable for home and office electronics.',
    category: 'electronics',
    priceUgx: 7000,
    compareAtUgx: 10000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 84,
    emoji: '🔌',
    tone: 'sky',
    district: 'Kampala',
    rating: 0,
    reviewCount: 0,
    active: true,
  },
  {
    id: 'c7c2242d-ad5c-425a-a4f7-111aa31f1b0d',
    sellerShopName: 'Masaka Highland Roasters',
    title: 'Robusta Coffee 10kg',
    description: 'Sun-dried Ugandan Robusta coffee beans, grade A screen 18, ideal for roasting and resale.',
    category: 'agriculture',
    priceUgx: 180000,
    compareAtUgx: 195000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 30,
    emoji: '🌱',
    tone: 'lime',
    district: 'Masaka',
    rating: 4.7,
    reviewCount: 14,
    active: true,
  },
  {
    id: 'e5676a1a-423b-406b-8929-a709f029ae2b',
    sellerShopName: 'Lira Naturals Co.',
    title: 'Shea Butter Body Cream 250ml',
    description: 'Cold-pressed Northern Uganda shea butter moisturising cream infused with natural oils.',
    category: 'beauty',
    priceUgx: 25000,
    compareAtUgx: 32000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 120,
    emoji: '🧴',
    tone: 'rose',
    district: 'Lira',
    rating: 4.8,
    reviewCount: 44,
    active: true,
  },
  {
    id: '63c0d98c-445b-417e-9cac-378d546b97c6',
    sellerShopName: 'Kikuubo Bulk Grocers',
    title: 'Cooking Oil 5L',
    description: 'Refined cholesterol-free vegetable cooking oil in a sealed 5-litre jerrycan.',
    category: 'supermarket',
    priceUgx: 62000,
    compareAtUgx: 70000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 95,
    emoji: '🛢️',
    tone: 'teal',
    district: 'Kampala',
    rating: 4.3,
    reviewCount: 52,
    active: true,
  },
  {
    id: 'fa2448a3-567b-4945-998f-f0e8c4182fb7',
    sellerShopName: 'Ntinda Kids Corner',
    title: 'Kids’ School Bag Set',
    description: 'Durable waterproof 3-piece school backpack set with lunch bag and pencil case.',
    category: 'kids',
    priceUgx: 55000,
    compareAtUgx: 65000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 40,
    emoji: '🎒',
    tone: 'sky',
    district: 'Kampala',
    rating: 4.4,
    reviewCount: 17,
    active: true,
  },
  {
    id: '51fda487-2213-4bd2-ba45-9bc3f84e49f8',
    sellerShopName: 'Kampala Mobile Hub',
    title: 'Power Bank 20,000mAh',
    description: 'Dual USB fast-charging power bank with LED indicator and Type-C input.',
    category: 'phones',
    priceUgx: 78000,
    compareAtUgx: 95000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 62,
    emoji: '🔋',
    tone: 'indigo',
    district: 'Kampala',
    rating: 4.4,
    reviewCount: 34,
    active: true,
  },
  {
    id: '4c0fbab5-59d0-4d2a-b9c0-95edd7e8a1c6',
    sellerShopName: 'Nakivubo Footwear',
    title: 'Men’s Running Sneakers',
    description: 'Lightweight breathable mesh running sneakers with cushioned sole for daily wear.',
    category: 'fashion',
    priceUgx: 120000,
    compareAtUgx: 150000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 26,
    emoji: '👟',
    tone: 'pink',
    district: 'Kampala',
    rating: 4.5,
    reviewCount: 29,
    active: true,
  },
  {
    id: '8dc4d308-2beb-412e-b3cb-08e1e0c7b571',
    sellerShopName: 'Kampala Heritage Wear',
    title: 'Ankara Print Shirt',
    description: 'Tailored 100% cotton men’s short-sleeve Ankara print shirt in vibrant tones.',
    category: 'fashion',
    priceUgx: 45000,
    compareAtUgx: 55000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 50,
    emoji: '👔',
    tone: 'pink',
    district: 'Wakiso',
    rating: 4.4,
    reviewCount: 12,
    active: true,
  },
  {
    id: 'bb69438c-996b-4861-b290-fdf4245dd72d',
    sellerShopName: 'Kampala Heritage Wear',
    title: 'Kitenge Print Dress',
    description: 'Elegant handmade Kitenge wrap dress crafted from breathable East African cotton.',
    category: 'fashion',
    priceUgx: 85000,
    compareAtUgx: 0,
    wholesale: false,
    minOrderQty: 1,
    stockQty: 18,
    emoji: '👗',
    tone: 'pink',
    district: 'Wakiso',
    rating: 4.8,
    reviewCount: 16,
    active: true,
  },
  {
    id: '9011abb4-472b-4155-af86-1e975a6ebfdb',
    sellerShopName: 'Ndeeba Home Interiors',
    title: '3-Seater Fabric Sofa',
    description: 'Hardwood-framed Ugandan-made 3-seater living room sofa upholstered in stain-resistant fabric.',
    category: 'home',
    priceUgx: 1350000,
    compareAtUgx: 1600000,
    wholesale: false,
    minOrderQty: 1,
    stockQty: 6,
    emoji: '🛋️',
    tone: 'amber',
    district: 'Kampala',
    rating: 4.7,
    reviewCount: 21,
    active: true,
  },
  {
    id: '6f4fe2e5-ac7e-4954-8591-6bf2fee9b971',
    sellerShopName: 'Ndeeba Auto & Bikes',
    title: '125cc Commuter Motorcycle',
    description: 'Fuel-efficient 125cc commuter bike ready for town and upcountry roads.',
    category: 'vehicles',
    priceUgx: 3850000,
    compareAtUgx: 0,
    wholesale: false,
    minOrderQty: 1,
    stockQty: 4,
    emoji: '🏍️',
    tone: 'slate',
    district: 'Kampala',
    rating: 4.5,
    reviewCount: 9,
    active: true,
  },
  {
    id: '2ea1252b-bcf9-436d-8970-ae47eb8fb9fb',
    sellerShopName: 'Busoga Agro Millers',
    title: 'Maize Flour 50kg',
    description: 'Super grade 1 milled posho maize flour packed in a clean 50kg woven bag.',
    category: 'agriculture',
    priceUgx: 135000,
    compareAtUgx: 0,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 75,
    emoji: '🌽',
    tone: 'lime',
    district: 'Jinja',
    rating: 4.6,
    reviewCount: 31,
    active: true,
  },
  {
    id: 'f9768bb5-def9-47d7-9655-fca18c9a7c52',
    sellerShopName: 'Kampala Home Electronics',
    title: '43" Smart LED TV',
    description: 'Full HD 43-inch Smart TV with built-in Wi-Fi, HDMI, USB ports, and 1-year warranty.',
    category: 'electronics',
    priceUgx: 890000,
    compareAtUgx: 1100000,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 14,
    emoji: '📺',
    tone: 'sky',
    district: 'Kampala',
    rating: 4.6,
    reviewCount: 42,
    active: true,
  },
  {
    id: 'ccf450ea-6dd3-42d7-b62b-b44767226ef8',
    sellerShopName: 'Busoga Agro Millers',
    title: 'Hybrid Maize Seeds 10kg',
    description: 'High-yield drought-tolerant hybrid maize seeds certified for Uganda planting seasons.',
    category: 'agriculture',
    priceUgx: 65000,
    compareAtUgx: 0,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 48,
    emoji: '🌾',
    tone: 'lime',
    district: 'Jinja',
    rating: 4.4,
    reviewCount: 26,
    active: true,
  },
  {
    id: '8b1a05c5-33f6-4092-bd2d-7c7c9c502c27',
    sellerShopName: 'Kikuubo Bulk Grocers',
    title: 'Basmati Rice 25kg',
    description: 'Long-grain aromatic Basmati rice sack ideal for households, restaurants, and retailers.',
    category: 'supermarket',
    priceUgx: 145000,
    compareAtUgx: 0,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 58,
    emoji: '🍚',
    tone: 'teal',
    district: 'Kampala',
    rating: 4.5,
    reviewCount: 33,
    active: true,
  },
  {
    id: '85a4bcce-b6de-4dbb-87b4-f092e48ce742',
    sellerShopName: 'Kisaasi Sports Supply',
    title: 'Football Size 5',
    description: 'Match-quality machine-stitched Size 5 football suitable for turf and school pitches.',
    category: 'sports',
    priceUgx: 35000,
    compareAtUgx: 0,
    wholesale: true,
    minOrderQty: 1,
    stockQty: 66,
    emoji: '⚽',
    tone: 'emerald',
    district: 'Kampala',
    rating: 4.2,
    reviewCount: 13,
    active: true,
  },
  {
    id: 'cefcdfc5-2de6-4778-baec-5b81a5152feb',
    sellerShopName: 'Lira Naturals Co.',
    title: 'Natural Hair Growth Oil 120ml',
    description: 'Botanical blend with castor, rosemary, and shea extracts to nourish scalp and edges.',
    category: 'beauty',
    priceUgx: 30000,
    compareAtUgx: 0,
    wholesale: false,
    minOrderQty: 1,
    stockQty: 44,
    emoji: '💧',
    tone: 'rose',
    district: 'Lira',
    rating: 4.5,
    reviewCount: 28,
    active: true,
  },
];

export function formatUgx(amount: number): string {
  return `UGX ${Math.round(amount).toLocaleString('en-US')}`;
}

export function getDiscountPercent(price: number, compareAt: number): number {
  if (!compareAt || compareAt <= price) return 0;
  return Math.round(((compareAt - price) / compareAt) * 100);
}
