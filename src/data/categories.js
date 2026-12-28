import { resolveBundledAsset } from '../lib/assetResolver.js';

export const QUICK_ACCESS_LINKS = [
  { label: 'Brands', to: '/shop?view=brands', key: 'brands' },
  { label: 'Online Exclusive', to: '/shop?exclusive=true', key: 'exclusive' },
  { label: 'Offers', to: '/shop?minDiscount=5', key: 'offers' },
  { label: 'Pre-Order', to: '/shop?preorder=true', key: 'preorder' },
];

const RAW_CATEGORIES = [
  {
    id: 'phones',
    slug: 'phones',
    name: 'Phones',
    description: 'Flagship, gaming, and everyday smartphones with official and international warranty options.',
    icon: 'Smartphone',
    tint: 'bg-blue-50/80 text-[#0b63ce] border-blue-100',
    image: '/src/assets/images/product_smartphone_studio_1798018738291.jpg',
    bannerImage: '/src/assets/images/hero_flagship_phone_1798018738309.jpg',
    bannerTitle: 'Explore Smartphones',
    bannerSubtitle: 'Discover the latest flagship phones and 5G devices.',
    subcategories: [
      'Apple iPhone',
      'Samsung',
      'Xiaomi',
      'OnePlus',
      'Google Pixel',
      'OPPO',
      'Vivo',
      'Realme',
      'Honor',
      'iQOO',
    ],
    brands: ['Apple', 'Samsung', 'OnePlus', 'Google', 'Xiaomi', 'OPPO', 'Vivo', 'Realme', 'Honor', 'iQOO'],
    highlights: [
      { label: 'Flagship 5G Phones', to: '/category/phones?minPrice=80000' },
      { label: 'Best Under ৳50,000', to: '/category/phones?maxPrice=50000' },
      { label: 'Pre-Order Launches', to: '/category/phones?preorder=true' },
    ],
  },
  {
    id: 'tablets',
    slug: 'tablets',
    name: 'Tablets',
    description: 'Portable displays built for sketching, reading, streaming, and light productivity.',
    icon: 'Tablet',
    tint: 'bg-indigo-50/80 text-indigo-700 border-indigo-100',
    image: '/src/assets/images/cat_tablet_studio_1798027152722.jpg',
    bannerImage: '/src/assets/images/banner_tablets_1798023607980.jpg',
    bannerTitle: 'Explore Tablets',
    bannerSubtitle: 'Creativity, productivity, and entertainment in one sleek screen.',
    subcategories: ['Apple iPad', 'Samsung Galaxy Tab', 'Xiaomi Pad', 'Lenovo Tab', 'Amazon Fire'],
    brands: ['Apple', 'Samsung', 'Xiaomi', 'Lenovo'],
    highlights: [
      { label: 'Creator Pro Tablets', to: '/category/tablets?minPrice=70000' },
      { label: 'Study & Reading Tabs', to: '/category/tablets?maxPrice=50000' },
      { label: 'New Arrivals', to: '/category/tablets?sort=newest' },
    ],
  },
  {
    id: 'laptops',
    slug: 'laptops',
    name: 'Laptops',
    description: 'Ultrabooks, MacBooks, business workstations, and high-refresh gaming laptops.',
    icon: 'Laptop',
    tint: 'bg-slate-100/90 text-slate-800 border-slate-200',
    image: '/src/assets/images/product_laptop_studio_1798018738208.jpg',
    bannerImage: '/src/assets/images/banner_laptops_1798023605451.jpg',
    bannerTitle: 'Explore Laptops',
    bannerSubtitle: 'Powerful ultrabooks, MacBooks, and gaming rigs built to perform.',
    subcategories: ['MacBook', 'Gaming Laptops', 'Business Laptops', 'Ultrabooks', 'Windows Laptops'],
    brands: ['Apple', 'ASUS', 'Lenovo', 'HP', 'Dell'],
    highlights: [
      { label: 'MacBook M4 Lineup', to: '/category/laptops?brand=Apple' },
      { label: 'RTX Gaming Rigs', to: '/category/laptops?subcategory=Gaming%20Laptops' },
      { label: 'Slim Ultrabooks', to: '/category/laptops?subcategory=Ultrabooks' },
    ],
  },
  {
    id: 'smart-watches',
    slug: 'smart-watches',
    name: 'Smart Watches',
    description: 'Health tracking wearables, rugged adventure watches, and everyday fitness bands.',
    icon: 'Watch',
    tint: 'bg-teal-50/80 text-teal-700 border-teal-100',
    image: '/src/assets/images/cat_smartwatch_studio_1798027150234.jpg',
    bannerImage: '/src/assets/images/hero_wearables_campaign_1798019963099.jpg',
    bannerTitle: 'Smart Watches',
    bannerSubtitle: 'Stay connected with intelligent health and wearable tech.',
    subcategories: ['Apple Watch', 'Samsung Galaxy Watch', 'Garmin', 'Amazfit', 'Huawei Watch'],
    brands: ['Apple', 'Samsung', 'Garmin', 'Amazfit'],
    highlights: [
      { label: 'Titanium Adventure', to: '/category/smart-watches?minPrice=60000' },
      { label: 'Everyday Fitness', to: '/category/smart-watches?maxPrice=25000' },
      { label: 'Best Sellers', to: '/category/smart-watches?sort=best-selling' },
    ],
  },
  {
    id: 'gadgets',
    slug: 'gadgets',
    name: 'Gadgets',
    description: 'Action cameras, compact drones, wireless microphones, and creator tools.',
    icon: 'Camera',
    tint: 'bg-amber-50/80 text-amber-700 border-amber-100',
    image: '/src/assets/images/cat_gadgets_studio_1798027152944.jpg',
    bannerImage: '/src/assets/images/banner_gadgets_1798023605942.jpg',
    bannerTitle: 'Explore Gadgets',
    bannerSubtitle: 'Innovative creator cameras, drones, and everyday tech tools.',
    subcategories: ['Drones', 'Action Cameras', 'Gimbals', 'Wireless Microphones', 'Smart Glasses'],
    brands: ['DJI', 'Anker'],
    highlights: [
      { label: 'Vlogging & Audio Kits', to: '/category/gadgets?subcategory=Wireless%20Microphones' },
      { label: 'Compact Drones', to: '/category/gadgets?subcategory=Drones' },
      { label: 'Online Exclusive', to: '/category/gadgets?exclusive=true' },
    ],
  },
  {
    id: 'accessories',
    slug: 'accessories',
    name: 'Accessories',
    description: 'GaN fast chargers, braided cables, power banks, MagSafe cases, and screen guards.',
    icon: 'BatteryCharging',
    tint: 'bg-emerald-50/80 text-emerald-700 border-emerald-100',
    image: '/src/assets/images/cat_accessories_studio_1798027154610.jpg',
    bannerImage: '/src/assets/images/banner_accessories_1798023608585.jpg',
    bannerTitle: 'Explore Accessories',
    bannerSubtitle: 'Complete your setup with fast chargers, cables, and power banks.',
    subcategories: ['Chargers', 'Cables', 'Power Banks', 'Cases', 'Screen Protectors'],
    brands: ['Anker', 'UGREEN', 'Baseus', 'Apple'],
    highlights: [
      { label: 'GaN Fast Chargers', to: '/category/accessories?subcategory=Chargers' },
      { label: 'High-Watt Power Banks', to: '/category/accessories?subcategory=Power%20Banks' },
      { label: 'Under ৳5,000', to: '/category/accessories?maxPrice=5000' },
    ],
  },
  {
    id: 'sounds',
    slug: 'sounds',
    name: 'Sounds',
    description: 'Active noise-canceling headphones, true wireless earbuds, and portable Bluetooth speakers.',
    icon: 'Headphones',
    tint: 'bg-sky-50/80 text-sky-700 border-sky-100',
    image: '/src/assets/images/product_audio_studio_1798018739760.jpg',
    bannerImage: '/src/assets/images/hero_audio_campaign_1798019963399.jpg',
    bannerTitle: 'Explore Audio',
    bannerSubtitle: 'Experience studio-grade sound without compromise.',
    subcategories: ['Headphones', 'Earbuds', 'Speakers', 'Wireless Audio', 'Soundbars'],
    brands: ['Sony', 'Apple', 'Bose', 'Marshall', 'JBL', 'Anker', 'Samsung'],
    highlights: [
      { label: 'Noise Canceling Audio', to: '/category/sounds?subcategory=Headphones' },
      { label: 'True Wireless Earbuds', to: '/category/sounds?subcategory=Earbuds' },
      { label: 'Portable Speakers', to: '/category/sounds?subcategory=Speakers' },
    ],
  },
  {
    id: 'smart-tvs',
    slug: 'smart-tvs',
    name: 'Smart TVs',
    description: '4K QLED, OLED, and Google TV panels engineered for living rooms and consoles.',
    icon: 'Tv',
    tint: 'bg-rose-50/80 text-rose-700 border-rose-100',
    image: '/src/assets/images/cat_smart_tv_studio_1798027154961.jpg',
    bannerImage: '/src/assets/images/banner_smart_tvs_1798023608271.jpg',
    bannerTitle: 'Smart Entertainment',
    bannerSubtitle: 'Immersive 4K OLED and QLED displays for modern living rooms.',
    subcategories: ['OLED TVs', 'QLED TVs', '4K Google TVs', 'TV Boxes'],
    brands: ['LG', 'Samsung', 'Xiaomi', 'Apple'],
    highlights: [
      { label: 'OLED Cinema Panels', to: '/category/smart-tvs?subcategory=OLED%20TVs' },
      { label: 'Streaming TV Boxes', to: '/category/smart-tvs?subcategory=TV%20Boxes' },
      { label: 'Pre-Order Models', to: '/category/smart-tvs?preorder=true' },
    ],
  },
  {
    id: 'home-appliances',
    slug: 'home-appliances',
    name: 'Home Appliances',
    description: 'Robot vacuums, air purifiers, espresso makers, and compact smart home essentials.',
    icon: 'AirVent',
    tint: 'bg-cyan-50/80 text-cyan-700 border-cyan-100',
    image: '/src/assets/images/cat_home_appliance_studio_1798027154618.jpg',
    bannerImage: '/src/assets/images/banner_home_appliances_1798023609895.jpg',
    bannerTitle: 'Home Appliances',
    bannerSubtitle: 'Quiet, intelligent essentials designed for modern living.',
    subcategories: ['Air Purifiers', 'Robot Vacuums', 'Kitchen Tech', 'Smart Lighting'],
    brands: ['Xiaomi', 'Philips'],
    highlights: [
      { label: 'HEPA Air Purifiers', to: '/category/home-appliances?subcategory=Air%20Purifiers' },
      { label: 'Robot Floor Care', to: '/category/home-appliances?subcategory=Robot%20Vacuums' },
      { label: 'Smart Lighting Kits', to: '/category/home-appliances?subcategory=Smart%20Lighting' },
    ],
  },
  {
    id: 'monitors',
    slug: 'monitors',
    name: 'Monitors',
    description: 'Color-accurate studio displays, ultrawide productivity panels, and 240Hz gaming monitors.',
    icon: 'Monitor',
    tint: 'bg-violet-50/80 text-violet-700 border-violet-100',
    image: '/src/assets/images/cat_monitor_studio_1798027156028.jpg',
    bannerImage: '/src/assets/images/promo_workspace_banner_1798018741393.jpg',
    bannerTitle: 'Explore Monitors',
    bannerSubtitle: 'Precision displays for studio work, multitasking, and gaming.',
    subcategories: ['4K Monitors', 'Gaming Monitors', 'Ultrawide', 'Portable Monitors'],
    brands: ['Dell', 'LG', 'ASUS', 'Samsung'],
    highlights: [
      { label: '34" Ultrawide Displays', to: '/category/monitors?subcategory=Ultrawide' },
      { label: '240Hz Gaming Panels', to: '/category/monitors?subcategory=Gaming%20Monitors' },
      { label: 'Creator 4K IPS', to: '/category/monitors?subcategory=4K%20Monitors' },
    ],
  },
];

export const CATEGORIES = RAW_CATEGORIES.map((cat) => ({
  ...cat,
  image: resolveBundledAsset(cat.image),
  bannerImage: resolveBundledAsset(cat.bannerImage),
}));

const CATEGORY_DEFAULT_MEDIA_BY_SLUG = new Map(
  CATEGORIES.map((cat) => [
    cat.slug,
    { image: cat.image, bannerImage: cat.bannerImage },
  ])
);

export function applyCategoryAssetFallback(cat) {
  if (!cat || typeof cat !== 'object') return cat;
  const defaults = CATEGORY_DEFAULT_MEDIA_BY_SLUG.get(cat.slug);
  const rawImage = resolveBundledAsset(cat.image);
  const rawBanner = resolveBundledAsset(cat.bannerImage);
  return {
    ...cat,
    image: rawImage || defaults?.image || '',
    bannerImage: rawBanner || defaults?.bannerImage || '',
  };
}

export const MAIN_NAV_LINKS = CATEGORIES.map((cat) => ({
  slug: cat.slug,
  label: cat.name,
  to: `/category/${cat.slug}`,
}));
