export type AppView = 'floor' | 'order' | 'kitchen';

export type DiningZone = string;

export type TableStatus =
  | 'open'
  | 'seated'
  | 'ordered'
  | 'ready'
  | 'bill_requested';

export type CourseType = 'Drinks' | 'Starters' | 'Mains' | 'Desserts';

export type MenuCategory = string;

export type TicketStatus = 'queued' | 'preparing' | 'ready' | 'served';

export interface WaiterStaff {
  id: string;
  username: string;
  name: string;
  role: string;
  roles?: string[];
  permissions?: string[];
  branchId?: string;
  branchName?: string;
  businessDate?: string;
  restaurantName?: string;
  preferredLanguage?: 'en' | 'km';
  section: DiningZone;
  pin: string;
  initials: string;
}

export interface ModifierOption {
  id: string;
  label: string;
  labelKm?: string;
  priceDelta: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  nameKm?: string;
  required: boolean;
  multiSelect: boolean;
  minSelect?: number;
  maxSelect?: number;
  options: ModifierOption[];
}

export interface MenuVariantOption {
  id: string;
  name: string;
  nameKm?: string;
  price: number;
  regularPrice?: number;
  priceList?: string;
}

export interface MenuItem {
  id: string;
  variantId?: string;
  variants?: MenuVariantOption[];
  sku: string;
  name: string;
  nameKm?: string;
  category: MenuCategory;
  categoryKm?: string;
  categoryId?: string;
  stationCode?: string | null;
  defaultCourse: CourseType;
  price: number;
  regularPrice?: number;
  priceList?: string;
  prepMinutes: number;
  description: string;
  dietary?: string;
  available: boolean;
  unavailableReason?: string | null;
  imageUrl?: string;
  modifierGroups?: ModifierGroup[];
}

export interface OrderLineItem {
  lineId: string;
  menuItemId: string;
  variantId?: string;
  variantName?: string;
  name: string;
  unitPrice: number;
  quantity: number;
  course: CourseType;
  seatNumber: number;
  selectedModifiers: ModifierOption[];
  notes: string;
  holdCourse: boolean;
  itemStatus?: string;
}

export interface KitchenTicket {
  id: string;
  ticketNumber: string;
  orderId?: string;
  orderNo?: string;
  stationCode?: string;
  tableId: string;
  tableNumber: string;
  waiterName: string;
  firedAt: string;
  elapsedMinutes: number;
  status: TicketStatus;
  items: OrderLineItem[];
  subtotal: number;
}

export interface DiningTable {
  id: string;
  number: string;
  zone: DiningZone;
  diningAreaId?: string;
  capacity: number;
  guests: number;
  status: TableStatus;
  rawServiceState?: string;
  isOutOfService?: boolean;
  outOfServiceReason?: string | null;
  openOrderId?: string | null;
  openOrderTotal?: number | null;
  version?: number;
  assignedWaiterId: string | null;
  seatedAt: string | null;
  draftItems: OrderLineItem[];
}

export interface OrderTotalsSummary {
  gross: number;
  discountTotal: number;
  subtotal: number;
  serviceCharge: number;
  tax: number;
  grandTotal: number;
  paid: number;
  balance: number;
  currency: string;
}

export interface LiveOrderSummary {
  id: string;
  orderNo: string;
  version: number;
  tableId: string | null;
  tableCode: string | null;
  orderStatus: string;
  kitchenStatus: string;
  paymentStatus: string;
  items: OrderLineItem[];
  totals: OrderTotalsSummary;
}

export interface RmsApiConfig {
  baseUrl: string;
  wsOrigin: string;
  webAppUrl: string;
  loginEndpoint: string;
  pinLoginEndpoint: string;
  meEndpoint: string;
  diningAreasEndpoint: string;
  tablesEndpoint: string;
  seatTableEndpoint: string;
  tableStateEndpoint: string;
  menuEndpoint: string;
  ordersEndpoint: string;
  orderItemsEndpoint: string;
  sendOrderEndpoint: string;
  serveOrderEndpoint: string;
  kitchenStationsEndpoint: string;
  ticketStatusEndpoint: string;
  taxRatePercent: number;
  serviceChargePercent: number;
  currencySymbol: string;
  pollIntervalSeconds: number;
}
