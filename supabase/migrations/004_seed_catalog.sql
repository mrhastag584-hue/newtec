-- TechVault Production Schema Migration 004: Idempotent Core Catalog Seed Data
-- Run this FOURTH in Supabase SQL Editor (after 003_functions_and_triggers.sql).
-- Seeds core categories, brands, courier entries (without fake phone numbers),
-- delivery zones linked to default couriers, and blank Admin-configurable store settings.
-- Does NOT insert fictional business contact details, placeholder WhatsApp numbers,
-- fake hero banners, placeholder image URLs, or active sample coupon discounts.
-- Full product catalog can be seeded separately with scripts/seed-supabase.ts.

insert into public.categories (id, slug, name, description, icon, is_active, display_order) values
  ('phones', 'phones', 'Phones', 'Flagship, gaming, and everyday smartphones with official and international warranty options.', 'Smartphone', true, 1),
  ('tablets', 'tablets', 'Tablets', 'Portable displays built for sketching, reading, streaming, and light productivity.', 'Tablet', true, 2),
  ('laptops', 'laptops', 'Laptops', 'Ultrabooks, MacBooks, business workstations, and high-refresh gaming laptops.', 'Laptop', true, 3),
  ('smart-watches', 'smart-watches', 'Smart Watches', 'Health tracking wearables, rugged adventure watches, and everyday fitness bands.', 'Watch', true, 4),
  ('gadgets', 'gadgets', 'Gadgets', 'Action cameras, compact drones, wireless microphones, and creator tools.', 'Camera', true, 5),
  ('accessories', 'accessories', 'Accessories', 'GaN fast chargers, braided cables, power banks, MagSafe cases, and screen guards.', 'BatteryCharging', true, 6),
  ('sounds', 'sounds', 'Sounds', 'Active noise-canceling headphones, true wireless earbuds, and portable Bluetooth speakers.', 'Headphones', true, 7),
  ('smart-tvs', 'smart-tvs', 'Smart TVs', '4K QLED, OLED, and Google TV panels engineered for living rooms and consoles.', 'Tv', true, 8),
  ('home-appliances', 'home-appliances', 'Home Appliances', 'Robot vacuums, air purifiers, espresso makers, and compact smart home essentials.', 'AirVent', true, 9),
  ('monitors', 'monitors', 'Monitors', 'Color-accurate studio displays, ultrawide productivity panels, and 240Hz gaming monitors.', 'Monitor', true, 10)
on conflict (id) do nothing;

insert into public.brands (id, name, tagline, origin, is_active, display_order) values
  ('apple', 'Apple', 'iPhone, Mac, iPad & Watch', 'USA', true, 1),
  ('samsung', 'Samsung', 'Galaxy Flagships, Tabs & TVs', 'South Korea', true, 2),
  ('xiaomi', 'Xiaomi', 'Redmi, Pad & Smart Home', 'China', true, 3),
  ('oneplus', 'OnePlus', 'Fast Flagships & Audio', 'China', true, 4),
  ('google', 'Google', 'Pixel Phones & Buds', 'USA', true, 5),
  ('sony', 'Sony', 'Industry-leading ANC Audio', 'Japan', true, 6),
  ('anker', 'Anker', 'GaN Power & Soundcore', 'Global', true, 7),
  ('asus', 'ASUS', 'ROG Gaming & Zenbook', 'Taiwan', true, 8),
  ('lenovo', 'Lenovo', 'ThinkPad & Legion Series', 'Global', true, 9),
  ('hp', 'HP', 'Spectre, Envy & Pavilion', 'USA', true, 10),
  ('dell', 'Dell', 'XPS & UltraSharp Monitors', 'USA', true, 11),
  ('dji', 'DJI', 'Drones, Osmo & Mic Systems', 'China', true, 12),
  ('lg', 'LG', 'OLED Evo & UltraGear', 'South Korea', true, 13),
  ('jbl', 'JBL', 'Portable Speakers & Earbuds', 'USA', true, 14),
  ('oppo', 'OPPO', 'Find & Reno Series', 'China', true, 15),
  ('vivo', 'Vivo', 'X & V Series Cameras', 'China', true, 16),
  ('realme', 'Realme', 'GT & Number Series', 'China', true, 17),
  ('honor', 'Honor', 'Magic & X Series', 'China', true, 18),
  ('iqoo', 'iQOO', 'Performance Gaming Phones', 'China', true, 19),
  ('amazfit', 'Amazfit', 'Long-battery Wearables', 'Global', true, 20),
  ('garmin', 'Garmin', 'GPS Multisport Watches', 'USA', true, 21),
  ('ugreen', 'UGREEN', 'Nexode Chargers & Hubs', 'Global', true, 22),
  ('baseus', 'Baseus', 'Cables & Car Accessories', 'Global', true, 23),
  ('bose', 'Bose', 'QuietComfort Sound', 'USA', true, 24),
  ('marshall', 'Marshall', 'Classic Acoustic Speakers', 'UK', true, 25),
  ('philips', 'Philips', 'Air Purifiers & Home Care', 'Netherlands', true, 26)
on conflict (id) do nothing;

-- Couriers intentionally omit fictional phone numbers; configure verified merchant contacts in Admin.
insert into public.couriers (id, name, phone, coverage, status, manual_note) values
  ('cur-pathao', 'Pathao Courier', '', 'Dhaka & Major Cities', 'Active', ''),
  ('cur-steadfast', 'Steadfast Courier', '', 'All 64 Districts', 'Active', ''),
  ('cur-redx', 'RedX Logistics', '', 'Nationwide', 'Inactive', ''),
  ('cur-sundarban', 'Sundarban Courier', '', 'District Hubs', 'Inactive', '')
on conflict (id) do nothing;

-- Delivery zones store authoritative shipping charges, ETA days, optional free-shipping
-- thresholds, and default couriers referenced directly by create_order_atomic().
insert into public.delivery_zones (id, name, charge, eta, estimated_days, free_shipping_threshold, default_courier_id, is_active) values
  ('zone-dhaka', 'Inside Dhaka City', 60, 'Same-day / 24h', 1, 5000, 'cur-pathao', true),
  ('zone-sub', 'Dhaka Sub-urban (Gazipur, Savar, Narayanganj)', 100, '24–48h', 2, null, 'cur-pathao', true),
  ('zone-outside', 'Outside Dhaka (64 Districts)', 120, '48–72h', 4, null, 'cur-steadfast', true)
on conflict (id) do nothing;

-- Sample promotional coupons are NOT auto-enabled in production.
-- Create real campaigns in Admin Dashboard -> Coupons, or review and run manually:
/*
insert into public.coupons (code, discount_type, value, min_spend, status) values
  ('TECH1000', 'fixed', 1000, 15000, 'Inactive'),
  ('WINTER5', 'percent', 5, 25000, 'Inactive'),
  ('FREESHIP', 'shipping', 120, 3000, 'Inactive')
on conflict (code) do nothing;
*/

-- No fake hero banners or placeholder image URLs are seeded in production.
-- Upload real banners directly through Admin Dashboard -> Banners.

-- Blank configurable store profile (no invented contact info or placeholder WhatsApp numbers).
-- Fill in verified hotline, email, address, and WhatsApp number via Admin Dashboard -> Settings.
insert into public.site_settings (key, value, is_public) values
  (
    'store_profile',
    jsonb_build_object(
      'storeName', 'TechVault',
      'tagline', '',
      'hotline', '',
      'supportEmail', '',
      'address', '',
      'whatsappNumber', '',
      'whatsappDefaultMessage', '',
      'maintenanceMode', false,
      'promoBannerText', ''
    ),
    true
  )
on conflict (key) do nothing;
