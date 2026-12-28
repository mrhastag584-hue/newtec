import { HERO_SLIDES, ANNOUNCEMENTS, TECH_BLOGS } from './banners.js';

export const SEED_REVIEWS = [
  {
    id: 'rev-1',
    productId: 'p-2',
    productName: 'Apple iPhone 17 Pro',
    customerId: 'user-customer-1',
    customerName: 'Nusrat Jahan',
    rating: 5,
    title: 'Genuine sealed unit, fast delivery',
    comment: 'Arrived inside Dhaka within 18 hours. IMEI verified cleanly and the camera walk performance is unreal.',
    date: '2026-12-21',
    status: 'Approved',
    reported: false,
  },
  {
    id: 'rev-2',
    productId: 'p-46',
    productName: 'Sony WH-1000XM5 Wireless Headphones',
    customerId: 'user-customer-1',
    customerName: 'Nusrat Jahan',
    rating: 5,
    title: 'Best ANC for commuting',
    comment: 'Multipoint switching between my MacBook and phone works smoothly every time.',
    date: '2026-12-12',
    status: 'Approved',
    reported: false,
  },
  {
    id: 'rev-3',
    productId: 'p-4',
    productName: 'Samsung Galaxy S25 Ultra',
    customerId: 'cust-2',
    customerName: 'Rafiqul Islam',
    rating: 4,
    title: 'Great display, charger not in box',
    comment: 'Phone feels super responsive and S Pen is accurate. Wish the 45W adapter was bundled.',
    date: '2026-12-19',
    status: 'Pending',
    reported: false,
  },
  {
    id: 'rev-4',
    productId: 'p-68',
    productName: 'Dell UltraSharp U3425WE 34" Curved',
    customerId: 'cust-3',
    customerName: 'Maliha Chowdhury',
    rating: 5,
    title: 'Studio-grade color right out of the box',
    comment: 'Single-cable Thunderbolt dock keeps my desk spotless. Worth every taka.',
    date: '2026-12-17',
    status: 'Approved',
    reported: false,
  },
  {
    id: 'rev-5',
    productId: 'p-56',
    productName: 'Anker Nano II 65W GaN Charger',
    customerId: 'cust-4',
    customerName: 'Imran Hossain',
    rating: 2,
    title: 'Suspicious spam link comment',
    comment: 'Check cheap-chargers-example.invalid for discounts!!!',
    date: '2026-12-22',
    status: 'Pending',
    reported: true,
    reportReason: 'Promotional spam',
  },
];

export const SEED_DELIVERY_CONFIG = {
  freeShippingThreshold: 5000,
  zones: [
    { id: 'zone-dhaka', name: 'Inside Dhaka City', charge: 60, eta: 'Same-day / 24h', active: true },
    { id: 'zone-sub', name: 'Dhaka Sub-urban (Gazipur, Savar, Narayanganj)', charge: 100, eta: '24–48h', active: true },
    { id: 'zone-outside', name: 'Outside Dhaka (64 Districts)', charge: 120, eta: '48–72h', active: true },
  ],
  methods: [
    { id: 'm-express', name: 'Express Dhaka Courier', eta: 'Same-day / 24h', charge: 60, active: true },
    { id: 'm-nationwide', name: 'Nationwide Insured Courier', eta: '48–72h', charge: 120, active: true },
    { id: 'm-pickup', name: 'Banani HQ Showroom Pickup', eta: 'Ready in 2h', charge: 0, active: true },
  ],
};

export const SEED_COURIERS = [
  { id: 'cur-pathao', name: 'Pathao Courier', phone: '09678-100800', coverage: 'Dhaka & Major Cities', status: 'Active', manualNote: 'Book parcel manually via merchant portal and paste tracking ID.' },
  { id: 'cur-steadfast', name: 'Steadfast Courier', phone: '09678-045045', coverage: 'All 64 Districts', status: 'Active', manualNote: 'Preferred for COD outside Dhaka.' },
  { id: 'cur-redx', name: 'RedX Logistics', phone: '09610-007339', coverage: 'Nationwide', status: 'Active', manualNote: 'Insured electronics dispatch option.' },
  { id: 'cur-sundarban', name: 'Sundarban Courier', phone: '09612-003003', coverage: 'District Hubs', status: 'Inactive', manualNote: 'Backup option for bulky TVs/monitors.' },
];

export const SEED_PAYMENTS = [
  { id: 'PAY-501', orderId: 'TV-2026-1048', customerName: 'Nusrat Jahan', method: 'bKash', amount: 156900, status: 'Success', date: '2026-12-20', ref: 'BKX992014' },
  { id: 'PAY-502', orderId: 'TV-2026-1042', customerName: 'Nusrat Jahan', method: 'Card Payment', amount: 42300, status: 'Success', date: '2026-12-08', ref: 'SSL771203' },
  { id: 'PAY-503', orderId: 'RS-2026-884', customerName: 'Mahmudul Hasan (Reseller)', method: 'Cash on Delivery', amount: 132000, status: 'Pending', date: '2026-12-21', ref: 'COD-PENDING' },
  { id: 'PAY-504', orderId: 'RS-2026-879', customerName: 'Jannatul Ferdous (Reseller)', method: 'bKash', amount: 37500, status: 'Success', date: '2026-12-16', ref: 'BKX881192' },
  { id: 'PAY-505', orderId: 'TV-2026-1039', customerName: 'Rafiqul Islam', method: 'Cash on Delivery', amount: 85020, status: 'Pending', date: '2026-12-19', ref: 'COD-PENDING' },
  { id: 'PAY-506', orderId: 'TV-2026-1035', customerName: 'Maliha Chowdhury', method: 'Card Payment', amount: 118000, status: 'Success', date: '2026-12-15', ref: 'SSL665109' },
  { id: 'PAY-507', orderId: 'TV-2026-1029', customerName: 'Imran Hossain', method: 'Nagad', amount: 3800, status: 'Failed', date: '2026-12-11', ref: 'NGD-TIMEOUT' },
];

export const SEED_REFUNDS = [
  { id: 'RFD-201', orderId: 'TV-2026-1022', customerName: 'Sadia Afrin', amount: 12900, reason: 'Defective charging dock replacement', status: 'Refund Processing', requestedAt: '2026-12-19' },
  { id: 'RFD-202', orderId: 'TV-2026-1014', customerName: 'Imran Hossain', amount: 3800, reason: 'Duplicate order cancelled before dispatch', status: 'Refunded', requestedAt: '2026-12-09' },
];

export const SEED_COMPLAINTS = [
  {
    id: 'CMP-301',
    source: 'reseller',
    senderId: 'user-reseller-1',
    senderName: 'Tanvir Ahmed (Apex Gadget Point)',
    orderId: 'RS-2026-884',
    subject: 'Priority dispatch request for MacBook Air M4',
    message: 'Customer needs delivery before Thursday event. Please share courier tracking once handed over.',
    status: 'Open',
    date: '2026-12-22',
    priority: 'High',
  },
  {
    id: 'CMP-302',
    source: 'customer',
    senderId: 'cust-2',
    senderName: 'Rafiqul Islam',
    orderId: 'TV-2026-1039',
    subject: 'Delivery timing confirmation',
    message: 'Please call 30 minutes before arriving at Zindabazar showroom.',
    status: 'In Progress',
    date: '2026-12-21',
    priority: 'Normal',
  },
  {
    id: 'CMP-303',
    source: 'reseller',
    senderId: 'res-3',
    senderName: 'Kamrul Nahar (TechLink Sylhet)',
    orderId: 'RS-2026-862',
    subject: 'Invoice branding question',
    message: 'Can wholesale packing slips exclude TechVault retail price tags?',
    status: 'Resolved',
    date: '2026-12-14',
    priority: 'Low',
  },
];

export const SEED_SITE_SETTINGS = {
  storeName: 'TechVault Electronics',
  tagline: 'Verified Flagship Gadgets & Wholesale Reseller Platform',
  hotline: '09638-224466',
  supportEmail: 'support@techvault.com.bd',
  address: 'TechVault HQ, Banani Road 11, Dhaka 1213',
  whatsappNumber: 'WHATSAPP_PHONE_NUMBER',
  whatsappDefaultMessage: 'Hello TechVault! I need help with a product or order.',
  maintenanceMode: false,
  maintenanceTitle: 'Scheduled System Upgrade in Progress',
  maintenanceMessage:
    'We are upgrading our catalog and checkout experience to serve you faster. Please check back shortly or message us on WhatsApp for urgent orders.',
  announcement: ANNOUNCEMENTS[0],
  promoBannerText: 'Free express delivery inside Dhaka on orders above ৳5,000 · 0% EMI available',
  heroSlides: HERO_SLIDES,
  blogs: TECH_BLOGS,
  policies: {
    terms: 'All orders are subject to stock availability and IMEI verification. Prices are listed in BDT including standard packaging.',
    privacy: 'Customer names, phone numbers, and shipping addresses are used solely to fulfill orders, warranty claims, and delivery updates.',
    returns: 'Eligible sealed or defective electronics may be requested for replacement or refund within 7 days of delivery with invoice.',
    shipping: 'Same-day express courier operates inside Dhaka City for orders placed before 2:00 PM. Nationwide delivery takes 48–72 hours.',
    faq: 'Q: Are products official? A: Every listing clearly states its warranty coverage.\nQ: How does Reseller pricing work? A: Verified resellers access wholesale costs and keep the margin.',
  },
  notificationsConfig: {
    orderPlacedEmail: true,
    lowStockAlert: true,
    resellerApplicationAlert: true,
    dailyDigest: false,
  },
};

export const SEED_NOTIFICATIONS = [
  { id: 'ntf-1', title: 'New reseller application pending', message: 'ByteZone Bogura (Ariful Rahman) is awaiting review.', time: '2 hours ago', read: false, type: 'reseller' },
  { id: 'ntf-2', title: 'Reported review requires moderation', message: 'Spam comment flagged on Anker Nano II 65W GaN Charger.', time: '4 hours ago', read: false, type: 'review' },
  { id: 'ntf-3', title: 'Refund request processing', message: 'RFD-201 (৳12,900) for Sadia Afrin needs final settlement.', time: 'Yesterday', read: false, type: 'finance' },
  { id: 'ntf-4', title: 'Order TV-2026-1048 dispatched', message: 'Tracking ID TRK-TV-261048 assigned to Pathao Courier.', time: 'Dec 21', read: true, type: 'order' },
];

export const SEED_ACTIVITY_LOGS = [
  { id: 'log-1', actor: 'Farhana Karim', role: 'admin', action: 'Updated Order Tracking', target: 'TV-2026-1048 → Shipped', timestamp: '2026-12-21 09:10' },
  { id: 'log-2', actor: 'Farhana Karim', role: 'admin', action: 'Settled Reseller Payout', target: 'TXN-9021 (৳5,000)', timestamp: '2026-12-19 16:40' },
  { id: 'log-3', actor: 'System', role: 'system', action: 'Flagged Review', target: 'rev-5 (Spam link detected)', timestamp: '2026-12-22 11:05' },
  { id: 'log-4', actor: 'Tanvir Ahmed', role: 'reseller', action: 'Created Reseller Order', target: 'RS-2026-884 (৳132,000)', timestamp: '2026-12-21 14:22' },
];

export const SEED_LOGIN_HISTORY = [
  { id: 'lgn-1', user: 'Farhana Karim', email: 'admin@techvault.demo', role: 'admin', device: 'Chrome · macOS', ip: '103.112.44.10 (Demo)', timestamp: '2026-12-25 09:12', status: 'Success' },
  { id: 'lgn-2', user: 'Tanvir Ahmed', email: 'reseller@techvault.demo', role: 'reseller', device: 'Safari · iPhone', ip: '103.98.12.71 (Demo)', timestamp: '2026-12-24 20:41', status: 'Success' },
  { id: 'lgn-3', user: 'Nusrat Jahan', email: 'customer@techvault.demo', role: 'customer', device: 'Chrome · Windows', ip: '118.179.22.14 (Demo)', timestamp: '2026-12-24 14:05', status: 'Success' },
];

export const SALES_REPORT_SERIES = {
  daily: [
    { label: 'Mon', retail: 118000, reseller: 64000, orders: 14 },
    { label: 'Tue', retail: 146000, reseller: 89000, orders: 18 },
    { label: 'Wed', retail: 132000, reseller: 75000, orders: 15 },
    { label: 'Thu', retail: 184000, reseller: 121000, orders: 22 },
    { label: 'Fri', retail: 245000, reseller: 156000, orders: 29 },
    { label: 'Sat', retail: 212000, reseller: 138000, orders: 24 },
    { label: 'Sun', retail: 174000, reseller: 98000, orders: 19 },
  ],
  weekly: [
    { label: 'Wk 1', retail: 710000, reseller: 420000, orders: 68 },
    { label: 'Wk 2', retail: 825000, reseller: 495000, orders: 79 },
    { label: 'Wk 3', retail: 790000, reseller: 460000, orders: 74 },
    { label: 'Wk 4', retail: 965000, reseller: 585000, orders: 92 },
  ],
  monthly: [
    { label: 'Jul', retail: 1420000, reseller: 680000, orders: 128 },
    { label: 'Aug', retail: 1680000, reseller: 820000, orders: 146 },
    { label: 'Sep', retail: 1890000, reseller: 940000, orders: 164 },
    { label: 'Oct', retail: 2240000, reseller: 1180000, orders: 191 },
    { label: 'Nov', retail: 2790000, reseller: 1520000, orders: 235 },
    { label: 'Dec', retail: 3180000, reseller: 1860000, orders: 274 },
  ],
  yearly: [
    { label: '2023', retail: 14200000, reseller: 6900000, orders: 1120 },
    { label: '2024', retail: 19800000, reseller: 10500000, orders: 1584 },
    { label: '2025', retail: 25400000, reseller: 14100000, orders: 2040 },
    { label: '2026', retail: 31200000, reseller: 18200000, orders: 2498 },
  ],
};
