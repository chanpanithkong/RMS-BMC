import { getActiveLang } from '../lib/i18n';
import {
  BillDocumentSummary,
  BillSummary,
  CashierSessionSummary,
  CashMovementLine,
  CourseType,
  DeliveryCard,
  DiningTable,
  KitchenHistoryEntry,
  KitchenStationInfo,
  KitchenTicket,
  LiveOrderSummary,
  MenuItem,
  MenuVariantOption,
  OrderLineItem,
  PaymentResultSummary,
  ReservationCard,
  RiderOption,
  RmsApiConfig,
  TableStatus,
  TicketStatus,
  WaiterStaff,
  WaitingParty,
} from '../types/pos';

export class RmsApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RawMeOut {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  preferred_language: string;
  roles: { id: string; code: string; name: string }[];
  permissions: string[];
  branches: { id: string; code: string; name_en: string; name_km: string | null }[];
  current_branch: { id: string; code: string; name_en: string; name_km: string | null };
  business_date: string;
  restaurant?: { name_en?: string; name_km?: string };
}

interface RawAreaOut {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

interface RawTableOut {
  id: string;
  dining_area_id: string;
  table_code: string;
  capacity: number;
  shape: 'square' | 'round' | 'rect';
  layout_x: string | number | null;
  layout_y: string | number | null;
  service_state: string;
  is_out_of_service: boolean;
  out_of_service_reason: string | null;
  guest_count: number;
  server_user_id: string | null;
  seated_at: string | null;
  version: number;
  open_order_id: string | null;
  open_order_total: string | number | null;
}

interface RawMenuFeed {
  categories: {
    id: string;
    name_en: string;
    name_km: string | null;
    sort_order: number;
    is_active: boolean;
  }[];
  items: {
    id: string;
    code: string;
    name_en: string;
    name_km: string | null;
    description: string | null;
    category_id: string;
    category_name_en: string;
    item_type: string;
    station_code: string | null;
    image_url: string | null;
    is_active: boolean;
    available: boolean;
    unavailable_reason: string | null;
    variants: {
      id: string;
      name_en: string;
      name_km?: string | null;
      price: string | number | null;
      regular_price?: string | number | null;
      price_list?: string | null;
      is_active: boolean;
    }[];
    modifier_groups: {
      id: string;
      name_en: string;
      name_km?: string | null;
      min_select: number;
      max_select: number;
      is_active: boolean;
      modifiers: {
        id: string;
        name_en: string;
        name_km?: string | null;
        price_delta: string | number;
        is_active: boolean;
      }[];
    }[];
  }[];
}

interface RawOrderOut {
  id: string;
  order_no: string;
  business_date?: string;
  version: number;
  order_type: string;
  order_status: string;
  kitchen_status: string;
  payment_status: string;
  table_id: string | null;
  table_code: string | null;
  pickup_name?: string | null;
  customer_name?: string | null;
  server_user_id: string;
  items: {
    id: string;
    menu_item_id: string;
    variant_id: string;
    item_name_en_snapshot: string;
    variant_name_snapshot: string;
    unit_price_snapshot: string | number;
    modifiers_total: string | number;
    quantity: string | number;
    seat_no: number | null;
    parent_item_id?: string | null;
    note: string | null;
    station_code: string | null;
    item_status: string;
    modifiers: {
      modifier_id: string;
      name_snapshot: string;
      price_delta_snapshot: string | number;
    }[];
  }[];
  totals: {
    gross: string | number;
    discount_total: string | number;
    subtotal: string | number;
    service_charge: string | number;
    tax: string | number;
    grand_total: string | number;
    paid: string | number;
    balance: string | number;
    currency: string;
  };
}

interface RawStationOut {
  id: string;
  code: string;
  name: string;
  warn_minutes?: number;
  critical_minutes?: number;
  is_active: boolean;
}

interface RawTicketHistoryOut {
  ticket_id: string;
  ticket_no: number;
  station_code: string;
  order_id: string;
  order_no: string;
  order_type: string;
  where: string | null;
  items: string;
  cancelled_items: number;
  priority: number;
  created_at: string;
  bumped_at: string;
  prep_seconds: number;
  order_open: boolean;
}

interface RawTicketOut {
  ticket_id: string;
  ticket_no: number;
  ticket_type: string;
  station_code: string;
  priority: number;
  order_id: string;
  order_no: string;
  order_type: string;
  table_code: string | null;
  pickup_name: string | null;
  server_user_id: string;
  created_at: string;
  age_seconds: number;
  items: {
    order_item_id: string;
    name_en: string;
    name_km?: string | null;
    variant: string;
    quantity: string | number;
    modifiers: string[];
    note: string | null;
    is_allergy?: boolean;
    status: string;
    version: number;
    void_type?: string | null;
    waste_outcome?: string | null;
  }[];
}

interface RawBillOut {
  id: string;
  order_id: string;
  bill_no: string;
  split_index: number;
  split_count: number;
  status: string;
  subtotal: string | number;
  discount_total: string | number;
  service_charge_total: string | number;
  tax_total: string | number;
  delivery_fee?: string | number;
  total: string | number;
  paid_total: string | number;
  balance: string | number;
  currency: string;
  printed_count?: number;
  receipt_no?: string | null;
}

interface RawPaymentOut {
  payment_id: string;
  status: string;
  method: string;
  currency: string;
  amount_tendered: string | number;
  amount_applied: string | number;
  amount_base: string | number;
  receipt_no?: string | null;
  change?: { currency: string; amount: string | number } | null;
  bill?: { bill_no?: string; total?: string | number; paid?: string | number; balance?: string | number; status?: string };
}

interface RawSessionOut {
  id: string;
  user_id: string;
  business_date: string;
  status: string;
  opened_at: string;
  closed_at: string | null;
  user_name?: string | null;
  floats: Record<string, string | number>;
  movements?: {
    id: string;
    kind: CashMovementLine['kind'];
    currency: string;
    amount: string | number;
    reason: string;
    created_at: string;
  }[];
  results?: { currency: string; expected: string | number; counted: string | number; variance: string | number }[] | null;
}

interface RawDeliveryOut {
  id: string;
  order_id: string;
  order_no: string;
  status: DeliveryCard['status'];
  customer_name: string | null;
  phone: string;
  address: string;
  landmark: string | null;
  latitude: string | null;
  longitude: string | null;
  rider_name: string | null;
  scheduled_at: string | null;
  out_at: string | null;
  failure_reason: string | null;
  recipient_name: string | null;
  order_total: string | number;
  amount_due: string | number;
  kitchen_status: string;
}

function mapDelivery(d: RawDeliveryOut): DeliveryCard {
  return {
    id: d.id,
    orderId: d.order_id,
    orderNo: d.order_no,
    status: d.status,
    customerName: d.customer_name,
    phone: d.phone,
    address: d.address,
    landmark: d.landmark,
    latitude: d.latitude,
    longitude: d.longitude,
    riderName: d.rider_name,
    scheduledAt: d.scheduled_at,
    outAt: d.out_at,
    failureReason: d.failure_reason,
    recipientName: d.recipient_name,
    orderTotal: toNum(d.order_total),
    amountDue: toNum(d.amount_due),
    kitchenStatus: d.kitchen_status,
  };
}

function resolveMediaUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Route local backend media through Next.js /api/v1 rewrite so both localhost and LAN IPs work
  const localBackendMatch = trimmed.match(
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/api\/v1\/.*)$/i,
  );
  if (localBackendMatch) {
    return localBackendMatch[1];
  }
  if (trimmed.startsWith('/api/v1/')) {
    return trimmed;
  }
  if (trimmed.startsWith('/media/')) {
    return `/api/v1${trimmed}`;
  }
  if (trimmed.startsWith('media/')) {
    return `/api/v1/${trimmed}`;
  }
  return trimmed;
}

function toNum(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatTimeIso(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function inferCourse(itemType: string, stationCode: string | null): CourseType {
  if (itemType === 'Beverage' || stationCode === 'BEV' || stationCode === 'BAR') {
    return 'Drinks';
  }
  if (stationCode === 'DESSERT') return 'Desserts';
  if (stationCode === 'COLD') return 'Starters';
  return 'Mains';
}

function mapTableState(
  serviceState: string,
  kitchenStatus?: string,
  hasReadyItem?: boolean,
): TableStatus {
  if (serviceState === 'AwaitingPayment') return 'bill_requested';
  if (serviceState === 'Served' || kitchenStatus === 'Ready' || hasReadyItem) {
    return 'ready';
  }
  if (serviceState === 'Ordering') return 'ordered';
  if (serviceState === 'Seated') return 'seated';
  return 'open';
}

function deriveTicketStatus(items: RawTicketOut['items']): TicketStatus {
  const active = items.filter((i) => i.status !== 'Cancelled');
  if (active.length === 0) return 'served';
  if (active.every((i) => i.status === 'Served' || i.status === 'Collected')) {
    return 'served';
  }
  if (
    active.every(
      (i) => i.status === 'Ready' || i.status === 'Served' || i.status === 'Collected',
    )
  ) {
    return 'ready';
  }
  if (active.some((i) => i.status === 'InPreparation')) {
    return 'preparing';
  }
  return 'queued';
}

function normalizePath(path: string, params?: Record<string, string>): string {
  let resolved = path.startsWith('/') ? path : `/${path}`;
  if (params) {
    for (const [key, val] of Object.entries(params)) {
      resolved = resolved.replace(`:${key}`, encodeURIComponent(val));
    }
  }
  return resolved;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const TOKEN_STORAGE_KEY = 'rms_mob_access_token';
const BRANCH_STORAGE_KEY = 'rms_mob_branch_id';

export class RmsApiClient {
  private accessToken: string | null = null;
  private branchId: string | null = null;
  private refreshing: Promise<boolean> | null = null;
  /** Called when the server says the session is over, so the app can show the sign-in screen. */
  onSessionLost: (() => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.accessToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
      this.branchId = window.sessionStorage.getItem(BRANCH_STORAGE_KEY);
    }
  }

  setAuth(token: string | null, branchId?: string | null) {
    this.accessToken = token;
    if (typeof window !== 'undefined') {
      if (token) window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      else window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    if (branchId !== undefined) {
      this.branchId = branchId;
      if (typeof window !== 'undefined') {
        if (branchId) window.sessionStorage.setItem(BRANCH_STORAGE_KEY, branchId);
        else window.sessionStorage.removeItem(BRANCH_STORAGE_KEY);
      }
    }
  }

  get token(): string | null {
    return this.accessToken;
  }

  private async request<T>(
    config: RmsApiConfig,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    opts: {
      body?: unknown;
      query?: Record<string, string | number | boolean | undefined>;
      idempotent?: boolean;
      ifMatch?: number;
      skipAuthRefresh?: boolean;
    } = {},
  ): Promise<T> {
    const base = config.baseUrl.trim().replace(/\/+$/, '');
    const fullPath = `${base}${path.startsWith('/') ? path : `/${path}`}`;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001';
    const url = new URL(fullPath, origin);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Language': getActiveLang(),
      // Keeps this sign-in apart from the web app, which is served from the same address.
      'X-Client-App': 'tablet',
    };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const usedToken = this.accessToken;
    if (usedToken) {
      headers.Authorization = `Bearer ${usedToken}`;
    }
    if (this.branchId) {
      headers['X-Branch-Id'] = this.branchId;
    }
    if (opts.idempotent) {
      headers['Idempotency-Key'] = generateUuid();
    }
    if (opts.ifMatch !== undefined) {
      headers['If-Match'] = String(opts.ifMatch);
    }

    const res = await fetch(url.toString(), {
      method,
      headers,
      credentials: 'include',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });

    if (res.status === 401 && !opts.skipAuthRefresh && !path.startsWith('/auth/')) {
      // Another request may have refreshed already while this one was on its way.
      const refreshed =
        (this.accessToken !== null && this.accessToken !== usedToken) ||
        (await this.tryRefresh(config));
      if (refreshed) {
        return this.request<T>(config, method, path, {
          ...opts,
          skipAuthRefresh: true,
        });
      }
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      const errBody = errJson?.error;
      throw new RmsApiError(
        res.status,
        errBody?.code ?? 'HTTP_ERROR',
        errBody?.message ?? res.statusText ?? 'Request failed',
        errBody?.details,
      );
    }

    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  /** One refresh at a time: a sync sends many requests together, and each refresh token works only once. */
  private tryRefresh(config: RmsApiConfig): Promise<boolean> {
    this.refreshing ??= this.refreshOnce(config).finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async refreshOnce(config: RmsApiConfig): Promise<boolean> {
    for (let attempt = 0; ; attempt++) {
      try {
        const data = await this.request<{ access_token: string }>(
          config,
          'POST',
          '/auth/refresh',
          { skipAuthRefresh: true },
        );
        this.setAuth(data.access_token);
        return true;
      } catch (err) {
        if (!(err instanceof RmsApiError)) return false; // no connection: keep the session
        // Another tab refreshed in the same moment: try again with the cookie it received.
        if (err.code === 'REFRESH_RACE' && attempt < 3) {
          await new Promise((done) => setTimeout(done, 300 * (attempt + 1)));
          continue;
        }
        if (err.status === 401) this.onSessionLost?.();
        return false;
      }
    }
  }

  async restoreSession(
    config: RmsApiConfig,
  ): Promise<{ waiter: WaiterStaff; me: RawMeOut } | null> {
    if (typeof window !== 'undefined' && !this.accessToken) {
      this.accessToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
      this.branchId = window.sessionStorage.getItem(BRANCH_STORAGE_KEY);
    }

    // 1. Validate stored session token if present (needed over HTTP when Secure refresh cookie is not sent)
    if (this.accessToken) {
      try {
        return await this.fetchMe(config);
      } catch {
        // Fall through to refresh cookie attempt
      }
    }

    // 2. Try HttpOnly refresh cookie
    const ok = await this.tryRefresh(config);
    if (!ok) {
      this.setAuth(null, null);
      return null;
    }
    try {
      return await this.fetchMe(config);
    } catch {
      this.setAuth(null, null);
      return null;
    }
  }

  async loginWithPassword(
    config: RmsApiConfig,
    username: string,
    password: string,
  ): Promise<{ waiter: WaiterStaff; me: RawMeOut }> {
    const tokenRes = await this.request<{ access_token: string }>(
      config,
      'POST',
      normalizePath(config.loginEndpoint),
      { body: { username, password }, skipAuthRefresh: true },
    );
    this.setAuth(tokenRes.access_token);
    return this.fetchMe(config);
  }

  async loginWithPin(
    config: RmsApiConfig,
    username: string,
    pin: string,
  ): Promise<{ waiter: WaiterStaff; me: RawMeOut }> {
    const tokenRes = await this.request<{ access_token: string }>(
      config,
      'POST',
      normalizePath(config.pinLoginEndpoint),
      { body: { username, pin }, skipAuthRefresh: true },
    );
    this.setAuth(tokenRes.access_token);
    return this.fetchMe(config);
  }

  async fetchMe(
    config: RmsApiConfig,
  ): Promise<{ waiter: WaiterStaff; me: RawMeOut }> {
    const me = await this.request<RawMeOut>(
      config,
      'GET',
      normalizePath(config.meEndpoint),
    );
    this.setAuth(this.accessToken, me.current_branch.id);
    const initials =
      me.full_name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((s) => s[0]?.toUpperCase() ?? '')
        .join('') || me.username.slice(0, 2).toUpperCase();

    const waiter: WaiterStaff = {
      id: me.id,
      username: me.username,
      name: me.full_name,
      role: me.roles[0]?.name ?? 'Staff',
      roles: me.roles.map((r) => r.code),
      permissions: me.permissions,
      branchId: me.current_branch.id,
      branchName: me.current_branch.name_en,
      businessDate: me.business_date,
      restaurantName: me.restaurant?.name_en,
      preferredLanguage: me.preferred_language === 'km' ? 'km' : 'en',
      section: 'All Zones',
      pin: '',
      initials,
    };
    return { waiter, me };
  }

  async saveLanguage(config: RmsApiConfig, lang: 'en' | 'km'): Promise<void> {
    await this.request(config, 'PUT', '/auth/me/language', {
      body: { preferred_language: lang },
    }).catch(() => undefined);
  }

  async logout(config: RmsApiConfig): Promise<void> {
    await this.request(config, 'POST', '/auth/logout').catch(() => undefined);
    this.setAuth(null, null);
  }

  connectRealtime(
    config: RmsApiConfig,
    topics: string[],
    onEvent: () => void,
  ): () => void {
    if (typeof window === 'undefined' || !this.accessToken) return () => {};
    const host = window.location.hostname;
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    const wsBase =
      config.wsOrigin === 'same-origin'
        ? window.location.origin.replace(/^http/, 'ws')
        : config.wsOrigin.replace(/\/$/, '');
    const wsTargetsLocal = /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(wsBase);
    // Avoid failing ws://localhost:8000 attempts when tablet opens via LAN IP; polling keeps state synced.
    if (!isLocalHost && wsTargetsLocal) return () => {};

    let ws: WebSocket | null = null;
    let closed = false;
    let delay = 1500;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const open = () => {
      if (closed || !this.accessToken) return;
      ws = new WebSocket(
        `${wsBase}/api/v1/ws?token=${encodeURIComponent(this.accessToken)}`,
      );
      ws.onopen = () => {
        delay = 1500;
        topics.forEach((topic) =>
          ws?.send(JSON.stringify({ action: 'subscribe', topic })),
        );
      };
      ws.onmessage = (m) => {
        try {
          const ev = JSON.parse(m.data);
          if (ev.type !== 'subscribed') onEvent();
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        if (!closed) {
          timer = setTimeout(open, delay);
          delay = Math.min(delay * 2, 30000);
        }
      };
    };

    open();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }

  async fetchWorkspace(
    config: RmsApiConfig,
    permissions: string[] = [],
    businessDate?: string,
  ): Promise<{
    tables: DiningTable[];
    menuItems: MenuItem[];
    categories: string[];
    orders: LiveOrderSummary[];
    tickets: KitchenTicket[];
    stations: KitchenStationInfo[];
    cashierSession: CashierSessionSummary | null;
    reservations: ReservationCard[];
    waiting: WaitingParty[];
    deliveries: DeliveryCard[];
  }> {
    const canViewOrders = permissions.length === 0 || permissions.includes('orders.view');
    const canViewTables = permissions.length === 0 || permissions.includes('tables.view');
    const canViewKitchen = permissions.length === 0 || permissions.includes('kitchen.view');
    const canCashSession =
      permissions.includes('cash.operate') || permissions.includes('payments.create');

    const [
      areas,
      rawTables,
      feed,
      stations,
      openOrderIds,
      completedOrderIds,
      kitchenHistory,
      cashierSession,
      [reservations, waiting],
      deliveries,
    ] = await Promise.all([
      canViewTables
        ? this.request<RawAreaOut[]>(config, 'GET', normalizePath(config.diningAreasEndpoint))
        : Promise.resolve([] as RawAreaOut[]),
      canViewTables
        ? this.request<RawTableOut[]>(config, 'GET', normalizePath(config.tablesEndpoint))
        : Promise.resolve([] as RawTableOut[]),
      permissions.length === 0 || permissions.includes('menu.view')
        ? this.request<RawMenuFeed>(config, 'GET', normalizePath(config.menuEndpoint), {
            query: { channel: 'POS' },
          })
        : Promise.resolve({ categories: [], items: [] } as RawMenuFeed),
      canViewKitchen
        ? this.request<RawStationOut[]>(config, 'GET', normalizePath(config.kitchenStationsEndpoint))
        : Promise.resolve([] as RawStationOut[]),
      canViewOrders
        ? Promise.all([
            this.request<{ data: { id: string }[] }>(
              config,
              'GET',
              normalizePath(config.ordersEndpoint),
              { query: { status: 'Open', page_size: 200 } },
            ),
            this.request<{ data: { id: string }[] }>(
              config,
              'GET',
              normalizePath(config.ordersEndpoint),
              { query: { status: 'Draft', page_size: 200 } },
            ),
          ]).then((pages) => pages.flatMap((p) => p.data.map((o) => o.id)))
        : Promise.resolve([] as string[]),
      canViewOrders
        ? this.request<{ data: { id: string }[] }>(
            config,
            'GET',
            normalizePath(config.ordersEndpoint),
            {
              query: {
                status: 'Completed',
                business_date: businessDate,
                page_size: 40,
              },
            },
          )
            .then((p) => p.data.map((o) => o.id))
            .catch(() => [] as string[])
        : Promise.resolve([] as string[]),
      !canViewOrders && canViewKitchen
        ? this.fetchKitchenHistory(config).catch(() => [] as KitchenHistoryEntry[])
        : Promise.resolve([] as KitchenHistoryEntry[]),
      canCashSession
        ? this.fetchCurrentCashierSession(config).catch(() => null)
        : Promise.resolve(null),
      permissions.includes('reservations.view')
        ? this.fetchDoor(config)
        : Promise.resolve([[], []] as [ReservationCard[], WaitingParty[]]),
      this.fetchDeliveries(config, permissions),
    ]);

    const [rawOrders, completedRawOrders] = await Promise.all([
      Promise.all(
        openOrderIds.map((id) =>
          this.request<RawOrderOut>(
            config,
            'GET',
            `${normalizePath(config.ordersEndpoint)}/${id}`,
          ),
        ),
      ),
      Promise.all(
        completedOrderIds.map((id) =>
          this.request<RawOrderOut>(
            config,
            'GET',
            `${normalizePath(config.ordersEndpoint)}/${id}`,
          ).catch(() => null),
        ),
      ).then((rows) => rows.filter((r): r is RawOrderOut => r !== null)),
    ]);

    const mapOrder = (o: RawOrderOut): LiveOrderSummary => ({
      id: o.id,
      orderNo: o.order_no,
      version: o.version,
      orderType: o.order_type,
      pickupName: o.pickup_name ?? null,
      customerName: o.customer_name ?? null,
      tableId: o.table_id,
      tableCode: o.table_code,
      orderStatus: o.order_status,
      kitchenStatus: o.kitchen_status,
      paymentStatus: o.payment_status,
      items: o.items.map((it) => ({
        lineId: it.id,
        parentLineId: it.parent_item_id ?? null,
        menuItemId: it.menu_item_id,
        variantId: it.variant_id,
        variantName:
          it.variant_name_snapshot === 'Regular' ? undefined : it.variant_name_snapshot,
        name:
          it.variant_name_snapshot && it.variant_name_snapshot !== 'Regular'
            ? `${it.item_name_en_snapshot} (${it.variant_name_snapshot})`
            : it.item_name_en_snapshot,
        unitPrice: toNum(it.unit_price_snapshot) + toNum(it.modifiers_total),
        quantity: toNum(it.quantity),
        course: inferCourse('Food', it.station_code),
        seatNumber: it.seat_no ?? 1,
        selectedModifiers: it.modifiers.map((m) => ({
          id: m.modifier_id,
          label: m.name_snapshot,
          priceDelta: toNum(m.price_delta_snapshot),
        })),
        notes: it.note ?? '',
        holdCourse: (it.note ?? '').includes('[HOLD'),
        stationCode: it.station_code,
        itemStatus: it.item_status,
      })),
      totals: {
        gross: toNum(o.totals.gross),
        discountTotal: toNum(o.totals.discount_total),
        subtotal: toNum(o.totals.subtotal),
        serviceCharge: toNum(o.totals.service_charge),
        tax: toNum(o.totals.tax),
        grandTotal: toNum(o.totals.grand_total),
        paid: toNum(o.totals.paid),
        balance: toNum(o.totals.balance),
        currency: o.totals.currency,
      },
    });

    const orders: LiveOrderSummary[] = rawOrders.map(mapOrder);
    const completedOrders: LiveOrderSummary[] = completedRawOrders.map(mapOrder);

    const orderById = new Map(orders.map((o) => [o.id, o]));

    const areaMap = new Map(areas.map((a) => [a.id, a.name]));
    const tables: DiningTable[] = rawTables.map((t) => {
      const linkedOrder = t.open_order_id ? orderById.get(t.open_order_id) : undefined;
      const hasReadyItem = linkedOrder?.items.some((i) => i.itemStatus === 'Ready') ?? false;
      return {
        id: t.id,
        number: t.table_code,
        zone: areaMap.get(t.dining_area_id) ?? 'Main Dining',
        diningAreaId: t.dining_area_id,
        shape: t.shape,
        layoutX: t.layout_x === null ? null : toNum(t.layout_x),
        layoutY: t.layout_y === null ? null : toNum(t.layout_y),
        capacity: t.capacity,
        guests: t.guest_count,
        status: mapTableState(t.service_state, linkedOrder?.kitchenStatus, hasReadyItem),
        rawServiceState: t.service_state,
        isOutOfService: t.is_out_of_service,
        outOfServiceReason: t.out_of_service_reason,
        openOrderId: t.open_order_id,
        openOrderTotal:
          t.open_order_total !== null && t.open_order_total !== undefined
            ? toNum(t.open_order_total)
            : null,
        version: t.version,
        assignedWaiterId: t.server_user_id,
        seatedAt: formatTimeIso(t.seated_at),
        draftItems: [],
      };
    });

    const categories = feed.categories
      .filter((c) => c.is_active)
      .map((c) => c.name_en);
    const catKmMap = new Map(
      feed.categories.map((c) => [c.id, c.name_km ?? undefined]),
    );
    const menuItems: MenuItem[] = feed.items
      .filter((i) => i.is_active)
      .map((i) => {
        const activeVariants: MenuVariantOption[] = i.variants
          .filter((v) => v.is_active && v.price !== null && v.price !== undefined)
          .map((v) => ({
            id: v.id,
            name: v.name_en,
            nameKm: v.name_km ?? undefined,
            price: toNum(v.price),
            regularPrice:
              v.regular_price !== null && v.regular_price !== undefined
                ? toNum(v.regular_price)
                : undefined,
            priceList: v.price_list ?? undefined,
          }));
        const firstVariant = activeVariants[0];
        return {
          id: i.id,
          variantId: firstVariant?.id,
          variants: activeVariants.length > 0 ? activeVariants : undefined,
          sku: i.code,
          name: i.name_en,
          nameKm: i.name_km ?? undefined,
          category: i.category_name_en,
          categoryKm: catKmMap.get(i.category_id),
          categoryId: i.category_id,
          stationCode: i.station_code,
          defaultCourse: inferCourse(i.item_type, i.station_code),
          price: firstVariant?.price ?? 0,
          regularPrice: firstVariant?.regularPrice,
          priceList: firstVariant?.priceList,
          prepMinutes: 10,
          description:
            i.description ??
            (i.name_km
              ? `${i.name_km} · Station ${i.station_code ?? 'Pass'}`
              : `Station ${i.station_code ?? 'Pass'}`),
          dietary: i.station_code ?? i.item_type,
          available: i.available && activeVariants.length > 0,
          unavailableReason: i.unavailable_reason,
          imageUrl: resolveMediaUrl(i.image_url),
          modifierGroups: i.modifier_groups
            .filter((g) => g.is_active)
            .map((g) => ({
              id: g.id,
              name: g.name_en,
              nameKm: g.name_km ?? undefined,
              required: g.min_select > 0,
              multiSelect: g.max_select > 1,
              minSelect: g.min_select,
              maxSelect: g.max_select,
              options: g.modifiers
                .filter((m) => m.is_active)
                .map((m) => ({
                  id: m.id,
                  label: m.name_en,
                  labelKm: m.name_km ?? undefined,
                  priceDelta: toNum(m.price_delta),
                })),
            })),
        };
      });

    const activeStations = stations.filter((s) => s.is_active);
    const stationMetaMap = new Map(
      activeStations.map((s) => [
        s.code,
        {
          id: s.id,
          code: s.code,
          name: s.name,
          warnMinutes: s.warn_minutes ?? 10,
          criticalMinutes: s.critical_minutes ?? 20,
          isActive: s.is_active,
        } satisfies KitchenStationInfo,
      ]),
    );
    const stationLists = await Promise.all(
      activeStations.map((s) =>
        this.request<RawTicketOut[]>(
          config,
          'GET',
          normalizePath(config.ticketStatusEndpoint, { code: s.code }),
        ).catch(() => [] as RawTicketOut[]),
      ),
    );

    const activeLang = getActiveLang();
    const stationTickets: KitchenTicket[] = stationLists.flat().map((t) => {
      const linkedOrder = orderById.get(t.order_id);
      const stMeta = stationMetaMap.get(t.station_code);
      const items: OrderLineItem[] = t.items.map((it) => {
        const orderItem = linkedOrder?.items.find(
          (oi) => oi.lineId === it.order_item_id,
        );
        const displayName =
          activeLang === 'km' && it.name_km ? it.name_km : it.name_en;
        return {
          lineId: it.order_item_id,
          menuItemId: orderItem?.menuItemId ?? '',
          variantId: orderItem?.variantId,
          name:
            it.variant && it.variant !== 'Regular'
              ? `${displayName} (${it.variant})`
              : displayName,
          unitPrice: orderItem?.unitPrice ?? 0,
          quantity: toNum(it.quantity),
          course: inferCourse('Food', t.station_code),
          seatNumber: orderItem?.seatNumber ?? 1,
          selectedModifiers: it.modifiers.map((label, idx) => ({
            id: `${it.order_item_id}-m-${idx}`,
            label,
            priceDelta: 0,
          })),
          notes: it.note ?? '',
          holdCourse: (it.note ?? '').includes('[HOLD'),
          stationCode: t.station_code,
          itemStatus: it.status,
          isAllergy: Boolean(it.is_allergy),
          voidType: it.void_type ?? null,
          wasteOutcome: it.waste_outcome ?? null,
          version: it.version,
        };
      });
      const subtotal = items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
      return {
        id: t.ticket_id,
        ticketNumber: `#${t.ticket_no} (${t.station_code}) · ${t.order_no}`,
        orderId: t.order_id,
        orderNo: t.order_no,
        stationCode: t.station_code,
        ticketType: t.ticket_type,
        orderType: t.order_type,
        priority: t.priority,
        warnMinutes: stMeta?.warnMinutes ?? 10,
        criticalMinutes: stMeta?.criticalMinutes ?? 20,
        elapsedSeconds: Math.max(0, t.age_seconds),
        isModified: t.items.some((it) => it.status === 'Cancelled'),
        tableId: linkedOrder?.tableId ?? t.order_id,
        tableNumber: t.table_code ?? t.pickup_name ?? `Order ${t.order_no}`,
        waiterName: 'RMS-BMC',
        firedAt: formatTimeIso(t.created_at) ?? '',
        elapsedMinutes: Math.max(0, Math.floor(t.age_seconds / 60)),
        status: deriveTicketStatus(t.items),
        items,
        subtotal,
      };
    });

    stationTickets.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

    // Bumped KDS tickets drop out of /open-tickets; keep Ready & Served order items visible
    const coveredItemIds = new Set(
      stationTickets.flatMap((tk) => tk.items.map((it) => it.lineId)),
    );
    const bumpedReadyTickets: KitchenTicket[] = [];
    for (const order of orders) {
      const readyItems = order.items.filter(
        (it) => it.itemStatus === 'Ready' && !coveredItemIds.has(it.lineId),
      );
      if (readyItems.length === 0) continue;
      const subtotal = readyItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
      const uniqueStations = Array.from(
        new Set(readyItems.map((i) => i.stationCode).filter(Boolean)),
      );
      bumpedReadyTickets.push({
        id: `ready-${order.id}`,
        ticketNumber: `#${order.orderNo} · Ready Pass`,
        orderId: order.id,
        orderNo: order.orderNo,
        stationCode: uniqueStations.length === 1 ? uniqueStations[0] ?? undefined : undefined,
        isSyntheticPass: true,
        tableId: order.tableId ?? order.id,
        tableNumber: order.tableCode ?? `Order ${order.orderNo}`,
        waiterName: 'RMS-BMC',
        firedAt: '',
        elapsedMinutes: 0,
        status: 'ready',
        items: readyItems,
        subtotal,
      });
    }

    const servedTickets: KitchenTicket[] = [];
    if (canViewOrders) {
      for (const order of orders) {
        const servedItems = order.items.filter(
          (it) => it.itemStatus === 'Served' || it.itemStatus === 'Collected',
        );
        if (servedItems.length === 0) continue;
        const subtotal = servedItems.reduce(
          (sum, it) => sum + it.unitPrice * it.quantity,
          0,
        );
        const uniqueStations = Array.from(
          new Set(servedItems.map((i) => i.stationCode).filter(Boolean)),
        );
        servedTickets.push({
          id: `served-${order.id}`,
          ticketNumber: `#${order.orderNo} · Served`,
          orderId: order.id,
          orderNo: order.orderNo,
          stationCode: uniqueStations.length === 1 ? uniqueStations[0] ?? undefined : undefined,
          isSyntheticPass: true,
          tableId: order.tableId ?? order.id,
          tableNumber: order.tableCode ?? `Order ${order.orderNo}`,
          waiterName: 'RMS-BMC',
          firedAt: '',
          elapsedMinutes: 0,
          status: order.paymentStatus === 'Paid' ? 'completed' : 'served',
          items: servedItems,
          subtotal,
        });
      }
      for (const order of completedOrders) {
        const servedItems = order.items.filter(
          (it) => it.itemStatus === 'Served' || it.itemStatus === 'Collected',
        );
        if (servedItems.length === 0) continue;
        const subtotal = servedItems.reduce(
          (sum, it) => sum + it.unitPrice * it.quantity,
          0,
        );
        const uniqueStations = Array.from(
          new Set(servedItems.map((i) => i.stationCode).filter(Boolean)),
        );
        servedTickets.push({
          id: `completed-${order.id}`,
          ticketNumber: `#${order.orderNo} · Paid`,
          orderId: order.id,
          orderNo: order.orderNo,
          stationCode: uniqueStations.length === 1 ? uniqueStations[0] ?? undefined : undefined,
          isSyntheticPass: true,
          tableId: order.tableId ?? order.id,
          tableNumber: order.tableCode ?? `Order ${order.orderNo}`,
          waiterName: 'RMS-BMC',
          firedAt: '',
          elapsedMinutes: 0,
          status: 'completed',
          items: servedItems,
          subtotal,
        });
      }
    } else if (kitchenHistory.length > 0) {
      const openTicketIds = new Set(stationTickets.map((t) => t.id));
      for (const h of kitchenHistory) {
        if (openTicketIds.has(h.ticketId) || h.orderOpen) continue;
        servedTickets.push({
          id: `hist-${h.ticketId}`,
          ticketNumber: `#${h.ticketNo} (${h.stationCode}) · ${h.orderNo}`,
          orderId: h.orderId,
          orderNo: h.orderNo,
          stationCode: h.stationCode,
          isSyntheticPass: true,
          tableId: h.orderId,
          tableNumber: h.where,
          waiterName: 'RMS-BMC',
          firedAt: formatTimeIso(h.createdAt) ?? '',
          elapsedMinutes: Math.max(0, Math.floor(h.prepSeconds / 60)),
          status: 'completed',
          items: h.items
            ? [
                {
                  lineId: h.ticketId,
                  menuItemId: '',
                  name: h.items,
                  unitPrice: 0,
                  quantity: 1,
                  course: 'Mains',
                  seatNumber: 1,
                  selectedModifiers: [],
                  notes: '',
                  holdCourse: false,
                  stationCode: h.stationCode,
                  itemStatus: 'Served',
                },
              ]
            : [],
          subtotal: 0,
        });
      }
    }

    const tickets: KitchenTicket[] = [
      ...bumpedReadyTickets,
      ...stationTickets,
      ...servedTickets,
    ];

    return {
      tables,
      menuItems,
      categories,
      orders,
      tickets,
      stations: Array.from(stationMetaMap.values()),
      cashierSession,
      reservations,
      waiting,
      deliveries,
    };
  }

  async seatTable(
    config: RmsApiConfig,
    tableId: string,
    guestCount: number,
    options: { allowOverCapacity?: boolean; overrideReservation?: boolean } = {},
  ): Promise<{ orderId: string | null }> {
    const res = await this.request<{ order_id: string | null }>(
      config,
      'POST',
      normalizePath(config.seatTableEndpoint, { id: tableId }),
      {
        body: {
          guest_count: guestCount,
          allow_over_capacity: Boolean(options.allowOverCapacity),
          open_order: true,
          override_reservation: Boolean(options.overrideReservation),
        },
      },
    );
    return { orderId: res.order_id };
  }

  async placeTable(
    config: RmsApiConfig,
    place: { id: string; x: string; y: string; shape: string },
  ): Promise<void> {
    await this.request(config, 'PATCH', `/tables/${place.id}`, {
      body: { layout_x: place.x, layout_y: place.y, shape: place.shape },
    });
  }

  async setTableState(
    config: RmsApiConfig,
    tableId: string,
    state:
      | 'Available'
      | 'Reserved'
      | 'Seated'
      | 'Ordering'
      | 'Served'
      | 'AwaitingPayment'
      | 'Cleaning',
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      normalizePath(config.tableStateEndpoint, { id: tableId }),
      { body: { state } },
    );
  }

  async sendOrder(config: RmsApiConfig, orderId: string): Promise<void> {
    await this.request(
      config,
      'POST',
      normalizePath(config.sendOrderEndpoint, { id: orderId }),
      { idempotent: true },
    );
  }

  async fireDraftOrder(
    config: RmsApiConfig,
    table: DiningTable,
    draftItems: OrderLineItem[],
    options: { pickupName?: string; sendNow?: boolean } = {},
  ): Promise<{ orderId: string }> {
    const itemPayloads = draftItems.map((line) => {
      const combinedNote = [
        line.holdCourse ? `[HOLD ${line.course}]` : '',
        line.notes.trim(),
      ]
        .filter(Boolean)
        .join(' ');
      return {
        variant_id: line.variantId ?? line.menuItemId,
        quantity: String(line.quantity),
        modifiers: line.selectedModifiers.map((m) => ({ modifier_id: m.id })),
        seat_no: line.seatNumber,
        note: combinedNote || undefined,
      };
    });

    const isTakeaway =
      table.id === '__counter__' || table.id.startsWith('__takeaway__');
    const pickupLabel =
      options.pickupName?.trim() ||
      (isTakeaway &&
      table.number &&
      table.number !== 'Takeaway' &&
      table.number !== 'New Takeaway'
        ? table.number
        : 'Walk-in');

    let orderId = table.openOrderId ?? null;
    if (!orderId) {
      const created = await this.request<{ id: string }>(
        config,
        'POST',
        normalizePath(config.ordersEndpoint),
        {
          idempotent: true,
          body: isTakeaway
            ? {
                order_type: 'Takeaway',
                pickup_name: pickupLabel,
                items: itemPayloads,
              }
            : {
                order_type: 'DineIn',
                table_id: table.id,
                guest_count: table.guests > 0 ? table.guests : 2,
                items: itemPayloads,
              },
        },
      );
      orderId = created.id;
    } else if (itemPayloads.length > 0) {
      await this.request(
        config,
        'POST',
        normalizePath(config.orderItemsEndpoint, { id: orderId }),
        { body: itemPayloads },
      );
    }

    if (options.sendNow !== false) {
      try {
        await this.sendOrder(config, orderId);
      } catch (err) {
        if (err && typeof err === 'object') {
          (err as { createdOrderId?: string }).createdOrderId = orderId;
        }
        throw err;
      }
    }

    return { orderId };
  }

  /** Split: move lines to another order, a free table, or (with neither) a new order at the same table. */
  async moveOrderItems(
    config: RmsApiConfig,
    orderId: string,
    items: { lineId: string; quantity: number }[],
    to: { orderId?: string; tableId?: string },
  ): Promise<{ orderId: string; tableId: string | null }> {
    const res = await this.request<{ target: RawOrderOut }>(
      config,
      'POST',
      `${normalizePath(config.ordersEndpoint)}/${encodeURIComponent(orderId)}/move-items`,
      {
        idempotent: true,
        body: {
          items: items.map((i) => ({
            order_item_id: i.lineId,
            quantity: String(i.quantity),
          })),
          target_order_id: to.orderId ?? null,
          table_id: to.tableId ?? null,
        },
      },
    );
    return { orderId: res.target.id, tableId: res.target.table_id };
  }

  /** Bring every item of another order into this one; the other order closes. */
  async mergeOrders(
    config: RmsApiConfig,
    orderId: string,
    fromOrderId: string,
  ): Promise<{ orderId: string; tableId: string | null }> {
    const res = await this.request<{ target: RawOrderOut }>(
      config,
      'POST',
      `${normalizePath(config.ordersEndpoint)}/${encodeURIComponent(orderId)}/merge`,
      { body: { from_order_id: fromOrderId } },
    );
    return { orderId: res.target.id, tableId: res.target.table_id };
  }

  async serveTicket(
    config: RmsApiConfig,
    orderId: string,
    itemIds?: string[],
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      normalizePath(config.serveOrderEndpoint, { id: orderId }),
      { body: { order_item_ids: itemIds && itemIds.length > 0 ? itemIds : null } },
    );
  }

  async updateKitchenItemStatus(
    config: RmsApiConfig,
    itemId: string,
    status: 'InPreparation' | 'Ready' | 'Served',
    version?: number,
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/items/${encodeURIComponent(itemId)}/status`,
      { body: version !== undefined ? { status, version } : { status } },
    );
  }

  /** Tells the server this kitchen screen is on; otherwise tickets go to the station's printer. */
  async reportKitchenScreen(
    config: RmsApiConfig,
    stationCodes: string[],
  ): Promise<void> {
    await this.request(config, 'POST', '/kitchen/screens/seen', {
      body: { station_codes: stationCodes },
    });
  }

  async bumpTicket(config: RmsApiConfig, ticketId: string): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/tickets/${encodeURIComponent(ticketId)}/bump`,
    );
  }

  async recallTicket(config: RmsApiConfig, ticketId: string): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/tickets/${encodeURIComponent(ticketId)}/recall`,
    );
  }

  async setTicketPriority(
    config: RmsApiConfig,
    ticketId: string,
    priority: number,
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/tickets/${encodeURIComponent(ticketId)}/priority`,
      { body: { priority } },
    );
  }

  async fetchKitchenHistory(
    config: RmsApiConfig,
    stationCode?: string,
  ): Promise<KitchenHistoryEntry[]> {
    const rows = await this.request<RawTicketHistoryOut[]>(
      config,
      'GET',
      '/kitchen/tickets/history',
      { query: stationCode && stationCode !== 'ALL' ? { station_code: stationCode } : undefined },
    );
    return rows.map((r) => ({
      ticketId: r.ticket_id,
      ticketNo: r.ticket_no,
      stationCode: r.station_code,
      orderId: r.order_id,
      orderNo: r.order_no,
      orderType: r.order_type,
      where: r.where ?? `Order ${r.order_no}`,
      items: r.items,
      cancelledItems: r.cancelled_items,
      priority: r.priority,
      createdAt: r.created_at,
      bumpedAt: r.bumped_at,
      prepSeconds: r.prep_seconds,
      orderOpen: r.order_open,
    }));
  }

  async recordWasteOutcome(
    config: RmsApiConfig,
    itemId: string,
    outcome: 'Wastage' | 'Reusable',
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/items/${encodeURIComponent(itemId)}/waste-outcome`,
      { body: { outcome } },
    );
  }

  async setMenuAvailability(
    config: RmsApiConfig,
    itemId: string,
    available: boolean,
    reason?: string,
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      `/menu-items/${encodeURIComponent(itemId)}/availability`,
      { body: { available, reason: available ? null : reason || '86 Sold Out' } },
    );
  }

  private mapSession(raw: RawSessionOut): CashierSessionSummary {
    const floats: Record<string, number> = {};
    for (const [cur, amt] of Object.entries(raw.floats ?? {})) {
      floats[cur] = toNum(amt);
    }
    return {
      id: raw.id,
      userId: raw.user_id,
      businessDate: raw.business_date,
      status: raw.status,
      openedAt: raw.opened_at,
      closedAt: raw.closed_at,
      userName: raw.user_name ?? null,
      floats,
      movements: (raw.movements ?? []).map((m) => ({
        id: m.id,
        kind: m.kind,
        currency: m.currency,
        amount: toNum(m.amount),
        reason: m.reason,
        createdAt: m.created_at,
      })),
      results: raw.results ?? null,
    };
  }

  private mapBill(raw: RawBillOut): BillSummary {
    return {
      id: raw.id,
      orderId: raw.order_id,
      billNo: raw.bill_no,
      splitIndex: raw.split_index,
      splitCount: raw.split_count,
      status: raw.status,
      subtotal: toNum(raw.subtotal),
      discountTotal: toNum(raw.discount_total),
      serviceChargeTotal: toNum(raw.service_charge_total),
      taxTotal: toNum(raw.tax_total),
      deliveryFee: toNum(raw.delivery_fee ?? 0),
      total: toNum(raw.total),
      paidTotal: toNum(raw.paid_total),
      balance: toNum(raw.balance),
      currency: raw.currency,
      printedCount: raw.printed_count ?? 0,
      receiptNo: raw.receipt_no ?? null,
    };
  }

  async fetchCurrentCashierSession(
    config: RmsApiConfig,
  ): Promise<CashierSessionSummary | null> {
    const res = await this.request<RawSessionOut | null>(
      config,
      'GET',
      '/cashier-sessions/current',
    );
    return res ? this.mapSession(res) : null;
  }

  async openCashierSession(
    config: RmsApiConfig,
    floats: { USD: string; KHR: string },
  ): Promise<CashierSessionSummary> {
    const res = await this.request<RawSessionOut>(
      config,
      'POST',
      '/cashier-sessions',
      { body: { floats } },
    );
    return this.mapSession(res);
  }

  async closeCashierSession(
    config: RmsApiConfig,
    sessionId: string,
    counts: { USD: string; KHR: string },
    denominations?: Record<string, Record<string, number>>,
  ): Promise<CashierSessionSummary> {
    const res = await this.request<RawSessionOut>(
      config,
      'POST',
      `/cashier-sessions/${encodeURIComponent(sessionId)}/close`,
      { body: { counts, denominations } },
    );
    return this.mapSession(res);
  }

  async addCashMovement(
    config: RmsApiConfig,
    sessionId: string,
    movement: {
      kind: CashMovementLine['kind'];
      currency: string;
      amount: string;
      reason: string;
    },
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      `/cashier-sessions/${encodeURIComponent(sessionId)}/cash-movements`,
      { body: movement },
    );
  }

  // ---------------------------------------------------------------- door
  private async fetchDoor(
    config: RmsApiConfig,
  ): Promise<[ReservationCard[], WaitingParty[]]> {
    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    const [reservations, waiting] = await Promise.all([
      this.request<
        {
          id: string;
          guest_name: string;
          guest_phone: string | null;
          reserved_at: string;
          party_size: number;
          status: string;
          notes: string | null;
          table_ids: string[];
        }[]
      >(config, 'GET', '/reservations', { query: { on: today } }),
      this.request<
        {
          id: string;
          party_name: string;
          party_size: number;
          phone: string | null;
          quoted_minutes: number | null;
          waited_minutes: number;
          status: string;
        }[]
      >(config, 'GET', '/waitlist'),
    ]);
    return [
      reservations.map((r) => ({
        id: r.id,
        guestName: r.guest_name,
        phone: r.guest_phone,
        reservedAt: r.reserved_at,
        partySize: r.party_size,
        status: r.status,
        notes: r.notes,
        tableIds: r.table_ids,
      })),
      waiting.map((w) => ({
        id: w.id,
        name: w.party_name,
        size: w.party_size,
        phone: w.phone,
        quotedMinutes: w.quoted_minutes,
        waitedMinutes: w.waited_minutes,
        status: w.status,
      })),
    ];
  }

  async seatReservation(
    config: RmsApiConfig,
    id: string,
    tableIds?: string[],
  ): Promise<void> {
    await this.request(config, 'POST', `/reservations/${encodeURIComponent(id)}/seat`, {
      body: tableIds ? { table_ids: tableIds } : undefined,
    });
  }

  async markNoShow(config: RmsApiConfig, id: string): Promise<void> {
    await this.request(config, 'POST', `/reservations/${encodeURIComponent(id)}/no-show`);
  }

  async addWaiting(
    config: RmsApiConfig,
    party: { name: string; size: number; phone: string },
  ): Promise<void> {
    await this.request(config, 'POST', '/waitlist', {
      body: {
        party_name: party.name,
        party_size: party.size,
        phone: party.phone || null,
      },
    });
  }

  async updateWaiting(
    config: RmsApiConfig,
    id: string,
    action: 'notify' | 'left',
  ): Promise<void> {
    await this.request(config, 'POST', `/waitlist/${encodeURIComponent(id)}/${action}`);
  }

  async seatWaiting(
    config: RmsApiConfig,
    id: string,
    tableIds: string[],
    overrideReservation: boolean,
  ): Promise<void> {
    await this.request(config, 'POST', `/waitlist/${encodeURIComponent(id)}/seat-at`, {
      body: { table_ids: tableIds, override_reservation: overrideReservation },
    });
  }

  // ---------------------------------------------------------------- deliveries
  /** The whole branch for people who send riders out; a rider gets only their own. */
  private async fetchDeliveries(
    config: RmsApiConfig,
    permissions: string[],
  ): Promise<DeliveryCard[]> {
    const rows = permissions.includes('delivery.view')
      ? await this.request<RawDeliveryOut[]>(config, 'GET', '/deliveries', {
          query: { with_unpaid: true },
        })
      : permissions.includes('delivery.operate')
        ? await this.request<RawDeliveryOut[]>(config, 'GET', '/deliveries/mine')
        : [];
    return rows.map(mapDelivery);
  }

  async fetchRiders(config: RmsApiConfig): Promise<RiderOption[]> {
    return this.request<RiderOption[]>(config, 'GET', '/riders');
  }

  async updateDelivery(
    config: RmsApiConfig,
    id: string,
    action: 'assign' | 'out' | 'delivered' | 'failed' | 'redeliver',
    body?: Record<string, string | null>,
  ): Promise<void> {
    await this.request(config, 'POST', `/deliveries/${encodeURIComponent(id)}/${action}`, {
      body,
    });
  }

  async fetchOrderBills(
    config: RmsApiConfig,
    orderId: string,
  ): Promise<BillSummary[]> {
    const rows = await this.request<RawBillOut[]>(
      config,
      'GET',
      `/orders/${encodeURIComponent(orderId)}/bills`,
    );
    return rows.map((b) => this.mapBill(b));
  }

  async generateOrderBills(
    config: RmsApiConfig,
    orderId: string,
    mode: 'single' | 'equal' | 'seats',
    parts = 1,
  ): Promise<BillSummary[]> {
    const rows = await this.request<RawBillOut[]>(
      config,
      'POST',
      `/orders/${encodeURIComponent(orderId)}/bills`,
      { body: { mode, parts } },
    );
    return rows.map((b) => this.mapBill(b));
  }

  async printBill(
    config: RmsApiConfig,
    billId: string,
  ): Promise<BillSummary> {
    const raw = await this.request<RawBillOut>(
      config,
      'POST',
      `/bills/${encodeURIComponent(billId)}/print`,
    );
    return this.mapBill(raw);
  }

  async reprintReceipt(
    config: RmsApiConfig,
    billId: string,
  ): Promise<{ receiptNo: string; copy: number; label: string }> {
    const res = await this.request<{
      receipt_no: string;
      copy: number;
      label: string;
    }>(config, 'POST', `/bills/${encodeURIComponent(billId)}/receipt/reprint`);
    return {
      receiptNo: res.receipt_no,
      copy: res.copy,
      label: res.label,
    };
  }

  async fetchBillDocument(
    config: RmsApiConfig,
    billId: string,
  ): Promise<BillDocumentSummary> {
    const raw = await this.request<{
      kind: 'Bill' | 'Receipt';
      copy_label: string | null;
      restaurant: {
        name_en: string;
        name_km?: string | null;
        legal_name?: string | null;
        tax_id?: string | null;
      };
      branch: {
        name_en: string;
        name_km?: string | null;
        address?: string | null;
        phone?: string | null;
      };
      order: {
        order_no: string;
        order_type: string;
        table?: string | null;
        pickup_name?: string | null;
        guests?: number | null;
        server?: string | null;
        opened_at?: string | null;
      };
      bill: {
        bill_no: string;
        split?: string | null;
        business_date: string;
        status: string;
        printed_count: number;
      };
      receipt: {
        receipt_no: string;
        issued_at?: string | null;
      } | null;
      lines: {
        name_en: string;
        name_km?: string | null;
        variant?: string | null;
        modifiers: string[];
        note?: string | null;
        quantity: string | number;
        amount_gross: string | number;
        amount_discount: string | number;
        amount_net: string | number;
        parts: string[];
      }[];
      charges: {
        type: string;
        name: string;
        rate?: string | number | null;
        amount: string | number;
      }[];
      totals: {
        gross: string | number;
        discount: string | number;
        subtotal: string | number;
        service_charge: string | number;
        tax: string | number;
        delivery_fee: string | number;
        rounding: string | number;
        total: string | number;
        paid: string | number;
        refunded: string | number;
        balance: string | number;
        currency: string;
      };
      khr_rate?: string | number | null;
      payments: {
        method: string;
        currency: string;
        tendered: string | number;
        applied: string | number;
        change: string | number;
        change_currency: string;
        card_last4?: string | null;
        reference?: string | null;
        at?: string | null;
      }[];
      printed_at?: string | null;
      printed_by?: string | null;
    }>(config, 'GET', `/bills/${encodeURIComponent(billId)}/document`);

    return {
      kind: raw.kind,
      copyLabel: raw.copy_label ?? null,
      restaurant: {
        nameEn: raw.restaurant.name_en,
        nameKm: raw.restaurant.name_km ?? null,
        legalName: raw.restaurant.legal_name ?? null,
        taxId: raw.restaurant.tax_id ?? null,
      },
      branch: {
        nameEn: raw.branch.name_en,
        nameKm: raw.branch.name_km ?? null,
        address: raw.branch.address ?? null,
        phone: raw.branch.phone ?? null,
      },
      order: {
        orderNo: raw.order.order_no,
        orderType: raw.order.order_type,
        table: raw.order.table ?? null,
        pickupName: raw.order.pickup_name ?? null,
        guests: raw.order.guests ?? null,
        server: raw.order.server ?? null,
        openedAt: raw.order.opened_at ?? null,
      },
      bill: {
        billNo: raw.bill.bill_no,
        split: raw.bill.split ?? null,
        businessDate: raw.bill.business_date,
        status: raw.bill.status,
        printedCount: raw.bill.printed_count,
      },
      receipt: raw.receipt
        ? {
            receiptNo: raw.receipt.receipt_no,
            issuedAt: raw.receipt.issued_at ?? null,
          }
        : null,
      lines: (raw.lines ?? []).map((ln) => ({
        nameEn: ln.name_en,
        nameKm: ln.name_km ?? null,
        variant: ln.variant ?? null,
        modifiers: ln.modifiers ?? [],
        note: ln.note ?? null,
        quantity: toNum(ln.quantity),
        amountGross: toNum(ln.amount_gross),
        amountDiscount: toNum(ln.amount_discount),
        amountNet: toNum(ln.amount_net),
        parts: ln.parts ?? [],
      })),
      charges: (raw.charges ?? []).map((c) => ({
        type: c.type,
        name: c.name,
        rate: c.rate !== null && c.rate !== undefined ? toNum(c.rate) : null,
        amount: toNum(c.amount),
      })),
      totals: {
        gross: toNum(raw.totals.gross),
        discount: toNum(raw.totals.discount),
        subtotal: toNum(raw.totals.subtotal),
        serviceCharge: toNum(raw.totals.service_charge),
        tax: toNum(raw.totals.tax),
        deliveryFee: toNum(raw.totals.delivery_fee),
        rounding: toNum(raw.totals.rounding),
        total: toNum(raw.totals.total),
        paid: toNum(raw.totals.paid),
        refunded: toNum(raw.totals.refunded),
        balance: toNum(raw.totals.balance),
        currency: raw.totals.currency,
      },
      khrRate:
        raw.khr_rate !== null && raw.khr_rate !== undefined
          ? toNum(raw.khr_rate)
          : null,
      payments: (raw.payments ?? []).map((p) => ({
        method: p.method,
        currency: p.currency,
        tendered: toNum(p.tendered),
        applied: toNum(p.applied),
        change: toNum(p.change),
        changeCurrency: p.change_currency,
        cardLast4: p.card_last4 ?? null,
        reference: p.reference ?? null,
        at: p.at ?? null,
      })),
      printedAt: raw.printed_at ?? null,
      printedBy: raw.printed_by ?? null,
    };
  }

  async createPayment(
    config: RmsApiConfig,
    payload: {
      billId: string;
      method: string;
      currency: 'USD' | 'KHR';
      amountTendered?: string;
      changeCurrency?: 'USD' | 'KHR';
      reference?: string;
      cardLast4?: string;
    },
  ): Promise<PaymentResultSummary> {
    const body: Record<string, unknown> = {
      bill_id: payload.billId,
      method: payload.method,
      currency: payload.currency,
    };
    if (payload.amountTendered) body.amount_tendered = payload.amountTendered;
    if (payload.changeCurrency) body.change_currency = payload.changeCurrency;
    if (payload.reference) body.reference = payload.reference;
    if (payload.cardLast4) body.card_last4 = payload.cardLast4;

    const res = await this.request<RawPaymentOut>(config, 'POST', '/payments', {
      idempotent: true,
      body,
    });
    return {
      paymentId: res.payment_id,
      status: res.status,
      method: res.method,
      currency: res.currency,
      amountTendered: toNum(res.amount_tendered),
      amountApplied: toNum(res.amount_applied),
      amountBase: toNum(res.amount_base),
      receiptNo: res.receipt_no ?? null,
      change: res.change ?? null,
      billStatus: res.bill?.status,
      billBalance: res.bill?.balance !== undefined ? toNum(res.bill.balance) : undefined,
    };
  }
}

export const rmsApiClient = new RmsApiClient();
