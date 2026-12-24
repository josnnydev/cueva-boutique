export type AdminUser = {
  id: string;
  email: string;
  fullName: string | null;
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
};

export type ProductImage = {
  id: string;
  path: string;
  thumbPath: string | null;
  url: string | null;
  thumbUrl: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  isPrimary: boolean;
  sortOrder: number;
};

export type Product = {
  id: string;
  slug: string;
  anchor: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  price: number;
  compareAtPrice: number | null;
  baseDiscount: number;
  badge: string | null;
  sku: string | null;
  isActive: boolean;
  offerEligible: boolean;
  sortOrder: number;
  stockQuantity: number;
  colors: string[];
  microphoneOption: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  category: { id: string; slug: string; name: string } | null;
  images: ProductImage[];
  image: ProductImage | null;
  createdAt: string;
  updatedAt: string;
};

export type ProductInput = {
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  categoryId: string;
  badge: string;
  sku: string;
  isActive: boolean;
  offerEligible: boolean;
  baseDiscount: number;
  sortOrder: number;
  stockQuantity: number;
  colors: string[];
  microphoneOption: boolean;
  seoTitle: string;
  seoDescription: string;
};

export type Stats = {
  products: {
    total: number;
    active: number;
    inactive: number;
    withoutImage: number;
    updatedLast7Days: number;
    stock99: Array<{ id: string; name: string; slug: string; isActive: boolean }>;
  };
  categories: Array<{ id: string; slug: string; name: string; count: number }>;
  prices: {
    catalogValue: number;
    averagePrice: number;
    min: number;
    max: number;
  };
  offers: { withDiscount: number; eligible: number };
  storage: { images: number; bytes: number };
  lastRelease: { version: string; notes: string | null; released_at: string } | null;
  recentActivity: ActivityItem[];
};

export type ActivityItem = {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  actor_email: string | null;
  diff?: unknown;
  created_at: string;
};

export type StoreSettings = {
  name: string;
  whatsapp: string;
  generalLink: string;
  instagramHandle: string;
  instagramUrl: string;
  locale: string;
  currency: string;
  currencySymbol: string;
};

export type DailyOffersSettings = {
  enabled: boolean;
  count: number;
  step: number;
  highDiscount: number;
  highCount: number;
  lowDiscount: number;
  startDate: string;
  seed: number;
};

export type SiteSettings = {
  version: string;
  updatedAt: string;
};

export type ShippingZone = {
  name: string;
  cost: number | null;
  time: string;
};

export type ShippingSettings = {
  zones: ShippingZone[];
};

export type WarrantySettings = {
  claimHours: number;
};

export type Testimonial = {
  name: string;
  product: string;
  text: string;
};

export type Settings = {
  store: StoreSettings;
  dailyOffers: DailyOffersSettings;
  site: SiteSettings;
  build: { lastTriggeredAt?: string; lastTriggeredBy?: string };
  shipping: ShippingSettings;
  warranty: WarrantySettings;
  testimonials: Testimonial[];
};

export type Release = {
  id: number;
  version: string;
  notes: string | null;
  released_at: string;
  deployed_at: string | null;
};

export type VisitReferrerKey =
  | "instagram"
  | "facebook"
  | "whatsapp"
  | "google"
  | "directo"
  | "otros";

export type VisitStats = {
  days: number;
  totals: {
    today: number;
    last7: number;
    last30: number;
    uniqueToday: number;
    unique7: number;
    unique30: number;
  };
  daily: Array<{
    date: string;
    label: string;
    visits: number;
    unique: number;
  }>;
  topPages: Array<{ page: string; label: string; visits: number }>;
  referrers: Array<{
    key: VisitReferrerKey;
    label: string;
    visits: number;
    share: number;
  }>;
  windowTotal: number;
  generatedAt: string;
};

// ----------------------------------------------------------------------------
// Pedidos y Puntos Cueva
// ----------------------------------------------------------------------------
export type PedidoEstado = "nuevo" | "entregado" | "cancelado";

export type PedidoItem = {
  id: string;
  name: string;
  quantity: number;
  color?: string | null;
  microphone?: boolean | null;
  basePrice: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
};

export type Pedido = {
  id: string;
  createdAt: string;
  nombre: string;
  telefono: string;
  items: PedidoItem[];
  total: number;
  descuento: number;
  puntosCanjeados: number;
  puntosGanados: number;
  estado: PedidoEstado;
  origen: string;
};

export type PedidosResponse = {
  items: Pedido[];
  total: number;
  page: number;
  limit: number;
};

export type PuntosCliente = {
  telefono: string;
  nombre: string | null;
  saldo: number;
  disponible: number;
  reservado: number;
  pendientes: number;
  pedidos: number;
  proximoVencimiento: string | null;
  faltaParaCanje: number;
  puedeCanjear: boolean;
};

export type PuntosMovimiento = {
  id: string;
  createdAt: string;
  tipo: "ganado" | "canjeado" | "ajuste" | "expirado";
  puntos: number;
  pedidoId: string | null;
  nota: string | null;
  expiraAt: string | null;
  restante: number | null;
};

export type PuntosPedido = {
  id: string;
  createdAt: string;
  total: number;
  descuento: number;
  puntosCanjeados: number;
  puntosGanados: number;
  estado: PedidoEstado;
};

export type PuntosClienteResumen = {
  telefono: string;
  nombre: string | null;
  saldo: number;
  createdAt: string;
  updatedAt: string;
};

export type PuntosAdminResponse = {
  cliente?: PuntosCliente;
  movimientos?: PuntosMovimiento[];
  pedidos?: PuntosPedido[];
  clientes?: PuntosClienteResumen[];
};
