export type AppView =
  | 'floor'
  | 'order'
  | 'kitchen'
  | 'door'
  | 'delivery'
  | 'drawer';

export type DiningZone = string;

export type TableStatus =
  | 'open'
  | 'seated'
  | 'ordered'
  | 'ready'
  | 'bill_requested';

export type CourseType = 'Drinks' | 'Starters' | 'Mains' | 'Desserts';

export type MenuCategory = string;

export type TicketStatus =
  | 'queued'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed';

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
  /** Set on the parts of a combo: the combo line they belong to. */
  parentLineId?: string | null;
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
  stationCode?: string | null;
  itemStatus?: string;
  isAllergy?: boolean;
  voidType?: string | null;
  wasteOutcome?: string | null;
  version?: number;
}

export interface KitchenStationInfo {
  id: string;
  code: string;
  name: string;
  warnMinutes: number;
  criticalMinutes: number;
  isActive: boolean;
}

export interface KitchenHistoryEntry {
  ticketId: string;
  ticketNo: number;
  stationCode: string;
  orderId: string;
  orderNo: string;
  orderType: string;
  where: string;
  items: string;
  cancelledItems: number;
  priority: number;
  createdAt: string;
  bumpedAt: string;
  prepSeconds: number;
  orderOpen: boolean;
}

export interface KitchenTicket {
  id: string;
  ticketNumber: string;
  orderId?: string;
  orderNo?: string;
  stationCode?: string;
  ticketType?: string;
  orderType?: string;
  priority?: number;
  warnMinutes?: number;
  criticalMinutes?: number;
  elapsedSeconds?: number;
  isModified?: boolean;
  isSyntheticPass?: boolean;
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
  shape?: 'square' | 'round' | 'rect';
  /** Place in the room, in percent of the back office's floor plan; empty until arranged. */
  layoutX?: number | null;
  layoutY?: number | null;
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
  orderType?: string;
  pickupName?: string | null;
  customerName?: string | null;
  tableId: string | null;
  tableCode: string | null;
  orderStatus: string;
  kitchenStatus: string;
  paymentStatus: string;
  items: OrderLineItem[];
  totals: OrderTotalsSummary;
}

export interface BillSummary {
  id: string;
  orderId: string;
  billNo: string;
  splitIndex: number;
  splitCount: number;
  status: string;
  subtotal: number;
  discountTotal: number;
  serviceChargeTotal: number;
  taxTotal: number;
  deliveryFee: number;
  total: number;
  paidTotal: number;
  balance: number;
  currency: string;
  printedCount?: number;
  receiptNo?: string | null;
}

export interface BillDocumentLine {
  nameEn: string;
  nameKm?: string | null;
  variant?: string | null;
  modifiers: string[];
  note?: string | null;
  quantity: number;
  amountGross: number;
  amountDiscount: number;
  amountNet: number;
  parts: string[];
}

export interface BillDocumentSummary {
  kind: 'Bill' | 'Receipt';
  copyLabel: string | null;
  restaurant: {
    nameEn: string;
    nameKm?: string | null;
    legalName?: string | null;
    taxId?: string | null;
  };
  branch: {
    nameEn: string;
    nameKm?: string | null;
    address?: string | null;
    phone?: string | null;
  };
  order: {
    orderNo: string;
    orderType: string;
    table?: string | null;
    pickupName?: string | null;
    guests?: number | null;
    server?: string | null;
    openedAt?: string | null;
  };
  bill: {
    billNo: string;
    split?: string | null;
    businessDate: string;
    status: string;
    printedCount: number;
  };
  receipt: {
    receiptNo: string;
    issuedAt?: string | null;
  } | null;
  lines: BillDocumentLine[];
  charges: {
    type: string;
    name: string;
    rate?: number | null;
    amount: number;
  }[];
  totals: {
    gross: number;
    discount: number;
    subtotal: number;
    serviceCharge: number;
    tax: number;
    deliveryFee: number;
    rounding: number;
    total: number;
    paid: number;
    refunded: number;
    balance: number;
    currency: string;
  };
  khrRate?: number | null;
  payments: {
    method: string;
    currency: string;
    tendered: number;
    applied: number;
    change: number;
    changeCurrency: string;
    cardLast4?: string | null;
    reference?: string | null;
    at?: string | null;
  }[];
  printedAt?: string | null;
  printedBy?: string | null;
}

export interface PaymentResultSummary {
  paymentId: string;
  status: string;
  method: string;
  currency: string;
  amountTendered: number;
  amountApplied: number;
  amountBase: number;
  receiptNo?: string | null;
  change?: { currency: string; amount: string | number } | null;
  billStatus?: string;
  billBalance?: number;
}

export interface ReservationCard {
  id: string;
  guestName: string;
  phone: string | null;
  reservedAt: string;
  partySize: number;
  status: string;
  notes: string | null;
  tableIds: string[];
}

export interface WaitingParty {
  id: string;
  name: string;
  size: number;
  phone: string | null;
  quotedMinutes: number | null;
  waitedMinutes: number;
  status: string;
}

export interface DeliveryCard {
  id: string;
  orderId: string;
  orderNo: string;
  status:
    | 'PendingAssignment'
    | 'Assigned'
    | 'OutForDelivery'
    | 'Delivered'
    | 'Failed'
    | 'Cancelled';
  customerName: string | null;
  phone: string;
  address: string;
  landmark: string | null;
  latitude: string | null;
  longitude: string | null;
  riderName: string | null;
  scheduledAt: string | null;
  outAt: string | null;
  failureReason: string | null;
  recipientName: string | null;
  orderTotal: number;
  amountDue: number;
  kitchenStatus: string;
}

export interface RiderOption {
  id: string;
  name: string;
  active: number;
}

export interface CashMovementLine {
  id: string;
  kind: 'PaidIn' | 'PaidOut' | 'Drop';
  currency: string;
  amount: number;
  reason: string;
  createdAt: string;
}

export interface CashierSessionSummary {
  id: string;
  userId: string;
  businessDate: string;
  status: string;
  openedAt: string;
  closedAt?: string | null;
  userName?: string | null;
  floats: Record<string, number>;
  movements: CashMovementLine[];
  results?: {
    currency: string;
    expected: string | number;
    counted: string | number;
    variance: string | number;
  }[] | null;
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
