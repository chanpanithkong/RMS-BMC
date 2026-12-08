import { getActiveLang } from '../lib/i18n';
import {
  CourseType,
  DiningTable,
  KitchenTicket,
  LiveOrderSummary,
  MenuItem,
  MenuVariantOption,
  OrderLineItem,
  RmsApiConfig,
  TableStatus,
  TicketStatus,
  WaiterStaff,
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
  version: number;
  order_type: string;
  order_status: string;
  kitchen_status: string;
  payment_status: string;
  table_id: string | null;
  table_code: string | null;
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
  is_active: boolean;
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
    variant: string;
    quantity: string | number;
    modifiers: string[];
    note: string | null;
    status: string;
    version: number;
  }[];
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

function mapTableState(serviceState: string, kitchenStatus?: string): TableStatus {
  if (serviceState === 'AwaitingPayment') return 'bill_requested';
  if (serviceState === 'Served' || kitchenStatus === 'Ready') return 'ready';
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
    };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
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
      const refreshed = await this.tryRefresh(config);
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

  private async tryRefresh(config: RmsApiConfig): Promise<boolean> {
    try {
      const data = await this.request<{ access_token: string }>(
        config,
        'POST',
        '/auth/refresh',
        { skipAuthRefresh: true },
      );
      this.setAuth(data.access_token);
      return true;
    } catch {
      return false;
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
    const wsBase = config.wsOrigin.replace(/\/$/, '');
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
  ): Promise<{
    tables: DiningTable[];
    menuItems: MenuItem[];
    categories: string[];
    orders: LiveOrderSummary[];
    tickets: KitchenTicket[];
  }> {
    const canViewOrders = permissions.length === 0 || permissions.includes('orders.view');
    const canViewTables = permissions.length === 0 || permissions.includes('tables.view');
    const canViewKitchen = permissions.length === 0 || permissions.includes('kitchen.view');

    const [areas, rawTables, feed, stations, openOrderIds] = await Promise.all([
      canViewTables
        ? this.request<RawAreaOut[]>(config, 'GET', normalizePath(config.diningAreasEndpoint))
        : Promise.resolve([] as RawAreaOut[]),
      canViewTables
        ? this.request<RawTableOut[]>(config, 'GET', normalizePath(config.tablesEndpoint))
        : Promise.resolve([] as RawTableOut[]),
      this.request<RawMenuFeed>(config, 'GET', normalizePath(config.menuEndpoint), {
        query: { channel: 'POS' },
      }),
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
    ]);

    const rawOrders = await Promise.all(
      openOrderIds.map((id) =>
        this.request<RawOrderOut>(
          config,
          'GET',
          `${normalizePath(config.ordersEndpoint)}/${id}`,
        ),
      ),
    );

    const orders: LiveOrderSummary[] = rawOrders.map((o) => ({
      id: o.id,
      orderNo: o.order_no,
      version: o.version,
      tableId: o.table_id,
      tableCode: o.table_code,
      orderStatus: o.order_status,
      kitchenStatus: o.kitchen_status,
      paymentStatus: o.payment_status,
      items: o.items.map((it) => ({
        lineId: it.id,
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
    }));

    const orderById = new Map(orders.map((o) => [o.id, o]));

    const areaMap = new Map(areas.map((a) => [a.id, a.name]));
    const tables: DiningTable[] = rawTables.map((t) => {
      const linkedOrder = t.open_order_id ? orderById.get(t.open_order_id) : undefined;
      return {
        id: t.id,
        number: t.table_code,
        zone: areaMap.get(t.dining_area_id) ?? 'Main Dining',
        diningAreaId: t.dining_area_id,
        capacity: t.capacity,
        guests: t.guest_count,
        status: mapTableState(t.service_state, linkedOrder?.kitchenStatus),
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
    const stationLists = await Promise.all(
      activeStations.map((s) =>
        this.request<RawTicketOut[]>(
          config,
          'GET',
          normalizePath(config.ticketStatusEndpoint, { code: s.code }),
        ).catch(() => [] as RawTicketOut[]),
      ),
    );

    const tickets: KitchenTicket[] = stationLists.flat().map((t) => {
      const linkedOrder = orderById.get(t.order_id);
      const items: OrderLineItem[] = t.items.map((it) => {
        const orderItem = linkedOrder?.items.find(
          (oi) => oi.lineId === it.order_item_id,
        );
        return {
          lineId: it.order_item_id,
          menuItemId: orderItem?.menuItemId ?? '',
          variantId: orderItem?.variantId,
          name:
            it.variant && it.variant !== 'Regular'
              ? `${it.name_en} (${it.variant})`
              : it.name_en,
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
          itemStatus: it.status,
        };
      });
      const subtotal = items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
      return {
        id: t.ticket_id,
        ticketNumber: `#${t.ticket_no} (${t.station_code}) · ${t.order_no}`,
        orderId: t.order_id,
        orderNo: t.order_no,
        stationCode: t.station_code,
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

    return { tables, menuItems, categories, orders, tickets };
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

  async fireDraftOrder(
    config: RmsApiConfig,
    table: DiningTable,
    draftItems: OrderLineItem[],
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

    let orderId = table.openOrderId ?? null;
    if (!orderId) {
      const created = await this.request<{ id: string }>(
        config,
        'POST',
        normalizePath(config.ordersEndpoint),
        {
          idempotent: true,
          body: {
            order_type: 'DineIn',
            table_id: table.id,
            guest_count: table.guests > 0 ? table.guests : 2,
            items: itemPayloads,
          },
        },
      );
      orderId = created.id;
    } else {
      await this.request(
        config,
        'POST',
        normalizePath(config.orderItemsEndpoint, { id: orderId }),
        { body: itemPayloads },
      );
    }

    await this.request(
      config,
      'POST',
      normalizePath(config.sendOrderEndpoint, { id: orderId }),
      { idempotent: true },
    );

    return { orderId };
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
  ): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/items/${encodeURIComponent(itemId)}/status`,
      { body: { status } },
    );
  }

  async bumpTicket(config: RmsApiConfig, ticketId: string): Promise<void> {
    await this.request(
      config,
      'POST',
      `/kitchen/tickets/${encodeURIComponent(ticketId)}/bump`,
    );
  }
}

export const rmsApiClient = new RmsApiClient();
