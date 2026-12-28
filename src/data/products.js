const IMG_PHONE = '/src/assets/images/product_smartphone_studio_1798018738291.jpg';
const IMG_LAPTOP = '/src/assets/images/product_laptop_studio_1798018738208.jpg';
const IMG_AUDIO = '/src/assets/images/product_audio_studio_1798018739760.jpg';
const IMG_WATCH_TAB = '/src/assets/images/product_watch_tablet_studio_1798018739909.jpg';
const IMG_HERO_PHONE = '/src/assets/images/hero_flagship_phone_1798018738309.jpg';
const IMG_WORKSPACE = '/src/assets/images/promo_workspace_banner_1798018741393.jpg';

const categorySpecTemplates = {
  phones: (brand, storage) => ({
    Display: '6.7" LTPO OLED, 120Hz',
    Storage: storage || '256GB NVMe',
    Battery: '5000 mAh, Fast Charging',
    Warranty: `1 Year ${brand === 'Apple' ? 'International / Official' : 'Brand Warranty'}`,
  }),
  tablets: (brand, storage) => ({
    Display: '11" – 13" Liquid Retina / OLED',
    Storage: storage || '128GB / 256GB',
    Audio: 'Quad Stereo Speakers',
    Warranty: `1 Year ${brand} Warranty`,
  }),
  laptops: (brand, storage) => ({
    Memory: '16GB Unified / DDR5 RAM',
    Storage: storage || '512GB PCIe SSD',
    Display: 'High-DPI Anti-Reflective Panel',
    Warranty: `2 Years ${brand} Service Support`,
  }),
  'smart-watches': (brand) => ({
    Case: 'Titanium / Aluminum Alloy',
    WaterResistance: '50m / 5 ATM',
    Battery: 'Up to 2–14 Days',
    Warranty: `1 Year ${brand} Warranty`,
  }),
  gadgets: (brand) => ({
    Connectivity: 'Wi-Fi 6 / Bluetooth 5.3 / USB-C',
    Build: 'Weather-Sealed Compact Body',
    Power: 'Fast Recharge Lithium Battery',
    Warranty: `1 Year ${brand} Support`,
  }),
  accessories: (brand) => ({
    Interface: 'USB-C PD 3.1 / MagSafe Ready',
    Safety: 'Over-current & Thermal Guard',
    Material: 'Braided / Matte Fireproof Shell',
    Warranty: `18 Months ${brand} Replacement`,
  }),
  sounds: (brand) => ({
    Connectivity: 'Bluetooth 5.3 Multipoint',
    Battery: 'Up to 30 Hours Playback',
    Audio: 'Hi-Res Lossless / ANC',
    Warranty: `1 Year ${brand} Warranty`,
  }),
  'smart-tvs': (brand) => ({
    Resolution: '4K UHD (3840 × 2160)',
    HDR: 'Dolby Vision / HDR10+',
    Refresh: '120Hz Motion Rate',
    Warranty: `2 Years ${brand} Panel Warranty`,
  }),
  'home-appliances': (brand) => ({
    Efficiency: 'Low-Noise Inverter Motor',
    Control: 'App + Physical Touch Panel',
    Voltage: '220–240V (Bangladesh Standard)',
    Warranty: `2 Years ${brand} Service Warranty`,
  }),
  monitors: (brand) => ({
    Resolution: 'QHD / 4K IPS or OLED',
    Color: '98% DCI-P3 Factory Calibrated',
    Ports: 'HDMI 2.1, DisplayPort, USB-C PD',
    Warranty: `3 Years ${brand} Dead-Pixel Policy`,
  }),
};

const PHOTO_CATEGORIES = {
  phones: [IMG_PHONE, IMG_HERO_PHONE],
  laptops: [IMG_LAPTOP, IMG_WORKSPACE],
  sounds: [IMG_AUDIO, IMG_WORKSPACE],
  tablets: [IMG_WATCH_TAB, IMG_WORKSPACE],
  'smart-watches': [IMG_WATCH_TAB, IMG_PHONE],
};

function slugify(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const RAW_PRODUCTS = [
  // PHONES (16 products)
  { id: 'p-1', name: 'Apple iPhone 17 Pro Max', brand: 'Apple', category: 'phones', subcategory: 'Apple iPhone', price: 179900, originalPrice: 192000, stock: 14, rating: 4.9, reviewCount: 128, badge: 'Hot Product', featured: true, trending: true, newArrival: true, bestSelling: true, flashSale: true, colors: ['Natural Titanium', 'Black Titanium', 'Desert Titanium'], storage: ['256GB', '512GB', '1TB'], visualType: 'phone' },
  { id: 'p-2', name: 'Apple iPhone 17 Pro', brand: 'Apple', category: 'phones', subcategory: 'Apple iPhone', price: 158900, originalPrice: 169000, stock: 18, rating: 4.9, reviewCount: 96, badge: 'Top Selling', featured: true, trending: true, newArrival: true, bestSelling: true, colors: ['Natural Titanium', 'White Titanium', 'Black Titanium'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-3', name: 'Apple iPhone Air', brand: 'Apple', category: 'phones', subcategory: 'Apple iPhone', price: 129500, originalPrice: 138000, stock: 22, rating: 4.8, reviewCount: 64, badge: 'New Arrival', newArrival: true, trending: true, onlineExclusive: true, colors: ['Sky Blue', 'Starlight', 'Midnight'], storage: ['128GB', '256GB'], visualType: 'phone' },
  { id: 'p-4', name: 'Samsung Galaxy S25 Ultra', brand: 'Samsung', category: 'phones', subcategory: 'Samsung', price: 129900, originalPrice: 145000, stock: 12, rating: 4.8, reviewCount: 112, badge: 'Best Selling', featured: true, trending: true, bestSelling: true, flashSale: true, hotDeal: true, colors: ['Titanium Gray', 'Titanium Black', 'Silverblue'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-5', name: 'Samsung Galaxy S25 Plus', brand: 'Samsung', category: 'phones', subcategory: 'Samsung', price: 102500, originalPrice: 112000, stock: 19, rating: 4.7, reviewCount: 54, badge: 'Official', newArrival: true, colors: ['Navy', 'Icyblue', 'Mint'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-6', name: 'Samsung Galaxy A56 5G', brand: 'Samsung', category: 'phones', subcategory: 'Samsung', price: 44900, originalPrice: 49500, stock: 34, rating: 4.6, reviewCount: 87, badge: 'Customer Choice', bestSelling: true, colors: ['Awesome Graphite', 'Awesome Olive', 'Pink'], storage: ['128GB', '256GB'], visualType: 'phone' },
  { id: 'p-7', name: 'Samsung Galaxy A36 5G', brand: 'Samsung', category: 'phones', subcategory: 'Samsung', price: 32500, originalPrice: 35900, stock: 40, rating: 4.5, reviewCount: 63, badge: 'Official', colors: ['Black', 'Lavender', 'White'], storage: ['128GB', '256GB'], visualType: 'phone' },
  { id: 'p-8', name: 'OnePlus 15 5G', brand: 'OnePlus', category: 'phones', subcategory: 'OnePlus', price: 84900, originalPrice: 92000, stock: 11, rating: 4.8, reviewCount: 73, badge: 'New Arrival', featured: true, trending: true, newArrival: true, flashSale: true, colors: ['Obsidian Black', 'Emerald Dusk'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-9', name: 'OnePlus 13R 5G', brand: 'OnePlus', category: 'phones', subcategory: 'OnePlus', price: 58500, originalPrice: 64000, stock: 21, rating: 4.7, reviewCount: 59, badge: 'Top Selling', bestSelling: true, colors: ['Nebula Noir', 'Astral Trail'], storage: ['256GB'], visualType: 'phone' },
  { id: 'p-10', name: 'Google Pixel 9 Pro XL', brand: 'Google', category: 'phones', subcategory: 'Google Pixel', price: 112000, originalPrice: 122000, stock: 7, rating: 4.8, reviewCount: 44, badge: 'Limited Stock', onlineExclusive: true, trending: true, colors: ['Hazel', 'Obsidian', 'Porcelain'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-11', name: 'Google Pixel 9a', brand: 'Google', category: 'phones', subcategory: 'Google Pixel', price: 54900, originalPrice: 59900, stock: 16, rating: 4.6, reviewCount: 38, badge: 'New Arrival', newArrival: true, colors: ['Obsidian', 'Iris', 'Peony'], storage: ['128GB', '256GB'], visualType: 'phone' },
  { id: 'p-12', name: 'Xiaomi Redmi Note 14 Pro+ 5G', brand: 'Xiaomi', category: 'phones', subcategory: 'Xiaomi', price: 41900, originalPrice: 46000, stock: 29, rating: 4.6, reviewCount: 105, badge: 'Best Selling', bestSelling: true, flashSale: true, colors: ['Midnight Black', 'Frost Blue'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-13', name: 'Xiaomi 15 Ultra', brand: 'Xiaomi', category: 'phones', subcategory: 'Xiaomi', price: 124500, originalPrice: 135000, stock: 5, rating: 4.9, reviewCount: 29, badge: 'Limited Stock', preOrder: true, colors: ['Black', 'Silver Chrome'], storage: ['512GB'], visualType: 'phone' },
  { id: 'p-14', name: 'OPPO Reno 13 Pro 5G', brand: 'OPPO', category: 'phones', subcategory: 'OPPO', price: 61900, originalPrice: 67000, stock: 15, rating: 4.6, reviewCount: 31, badge: 'Official', colors: ['Graphite Gray', 'Plume Purple'], storage: ['256GB'], visualType: 'phone' },
  { id: 'p-15', name: 'Vivo X200 Pro 5G', brand: 'Vivo', category: 'phones', subcategory: 'Vivo', price: 108900, originalPrice: 118000, stock: 8, rating: 4.8, reviewCount: 27, badge: 'Hot Product', onlineExclusive: true, colors: ['Titanium Gray', 'Carbon Black'], storage: ['512GB'], visualType: 'phone' },
  { id: 'p-16', name: 'iQOO 13 5G Gaming Edition', brand: 'iQOO', category: 'phones', subcategory: 'iQOO', price: 69900, originalPrice: 76000, stock: 13, rating: 4.7, reviewCount: 41, badge: 'Hot Product', trending: true, colors: ['Legend White', 'Track Black'], storage: ['256GB', '512GB'], visualType: 'phone' },
  { id: 'p-17', name: 'Realme GT 7 Pro', brand: 'Realme', category: 'phones', subcategory: 'Realme', price: 64500, originalPrice: 71000, stock: 17, rating: 4.6, reviewCount: 34, badge: 'Customer Choice', colors: ['Mars Orange', 'Galaxy Grey'], storage: ['256GB'], visualType: 'phone' },
  { id: 'p-18', name: 'Honor Magic7 Pro', brand: 'Honor', category: 'phones', subcategory: 'Honor', price: 104000, originalPrice: 114000, stock: 6, rating: 4.7, reviewCount: 19, badge: 'Limited Stock', preOrder: true, colors: ['Lunar Shadow', 'Breeze Blue'], storage: ['512GB'], visualType: 'phone' },

  // TABLETS (6 products)
  { id: 'p-19', name: 'Apple iPad Pro 13" M4', brand: 'Apple', category: 'tablets', subcategory: 'Apple iPad', price: 148500, originalPrice: 159000, stock: 9, rating: 4.9, reviewCount: 52, badge: 'Featured', featured: true, colors: ['Space Black', 'Silver'], storage: ['256GB', '512GB'], visualType: 'tablet' },
  { id: 'p-20', name: 'Apple iPad Air 11" M3', brand: 'Apple', category: 'tablets', subcategory: 'Apple iPad', price: 72900, originalPrice: 79000, stock: 22, rating: 4.8, reviewCount: 68, badge: 'Best Selling', bestSelling: true, flashSale: true, colors: ['Space Gray', 'Blue', 'Starlight'], storage: ['128GB', '256GB'], visualType: 'tablet' },
  { id: 'p-21', name: 'Apple iPad 11th Gen (Wi-Fi)', brand: 'Apple', category: 'tablets', subcategory: 'Apple iPad', price: 46900, originalPrice: 51000, stock: 26, rating: 4.7, reviewCount: 91, badge: 'Customer Choice', colors: ['Silver', 'Blue', 'Yellow'], storage: ['128GB', '256GB'], visualType: 'tablet' },
  { id: 'p-22', name: 'Samsung Galaxy Tab S10+ Wi-Fi', brand: 'Samsung', category: 'tablets', subcategory: 'Samsung Galaxy Tab', price: 96500, originalPrice: 106000, stock: 10, rating: 4.7, reviewCount: 28, badge: 'Official', colors: ['Moonstone Gray', 'Platinum Silver'], storage: ['256GB'], visualType: 'tablet' },
  { id: 'p-23', name: 'Xiaomi Pad 7 Pro', brand: 'Xiaomi', category: 'tablets', subcategory: 'Xiaomi Pad', price: 42900, originalPrice: 46500, stock: 18, rating: 4.6, reviewCount: 47, badge: 'New Arrival', newArrival: true, colors: ['Gray', 'Green', 'Blue'], storage: ['256GB'], visualType: 'tablet' },
  { id: 'p-24', name: 'Lenovo Tab P12 Matte Display', brand: 'Lenovo', category: 'tablets', subcategory: 'Lenovo Tab', price: 36500, originalPrice: 40000, stock: 14, rating: 4.5, reviewCount: 23, badge: 'Official', colors: ['Storm Grey'], storage: ['128GB'], visualType: 'tablet' },

  // LAPTOPS (10 products)
  { id: 'p-25', name: 'Apple MacBook Air 13" M4', brand: 'Apple', category: 'laptops', subcategory: 'MacBook', price: 132000, originalPrice: 144000, stock: 16, rating: 4.9, reviewCount: 118, badge: 'Top Selling', featured: true, trending: true, bestSelling: true, flashSale: true, colors: ['Silver', 'Midnight', 'Starlight'], storage: ['16GB/256GB', '16GB/512GB'], visualType: 'laptop' },
  { id: 'p-26', name: 'Apple MacBook Air 15" M4', brand: 'Apple', category: 'laptops', subcategory: 'MacBook', price: 158000, originalPrice: 171000, stock: 11, rating: 4.9, reviewCount: 74, badge: 'Customer Choice', featured: true, colors: ['Space Gray', 'Midnight', 'Silver'], storage: ['16GB/256GB', '24GB/512GB'], visualType: 'laptop' },
  { id: 'p-27', name: 'Apple MacBook Pro 14" M4 Pro', brand: 'Apple', category: 'laptops', subcategory: 'MacBook', price: 249000, originalPrice: 268000, stock: 6, rating: 5.0, reviewCount: 41, badge: 'Limited Stock', onlineExclusive: true, colors: ['Space Black', 'Silver'], storage: ['24GB/512GB', '24GB/1TB'], visualType: 'laptop' },
  { id: 'p-28', name: 'ASUS ROG Zephyrus G16 OLED', brand: 'ASUS', category: 'laptops', subcategory: 'Gaming Laptops', price: 238000, originalPrice: 259000, stock: 5, rating: 4.9, reviewCount: 22, badge: 'Hot Product', trending: true, preOrder: true, colors: ['Eclipse Gray', 'Platinum White'], storage: ['32GB/1TB'], visualType: 'laptop' },
  { id: 'p-29', name: 'ASUS Zenbook 14 OLED Ultra 7', brand: 'ASUS', category: 'laptops', subcategory: 'Ultrabooks', price: 138500, originalPrice: 149000, stock: 12, rating: 4.7, reviewCount: 36, badge: 'New Arrival', newArrival: true, colors: ['Ponder Blue', 'Foggy Silver'], storage: ['16GB/1TB'], visualType: 'laptop' },
  { id: 'p-30', name: 'Lenovo Legion Slim 5 RTX 4060', brand: 'Lenovo', category: 'laptops', subcategory: 'Gaming Laptops', price: 168000, originalPrice: 182000, stock: 8, rating: 4.8, reviewCount: 49, badge: 'Best Selling', colors: ['Luna Grey'], storage: ['16GB/1TB'], visualType: 'laptop' },
  { id: 'p-31', name: 'Lenovo ThinkPad X1 Carbon Gen 12', brand: 'Lenovo', category: 'laptops', subcategory: 'Business Laptops', price: 196000, originalPrice: 214000, stock: 7, rating: 4.8, reviewCount: 26, badge: 'Official', colors: ['Deep Black'], storage: ['16GB/512GB'], visualType: 'laptop' },
  { id: 'p-32', name: 'HP Spectre x360 14 2-in-1', brand: 'HP', category: 'laptops', subcategory: 'Ultrabooks', price: 169000, originalPrice: 184000, stock: 9, rating: 4.7, reviewCount: 33, badge: 'Official', colors: ['Nightfall Black', 'Slate Blue'], storage: ['16GB/1TB'], visualType: 'laptop' },
  { id: 'p-33', name: 'HP Pavilion 15 Ryzen 7', brand: 'HP', category: 'laptops', subcategory: 'Windows Laptops', price: 78500, originalPrice: 86000, stock: 24, rating: 4.5, reviewCount: 61, badge: 'Best Selling', bestSelling: true, colors: ['Natural Silver', 'Warm Gold'], storage: ['16GB/512GB'], visualType: 'laptop' },
  { id: 'p-34', name: 'Dell XPS 13 Intel Core Ultra', brand: 'Dell', category: 'laptops', subcategory: 'Ultrabooks', price: 174000, originalPrice: 189000, stock: 8, rating: 4.8, reviewCount: 29, badge: 'Online Exclusive', onlineExclusive: true, colors: ['Platinum', 'Graphite'], storage: ['16GB/512GB'], visualType: 'laptop' },

  // SMART WATCHES (6 products)
  { id: 'p-35', name: 'Apple Watch Ultra 2 Titanium', brand: 'Apple', category: 'smart-watches', subcategory: 'Apple Watch', price: 94500, originalPrice: 102000, stock: 10, rating: 4.9, reviewCount: 54, badge: 'Top Selling', featured: true, colors: ['Natural Titanium', 'Black Titanium'], storage: ['49mm GPS+Cell'], visualType: 'watch' },
  { id: 'p-36', name: 'Apple Watch Series 10 46mm', brand: 'Apple', category: 'smart-watches', subcategory: 'Apple Watch', price: 48900, originalPrice: 54000, stock: 20, rating: 4.8, reviewCount: 79, badge: 'Best Selling', trending: true, flashSale: true, colors: ['Jet Black', 'Silver', 'Rose Gold'], storage: ['42mm', '46mm'], visualType: 'watch' },
  { id: 'p-37', name: 'Samsung Galaxy Watch Ultra', brand: 'Samsung', category: 'smart-watches', subcategory: 'Samsung Galaxy Watch', price: 66500, originalPrice: 74000, stock: 9, rating: 4.7, reviewCount: 31, badge: 'Official', colors: ['Titanium Gray', 'Titanium Silver'], storage: ['47mm LTE'], visualType: 'watch' },
  { id: 'p-38', name: 'Garmin Fenix 8 AMOLED 47mm', brand: 'Garmin', category: 'smart-watches', subcategory: 'Garmin', price: 118000, originalPrice: 129000, stock: 4, rating: 4.9, reviewCount: 16, badge: 'Limited Stock', onlineExclusive: true, colors: ['Slate Gray', 'Carbon Gray'], storage: ['47mm'], visualType: 'watch' },
  { id: 'p-39', name: 'Amazfit Balance Smart Watch', brand: 'Amazfit', category: 'smart-watches', subcategory: 'Amazfit', price: 19900, originalPrice: 23500, stock: 27, rating: 4.6, reviewCount: 64, badge: 'Customer Choice', colors: ['Sunset Grey', 'Midnight'], storage: ['46mm'], visualType: 'watch' },
  { id: 'p-40', name: 'Amazfit Active 2 NFC', brand: 'Amazfit', category: 'smart-watches', subcategory: 'Amazfit', price: 11900, originalPrice: 13900, stock: 38, rating: 4.5, reviewCount: 42, badge: 'New Arrival', newArrival: true, colors: ['Black', 'Silver Leather'], storage: ['44mm'], visualType: 'watch' },

  // GADGETS (6 products)
  { id: 'p-41', name: 'DJI Mini 4 Pro Fly More Combo', brand: 'DJI', category: 'gadgets', subcategory: 'Drones', price: 118500, originalPrice: 129000, stock: 6, rating: 4.9, reviewCount: 37, badge: 'Hot Product', featured: true, colors: ['Light Gray'], storage: ['RC 2 Combo'], visualType: 'drone' },
  { id: 'p-42', name: 'DJI Osmo Pocket 3 Creator Combo', brand: 'DJI', category: 'gadgets', subcategory: 'Action Cameras', price: 76500, originalPrice: 83000, stock: 12, rating: 4.9, reviewCount: 61, badge: 'Top Selling', trending: true, colors: ['Matte Black'], storage: ['Creator Combo'], visualType: 'camera' },
  { id: 'p-43', name: 'DJI Mic Mini (2 TX + 1 RX)', brand: 'DJI', category: 'gadgets', subcategory: 'Wireless Microphones', price: 17900, originalPrice: 20500, stock: 23, rating: 4.8, reviewCount: 48, badge: 'Best Selling', newArrival: true, colors: ['Infinity Black', 'Arctic White'], storage: ['Charging Case'], visualType: 'mic' },
  { id: 'p-44', name: 'DJI Osmo Mobile 7P Gimbal', brand: 'DJI', category: 'gadgets', subcategory: 'Gimbals', price: 14900, originalPrice: 17500, stock: 19, rating: 4.7, reviewCount: 29, badge: 'New Arrival', colors: ['Charcoal'], storage: ['Standard'], visualType: 'gimbal' },
  { id: 'p-45', name: 'Anker Nebula Capsule 3 Laser', brand: 'Anker', category: 'gadgets', subcategory: 'Smart Glasses', price: 79000, originalPrice: 88000, stock: 5, rating: 4.6, reviewCount: 18, badge: 'Online Exclusive', onlineExclusive: true, colors: ['Black'], storage: ['1080p Mini'], visualType: 'projector' },
  { id: 'p-46', name: 'Sony WH-1000XM5 Wireless Headphones', brand: 'Sony', category: 'sounds', subcategory: 'Headphones', price: 38500, originalPrice: 44500, stock: 18, rating: 4.9, reviewCount: 143, badge: 'Best Selling', featured: true, trending: true, bestSelling: true, flashSale: true, colors: ['Matte Black', 'Platinum Silver', 'Midnight Blue'], storage: ['Over-Ear ANC'], visualType: 'headphone' },

  // SOUNDS (7 more -> 8 total)
  { id: 'p-47', name: 'Apple AirPods Pro 3 (USB-C)', brand: 'Apple', category: 'sounds', subcategory: 'Earbuds', price: 29900, originalPrice: 33500, stock: 31, rating: 4.9, reviewCount: 132, badge: 'Top Selling', trending: true, bestSelling: true, flashSale: true, colors: ['White'], storage: ['MagSafe USB-C'], visualType: 'earbuds' },
  { id: 'p-48', name: 'Apple AirPods Max USB-C', brand: 'Apple', category: 'sounds', subcategory: 'Headphones', price: 66900, originalPrice: 73000, stock: 8, rating: 4.8, reviewCount: 39, badge: 'Official', colors: ['Midnight', 'Starlight', 'Blue'], storage: ['Over-Ear'], visualType: 'headphone' },
  { id: 'p-49', name: 'Bose QuietComfort Ultra Headphones', brand: 'Bose', category: 'sounds', subcategory: 'Headphones', price: 46500, originalPrice: 52000, stock: 9, rating: 4.8, reviewCount: 44, badge: 'Customer Choice', colors: ['Black', 'White Smoke'], storage: ['Over-Ear'], visualType: 'headphone' },
  { id: 'p-50', name: 'Sony WF-1000XM5 True Wireless', brand: 'Sony', category: 'sounds', subcategory: 'Earbuds', price: 26900, originalPrice: 30500, stock: 15, rating: 4.7, reviewCount: 58, badge: 'Official', colors: ['Black', 'Silver'], storage: ['In-Ear ANC'], visualType: 'earbuds' },
  { id: 'p-51', name: 'Marshall Emberton III Speaker', brand: 'Marshall', category: 'sounds', subcategory: 'Speakers', price: 21500, originalPrice: 24500, stock: 17, rating: 4.8, reviewCount: 51, badge: 'Hot Product', newArrival: true, colors: ['Black and Brass', 'Cream'], storage: ['Portable IP67'], visualType: 'speaker' },
  { id: 'p-52', name: 'JBL Charge 6 Bluetooth Speaker', brand: 'JBL', category: 'sounds', subcategory: 'Speakers', price: 18900, originalPrice: 21500, stock: 25, rating: 4.7, reviewCount: 84, badge: 'Best Selling', bestSelling: true, colors: ['Black', 'Blue', 'Squad'], storage: ['Waterproof'], visualType: 'speaker' },
  { id: 'p-53', name: 'Anker Soundcore Liberty 4 NC', brand: 'Anker', category: 'sounds', subcategory: 'Earbuds', price: 7950, originalPrice: 9500, stock: 42, rating: 4.6, reviewCount: 119, badge: 'Customer Choice', colors: ['Velvet Black', 'Navy Blue', 'White'], storage: ['ANC 2.0'], visualType: 'earbuds' },
  { id: 'p-54', name: 'Samsung Q-Series Soundbar Q800D', brand: 'Samsung', category: 'sounds', subcategory: 'Soundbars', price: 54900, originalPrice: 62000, stock: 6, rating: 4.7, reviewCount: 21, badge: 'Official', colors: ['Titan Black'], storage: ['5.1.2ch Dolby'], visualType: 'soundbar' },

  // ACCESSORIES (8 products)
  { id: 'p-55', name: 'Anker Prime 20,000mAh 200W Power Bank', brand: 'Anker', category: 'accessories', subcategory: 'Power Banks', price: 12900, originalPrice: 14900, stock: 24, rating: 4.9, reviewCount: 73, badge: 'Top Selling', trending: true, colors: ['Space Black'], storage: ['200W PD'], visualType: 'powerbank' },
  { id: 'p-56', name: 'Anker Nano II 65W GaN Charger', brand: 'Anker', category: 'accessories', subcategory: 'Chargers', price: 3800, originalPrice: 4400, stock: 58, rating: 4.8, reviewCount: 164, badge: 'Best Selling', bestSelling: true, flashSale: true, colors: ['Black', 'White'], storage: ['65W USB-C'], visualType: 'charger' },
  { id: 'p-57', name: 'UGREEN Nexode 100W 4-Port GaN', brand: 'UGREEN', category: 'accessories', subcategory: 'Chargers', price: 5200, originalPrice: 6100, stock: 41, rating: 4.8, reviewCount: 92, badge: 'Customer Choice', colors: ['Space Gray'], storage: ['100W GaN'], visualType: 'charger' },
  { id: 'p-58', name: 'Apple 20W USB-C Power Adapter', brand: 'Apple', category: 'accessories', subcategory: 'Chargers', price: 2450, originalPrice: 2900, stock: 74, rating: 4.7, reviewCount: 211, badge: 'Official', colors: ['White'], storage: ['20W Original'], visualType: 'charger' },
  { id: 'p-59', name: 'Baseus Blade 100W Slim Power Bank', brand: 'Baseus', category: 'accessories', subcategory: 'Power Banks', price: 6900, originalPrice: 7900, stock: 33, rating: 4.7, reviewCount: 66, badge: 'Hot Product', colors: ['Cluster Black'], storage: ['20,000mAh'], visualType: 'powerbank' },
  { id: 'p-60', name: 'UGREEN 240W Braided USB-C Cable (2m)', brand: 'UGREEN', category: 'accessories', subcategory: 'Cables', price: 1150, originalPrice: 1450, stock: 85, rating: 4.8, reviewCount: 129, badge: 'Best Selling', colors: ['Midnight Gray'], storage: ['2 Meter'], visualType: 'cable' },
  { id: 'p-61', name: 'Apple MagSafe Silicone Case (iPhone 17)', brand: 'Apple', category: 'accessories', subcategory: 'Cases', price: 4950, originalPrice: 5600, stock: 37, rating: 4.6, reviewCount: 45, badge: 'Official', colors: ['Storm Blue', 'Black', 'Clay'], storage: ['17 Pro / Max'], visualType: 'case' },
  { id: 'p-62', name: 'Sapphire Anti-Reflective Glass Guard', brand: 'Baseus', category: 'accessories', subcategory: 'Screen Protectors', price: 950, originalPrice: 1250, stock: 120, rating: 4.5, reviewCount: 83, badge: 'New Arrival', colors: ['Clear HD'], storage: ['iPhone / Galaxy'], visualType: 'case' },

  // SMART TVs (4 products)
  { id: 'p-63', name: 'LG C4 55" 4K OLED Evo Smart TV', brand: 'LG', category: 'smart-tvs', subcategory: 'OLED TVs', price: 168000, originalPrice: 185000, stock: 5, rating: 4.9, reviewCount: 28, badge: 'Hot Product', featured: true, colors: ['Obsidian Frame'], storage: ['55 Inch'], visualType: 'tv' },
  { id: 'p-64', name: 'Samsung QN90D 65" Neo QLED 4K', brand: 'Samsung', category: 'smart-tvs', subcategory: 'QLED TVs', price: 215000, originalPrice: 238000, stock: 4, rating: 4.8, reviewCount: 17, badge: 'Limited Stock', preOrder: true, colors: ['Carbon Silver'], storage: ['65 Inch'], visualType: 'tv' },
  { id: 'p-65', name: 'Xiaomi TV A Pro 55" 4K Google TV', brand: 'Xiaomi', category: 'smart-tvs', subcategory: '4K Google TVs', price: 54900, originalPrice: 61500, stock: 13, rating: 4.6, reviewCount: 49, badge: 'Best Selling', colors: ['Metallic Gray'], storage: ['55 Inch'], visualType: 'tv' },
  { id: 'p-66', name: 'Apple TV 4K (128GB Wi-Fi + Ethernet)', brand: 'Apple', category: 'smart-tvs', subcategory: 'TV Boxes', price: 19500, originalPrice: 22000, stock: 21, rating: 4.8, reviewCount: 38, badge: 'Official', colors: ['Black'], storage: ['128GB'], visualType: 'tvbox' },

  // MONITORS (4 products)
  { id: 'p-67', name: 'LG UltraGear 27" QHD 240Hz OLED', brand: 'LG', category: 'monitors', subcategory: 'Gaming Monitors', price: 89500, originalPrice: 98000, stock: 8, rating: 4.9, reviewCount: 34, badge: 'Hot Product', trending: true, colors: ['Black'], storage: ['27" 240Hz'], visualType: 'monitor' },
  { id: 'p-68', name: 'Dell UltraSharp U3425WE 34" Curved', brand: 'Dell', category: 'monitors', subcategory: 'Ultrawide', price: 118000, originalPrice: 129000, stock: 6, rating: 4.9, reviewCount: 25, badge: 'Customer Choice', featured: true, colors: ['Platinum Silver'], storage: ['34" Thunderbolt'], visualType: 'monitor' },
  { id: 'p-69', name: 'ASUS ProArt PA279CRV 27" 4K IPS', brand: 'ASUS', category: 'monitors', subcategory: '4K Monitors', price: 62500, originalPrice: 68500, stock: 11, rating: 4.8, reviewCount: 30, badge: 'Official', colors: ['Black'], storage: ['27" 4K 96W PD'], visualType: 'monitor' },
  { id: 'p-70', name: 'Samsung Smart Monitor M8 32" 4K', brand: 'Samsung', category: 'monitors', subcategory: '4K Monitors', price: 68900, originalPrice: 76000, stock: 9, rating: 4.7, reviewCount: 41, badge: 'New Arrival', newArrival: true, colors: ['Warm White', 'Daylight Blue'], storage: ['32" UHD'], visualType: 'monitor' },

  // HOME APPLIANCES (2 more + 2 extra for 74 total -> crisp pagination!)
  { id: 'p-71', name: 'Xiaomi Smart Air Purifier 4 Pro', brand: 'Xiaomi', category: 'home-appliances', subcategory: 'Air Purifiers', price: 24900, originalPrice: 28500, stock: 16, rating: 4.8, reviewCount: 62, badge: 'Best Selling', colors: ['Matte White'], storage: ['60m² Coverage'], visualType: 'purifier' },
  { id: 'p-72', name: 'Philips 2000i Series Air Purifier', brand: 'Philips', category: 'home-appliances', subcategory: 'Air Purifiers', price: 32500, originalPrice: 36900, stock: 10, rating: 4.7, reviewCount: 27, badge: 'Official', colors: ['White'], storage: ['78m² Coverage'], visualType: 'purifier' },
  { id: 'p-73', name: 'Xiaomi Robot Vacuum S20+', brand: 'Xiaomi', category: 'home-appliances', subcategory: 'Robot Vacuums', price: 36900, originalPrice: 42000, stock: 9, rating: 4.7, reviewCount: 38, badge: 'New Arrival', newArrival: true, colors: ['White', 'Black'], storage: ['6000Pa Mop'], visualType: 'vacuum' },
  { id: 'p-74', name: 'Philips Hue White & Color Starter Kit', brand: 'Philips', category: 'home-appliances', subcategory: 'Smart Lighting', price: 18500, originalPrice: 21500, stock: 14, rating: 4.6, reviewCount: 22, badge: 'Online Exclusive', onlineExclusive: true, colors: ['Multi-Color E27'], storage: ['3 Bulbs + Bridge'], visualType: 'lighting' },
];

// Centralized reseller pricing margins by category (future DB-driven rule)
const RESELLER_DISCOUNT_BY_CATEGORY = {
  phones: 0.08,
  tablets: 0.09,
  laptops: 0.1,
  'smart-watches': 0.11,
  gadgets: 0.12,
  accessories: 0.2,
  sounds: 0.14,
  'smart-tvs': 0.09,
  'home-appliances': 0.15,
  monitors: 0.1,
};

function roundTo50(num) {
  return Math.round(num / 50) * 50;
}

export const PRODUCTS = RAW_PRODUCTS.map((item, idx) => {
  const discount = item.originalPrice > item.price
    ? Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100)
    : 0;
  const marginRate = RESELLER_DISCOUNT_BY_CATEGORY[item.category] ?? 0.1;
  const resellerPrice = roundTo50(item.price * (1 - marginRate));
  const categoryPhotos = PHOTO_CATEGORIES[item.category] || null;
  const image = categoryPhotos ? categoryPhotos[0] : '';
  const gallery = categoryPhotos
    ? [
        { type: 'photo', src: categoryPhotos[0], label: 'Studio View' },
        { type: 'vector', visualType: item.visualType, label: 'Finish Preview' },
        { type: 'photo', src: categoryPhotos[1], label: 'In Environment' },
      ]
    : [
        { type: 'vector', visualType: item.visualType, label: 'Front Profile' },
        { type: 'vector', visualType: item.visualType, label: 'Detail View' },
      ];

  const specFn = categorySpecTemplates[item.category] || categorySpecTemplates.gadgets;

  return {
    ...item,
    slug: slugify(item.name),
    sku: `TV-${item.category.slice(0, 3).toUpperCase()}-${String(101 + idx)}`,
    discount,
    resellerPrice,
    image,
    gallery,
    featured: Boolean(item.featured),
    trending: Boolean(item.trending),
    newArrival: Boolean(item.newArrival),
    bestSelling: Boolean(item.bestSelling),
    flashSale: Boolean(item.flashSale),
    hotDeal: Boolean(item.hotDeal || idx === 3),
    onlineExclusive: Boolean(item.onlineExclusive),
    preOrder: Boolean(item.preOrder),
    description: `${item.name} delivers flagship ${item.brand} engineering with verified hardware authenticity, crisp build tolerances, and dependable after-sales support across Bangladesh. Ideal for everyday retail buyers and wholesale resellers looking for consistent demand.`,
    specifications: specFn(item.brand, item.storage?.[0]),
    warranty: `${item.brand === 'Apple' ? '1 Year Official / International Warranty' : '1 Year Brand Warranty'} · 7-day replacement guarantee for manufacturing defects.`,
    reviews: [
      {
        id: `rev-${item.id}-1`,
        author: 'Tanmoy Sarker',
        rating: 5,
        date: 'December 12, 2026',
        comment: 'Genuine sealed box arrived in Dhaka the same evening. Checked serial number right away and everything matched.',
      },
      {
        id: `rev-${item.id}-2`,
        author: 'Nabila Rahman',
        rating: item.rating >= 4.7 ? 5 : 4,
        date: 'November 28, 2026',
        comment: `Solid build quality and fast service. Pricing was better than most local showrooms for the ${item.storage?.[0] || 'standard'} configuration.`,
      },
    ],
  };
});
