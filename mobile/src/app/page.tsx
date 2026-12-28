'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, UtensilsCrossed, X } from 'lucide-react';
import { DeliveriesView } from '../components/DeliveriesView';
import { DoorView } from '../components/DoorView';
import { DrawerView } from '../components/DrawerView';
import { FloorPlanView } from '../components/FloorPlanView';
import { KitchenQueueView } from '../components/KitchenQueueView';
import { MoveRequest } from '../components/MoveItemsModal';
import { OrderEntryView } from '../components/OrderEntryView';
import { PaymentSessionModal } from '../components/PaymentSessionModal';
import { StaffSignInView } from '../components/StaffSignInView';
import type { TablePlacement } from '../components/FloorMap';
import { TopBar } from '../components/TopBar';
import { WaiterPinModal } from '../components/WaiterPinModal';
import {
  DEFAULT_RMS_API_CONFIG,
  INITIAL_TABLES,
  INITIAL_TICKETS,
  MENU_ITEMS,
  WAITER_STAFF,
} from '../data/restaurantData';
import { useI18n } from '../lib/i18n';
import { RmsApiError, rmsApiClient } from '../services/rmsApi';
import {
  AppView,
  CashierSessionSummary,
  DeliveryCard,
  DiningTable,
  KitchenHistoryEntry,
  KitchenStationInfo,
  KitchenTicket,
  LiveOrderSummary,
  MenuItem,
  OrderLineItem,
  ReservationCard,
  TicketStatus,
  WaiterStaff,
  WaitingParty,
} from '../types/pos';

const DEMO_MODE_KEY = 'rms_mob_demo_username';
const ACTIVE_VIEW_KEY = 'rms_mob_active_view';

type SessionPhase = 'checking' | 'signed_out' | 'live' | 'demo';

function getAllowedViews(waiter: WaiterStaff, liveMode: boolean): AppView[] {
  if (!liveMode || !waiter.permissions || waiter.permissions.length === 0) {
    return ['floor', 'order', 'kitchen'];
  }
  const perms = waiter.permissions;
  const views: AppView[] = [];
  if (perms.includes('tables.view')) views.push('floor');
  if (perms.includes('orders.create') || perms.includes('orders.edit')) {
    views.push('order');
  }
  if (
    perms.includes('kitchen.view') ||
    perms.includes('kitchen.operate') ||
    perms.includes('kitchen.manage')
  ) {
    views.push('kitchen');
  }
  if (perms.includes('reservations.view')) views.push('door');
  if (perms.includes('delivery.view') || perms.includes('delivery.operate')) {
    views.push('delivery');
  }
  if (perms.includes('cash.operate')) views.push('drawer');
  return views;
}

function getDefaultView(waiter: WaiterStaff, liveMode: boolean): AppView {
  const allowed = getAllowedViews(waiter, liveMode);
  if (!allowed.includes('floor') && allowed.includes('kitchen')) {
    return 'kitchen';
  }
  return allowed[0] ?? 'floor';
}

function formatCurrentTime(): string {
  const now = new Date();
  return now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export default function WaiterTabletPage() {
  const { setLang, t } = useI18n();
  const [sessionPhase, setSessionPhase] = useState<SessionPhase>('checking');
  const [activeView, setActiveView] = useState<AppView>('floor');
  const [activeWaiter, setActiveWaiter] = useState<WaiterStaff>(
    WAITER_STAFF[0],
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [serverTables, setTables] = useState<DiningTable[]>([]);
  // A table can have several open orders (separate bills); the server names the newest, staff can pick another.
  const [chosenOrders, setChosenOrders] = useState<Record<string, string>>({});
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuCategories, setMenuCategories] = useState<string[]>([]);
  const [liveOrders, setLiveOrders] = useState<LiveOrderSummary[]>([]);
  const tables = useMemo(
    () =>
      serverTables.map((table) => {
        const chosen = liveOrders.find(
          (o) => o.id === chosenOrders[table.id] && o.tableId === table.id,
        );
        return chosen
          ? {
              ...table,
              openOrderId: chosen.id,
              openOrderTotal: chosen.totals.grandTotal,
            }
          : table;
      }),
    [serverTables, liveOrders, chosenOrders],
  );
  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
  const [kitchenStations, setKitchenStations] = useState<KitchenStationInfo[]>(
    [],
  );
  const [reservations, setReservations] = useState<ReservationCard[]>([]);
  const [waiting, setWaiting] = useState<WaitingParty[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryCard[]>([]);
  const [cashierSession, setCashierSession] =
    useState<CashierSessionSummary | null>(null);
  const [paymentModal, setPaymentModal] = useState<{
    isOpen: boolean;
    orderId: string | null;
    orderLabel?: string;
  }>({ isOpen: false, orderId: null });
  const [takeawayDrafts, setTakeawayDrafts] = useState<
    Record<string, OrderLineItem[]>
  >({});
  const [takeawayPickupName, setTakeawayPickupName] = useState<string>('');
  const [pendingAutoSendOrderId, setPendingAutoSendOrderId] = useState<
    string | null
  >(null);
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const apiConfig = DEFAULT_RMS_API_CONFIG;
  const isLiveMode = sessionPhase === 'live';

  const readyTicketCount = tickets.filter((t) => t.status === 'ready').length;

  const syncFromLiveServer = useCallback(
    async (waiterOverride?: WaiterStaff) => {
      const targetWaiter = waiterOverride ?? activeWaiter;
      setIsSyncing(true);
      try {
        const data = await rmsApiClient.fetchWorkspace(
          apiConfig,
          targetWaiter.permissions ?? [],
          targetWaiter.businessDate,
        );
        setTables((prev) => {
          const drafts = new Map(prev.map((t) => [t.id, t.draftItems]));
          return data.tables.map((t) => ({
            ...t,
            draftItems: drafts.get(t.id) ?? [],
          }));
        });
        setMenuItems(data.menuItems);
        setMenuCategories(data.categories);
        setLiveOrders(data.orders);
        setTickets(data.tickets);
        setKitchenStations(data.stations);
        setCashierSession(data.cashierSession);
        setReservations(data.reservations);
        setWaiting(data.waiting);
        setDeliveries(data.deliveries);
        setSelectedTableId((prevId) => {
          if (prevId === '__takeaway__' || prevId === '__counter__') {
            return prevId;
          }
          if (prevId.startsWith('__takeaway__:')) {
            const oid = prevId.slice('__takeaway__:'.length);
            if (data.orders.some((o) => o.id === oid)) return prevId;
            return '__takeaway__';
          }
          return data.tables.some((t) => t.id === prevId)
            ? prevId
            : data.tables[0]?.id ?? '';
        });
        setApiError(null);
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : 'Failed to sync with RMS-BMC.',
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [activeWaiter, apiConfig],
  );

  // The session ended while working: show the sign-in screen instead of failing on every sync.
  useEffect(() => {
    rmsApiClient.onSessionLost = () => {
      rmsApiClient.setAuth(null, null);
      setPaymentModal({ isOpen: false, orderId: null });
      setIsPinModalOpen(false);
      setSessionPhase((prev) => (prev === 'live' ? 'signed_out' : prev));
    };
    return () => {
      rmsApiClient.onSessionLost = null;
    };
  }, []);

  // Restore live or demo session once on initial mount
  useEffect(() => {
    let active = true;
    const savedView =
      typeof window !== 'undefined'
        ? (window.sessionStorage.getItem(ACTIVE_VIEW_KEY) as AppView | null)
        : null;
    if (savedView) setActiveView(savedView); // a view this person may not see falls back below

    const demoUsername =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem(DEMO_MODE_KEY)
        : null;

    void rmsApiClient
      .restoreSession(apiConfig)
      .then(async (res) => {
        if (!active) return;
        if (res) {
          if (typeof window !== 'undefined') {
            window.sessionStorage.removeItem(DEMO_MODE_KEY);
          }
          if (res.waiter.preferredLanguage) {
            setLang(res.waiter.preferredLanguage);
          }
          setActiveWaiter(res.waiter);
          const allowed = getAllowedViews(res.waiter, true);
          setActiveView((prev) =>
            allowed.includes(prev) ? prev : getDefaultView(res.waiter, true),
          );
          await syncFromLiveServer(res.waiter);
          if (!active) return;
          setSessionPhase((prev) => (prev === 'checking' ? 'live' : prev));
          return;
        }
        if (demoUsername) {
          const demoStaff =
            WAITER_STAFF.find((w) => w.username === demoUsername) ??
            WAITER_STAFF[0];
          setActiveWaiter(demoStaff);
          setTables(INITIAL_TABLES);
          setMenuItems(MENU_ITEMS);
          setTickets(INITIAL_TICKETS);
          setSelectedTableId(INITIAL_TABLES[2]?.id ?? '');
          setSessionPhase((prev) => (prev === 'checking' ? 'demo' : prev));
          return;
        }
        setSessionPhase((prev) => (prev === 'checking' ? 'signed_out' : prev));
      })
      .catch(() => {
        if (!active) return;
        if (demoUsername) {
          const demoStaff =
            WAITER_STAFF.find((w) => w.username === demoUsername) ??
            WAITER_STAFF[0];
          setActiveWaiter(demoStaff);
          setTables(INITIAL_TABLES);
          setMenuItems(MENU_ITEMS);
          setTickets(INITIAL_TICKETS);
          setSelectedTableId(INITIAL_TABLES[2]?.id ?? '');
          setSessionPhase((prev) => (prev === 'checking' ? 'demo' : prev));
          return;
        }
        setSessionPhase((prev) => (prev === 'checking' ? 'signed_out' : prev));
      });
    return () => {
      active = false;
    };
    // Run only once on mount so post-login waiter updates never re-trigger restoreSession
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && (sessionPhase === 'live' || sessionPhase === 'demo')) {
      window.sessionStorage.setItem(ACTIVE_VIEW_KEY, activeView);
    }
  }, [activeView, sessionPhase]);

  const stationCodesKey = kitchenStations.map((s) => s.code).join(',');

  // WebSocket realtime updates + periodic sync fallback when live
  useEffect(() => {
    if (!isLiveMode || !activeWaiter.branchId) return;
    const topics = [
      `branch:${activeWaiter.branchId}`,
      `tables:${activeWaiter.branchId}`,
      `user:${activeWaiter.id}`,
      ...stationCodesKey
        .split(',')
        .filter(Boolean)
        .map((code) => `station:${activeWaiter.branchId}:${code}`),
    ];
    const stopWs = rmsApiClient.connectRealtime(apiConfig, topics, () => {
      void syncFromLiveServer();
    });
    const ms = Math.max(4, apiConfig.pollIntervalSeconds) * 1000;
    const timer = window.setInterval(() => {
      void syncFromLiveServer();
    }, ms);
    return () => {
      stopWs();
      window.clearInterval(timer);
    };
  }, [
    isLiveMode,
    activeWaiter.branchId,
    activeWaiter.id,
    stationCodesKey,
    apiConfig,
    syncFromLiveServer,
  ]);

  const handleLivePinLogin = async (username: string, pin: string) => {
    const { waiter } = await rmsApiClient.loginWithPin(
      apiConfig,
      username,
      pin,
    );
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(DEMO_MODE_KEY);
    }
    if (waiter.preferredLanguage) {
      setLang(waiter.preferredLanguage);
    }
    setActiveWaiter(waiter);
    setTables([]);
    setMenuItems([]);
    setMenuCategories([]);
    setLiveOrders([]);
    setTickets([]);
    setKitchenStations([]);
    setCashierSession(null);
    setTakeawayDrafts({});
    setTakeawayPickupName('');
    setPendingAutoSendOrderId(null);
    setSelectedTableId('');
    await syncFromLiveServer(waiter);
    setSessionPhase('live');
    setActiveView(getDefaultView(waiter, true));
  };

  const handleLivePasswordLogin = async (username: string, password: string) => {
    const { waiter } = await rmsApiClient.loginWithPassword(
      apiConfig,
      username,
      password,
    );
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(DEMO_MODE_KEY);
    }
    if (waiter.preferredLanguage) {
      setLang(waiter.preferredLanguage);
    }
    setActiveWaiter(waiter);
    setTables([]);
    setMenuItems([]);
    setMenuCategories([]);
    setLiveOrders([]);
    setTickets([]);
    setKitchenStations([]);
    setCashierSession(null);
    setTakeawayDrafts({});
    setTakeawayPickupName('');
    setPendingAutoSendOrderId(null);
    setSelectedTableId('');
    await syncFromLiveServer(waiter);
    setSessionPhase('live');
    setActiveView(getDefaultView(waiter, true));
  };

  const handleSwitchToDemoWaiter = (waiter: WaiterStaff) => {
    rmsApiClient.setAuth(null, null);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(DEMO_MODE_KEY, waiter.username);
    }
    setSessionPhase('demo');
    setActiveWaiter(waiter);
    setActiveView('floor');
    setTables(INITIAL_TABLES);
    setMenuItems(MENU_ITEMS);
    setMenuCategories([]);
    setLiveOrders([]);
    setTickets(INITIAL_TICKETS);
    setSelectedTableId(INITIAL_TABLES[2].id);
    setApiError(null);
  };

  const handleLiveLogout = async () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(DEMO_MODE_KEY);
      window.sessionStorage.removeItem(ACTIVE_VIEW_KEY);
    }
    if (isLiveMode) {
      await rmsApiClient.logout(apiConfig);
    } else {
      rmsApiClient.setAuth(null, null);
    }
    setActiveWaiter(WAITER_STAFF[0]);
    setTables([]);
    setMenuItems([]);
    setMenuCategories([]);
    setLiveOrders([]);
    setTickets([]);
    setKitchenStations([]);
    setCashierSession(null);
    setTakeawayDrafts({});
    setTakeawayPickupName('');
    setPendingAutoSendOrderId(null);
    setPaymentModal({ isOpen: false, orderId: null });
    setSelectedTableId('');
    setApiError(null);
    setSessionPhase('signed_out');
  };

  const handleSeatTable = async (tableId: string, guestCount: number) => {
    if (isLiveMode) {
      try {
        await rmsApiClient.seatTable(apiConfig, tableId, guestCount);
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : 'Failed to seat table.',
        );
      }
      return;
    }

    setTables((prev) =>
      prev.map((table) =>
        table.id === tableId
          ? {
              ...table,
              guests: guestCount,
              status: 'seated',
              assignedWaiterId: activeWaiter.id,
              seatedAt: formatCurrentTime(),
            }
          : table,
      ),
    );
  };

  const handleOpenOrderEntry = (tableId: string) => {
    setSelectedTableId(tableId);
    setActiveView('order');
  };

  const handleRequestBill = async (tableId: string) => {
    if (isLiveMode) {
      try {
        await rmsApiClient.setTableState(
          apiConfig,
          tableId,
          'AwaitingPayment',
        );
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : 'Failed to request bill.',
        );
      }
      return;
    }

    setTables((prev) =>
      prev.map((table) =>
        table.id === tableId ? { ...table, status: 'bill_requested' } : table,
      ),
    );
  };

  /** Same place and shape as the back office's area editor. Throws, so the window stays open. */
  const handleArrangeTables = async (places: TablePlacement[]) => {
    try {
      for (const place of places) {
        await rmsApiClient.placeTable(apiConfig, place);
      }
    } finally {
      await syncFromLiveServer();
    }
  };

  const handleCloseTable = async (tableId: string) => {
    const table = tables.find((t) => t.id === tableId);
    if (isLiveMode) {
      const linkedOrder =
        (table?.openOrderId
          ? liveOrders.find((o) => o.id === table.openOrderId)
          : undefined) ??
        liveOrders.find(
          (o) => o.tableId === tableId && o.paymentStatus !== 'Paid',
        ) ??
        liveOrders.find((o) => o.tableId === tableId);
      const separateBill = liveOrders.some(
        (o) =>
          o.tableId === tableId &&
          o.id !== linkedOrder?.id &&
          o.paymentStatus !== 'Paid' &&
          o.totals.grandTotal > 0,
      );
      const hasUnpaid = separateBill || (linkedOrder
        ? linkedOrder.paymentStatus !== 'Paid' &&
          (linkedOrder.items.some((i) => i.itemStatus !== 'Cancelled') ||
            linkedOrder.totals.balance > 0 ||
            linkedOrder.totals.grandTotal > 0)
        : (table?.openOrderTotal ?? 0) > 0);
      if (hasUnpaid) {
        setApiError(t('Take payment before closing table'));
        return;
      }
      try {
        if (table?.rawServiceState && table.rawServiceState !== 'Cleaning') {
          await rmsApiClient.setTableState(apiConfig, tableId, 'Cleaning');
        }
        await rmsApiClient.setTableState(apiConfig, tableId, 'Available');
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : 'Failed to close table.',
        );
      }
      return;
    }

    const hasDemoUnpaid =
      Boolean(table && table.draftItems.length > 0) ||
      tickets.some((tk) => tk.tableId === tableId && tk.status !== 'completed') ||
      (table?.openOrderTotal ?? 0) > 0;
    if (hasDemoUnpaid) {
      setApiError(t('Take payment before closing table'));
      return;
    }

    setTables((prev) =>
      prev.map((table) =>
        table.id === tableId
          ? {
              ...table,
              guests: 0,
              status: 'open',
              assignedWaiterId: null,
              seatedAt: null,
              draftItems: [],
            }
          : table,
      ),
    );
    setTickets((prev) => prev.filter((ticket) => ticket.tableId !== tableId));
  };

  const mergeDraftItem = (
    draftItems: OrderLineItem[],
    incoming: Omit<OrderLineItem, 'lineId'>,
  ): OrderLineItem[] => {
    const canMerge =
      incoming.selectedModifiers.length === 0 &&
      incoming.notes === '' &&
      !incoming.holdCourse;

    const existingIndex = canMerge
      ? draftItems.findIndex(
          (line) =>
            line.menuItemId === incoming.menuItemId &&
            line.variantId === incoming.variantId &&
            line.seatNumber === incoming.seatNumber &&
            line.course === incoming.course &&
            line.selectedModifiers.length === 0 &&
            line.notes === '' &&
            !line.holdCourse,
        )
      : -1;

    if (existingIndex >= 0) {
      return draftItems.map((line, idx) =>
        idx === existingIndex
          ? { ...line, quantity: line.quantity + incoming.quantity }
          : line,
      );
    }
    return [
      ...draftItems,
      {
        ...incoming,
        lineId: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      },
    ];
  };

  const handleAddDraftItem = (
    tableId: string,
    incoming: Omit<OrderLineItem, 'lineId'>,
  ) => {
    if (tableId === '__counter__' || tableId.startsWith('__takeaway__')) {
      setTakeawayDrafts((prev) => ({
        ...prev,
        [tableId]: mergeDraftItem(prev[tableId] ?? [], incoming),
      }));
      return;
    }
    setTables((prev) =>
      prev.map((table) => {
        if (table.id !== tableId) return table;
        const nextDraft = mergeDraftItem(table.draftItems, incoming);

        const nextStatus = table.status === 'open' ? 'seated' : table.status;
        const nextGuests = table.guests === 0 ? 2 : table.guests;
        const nextSeatedAt = table.seatedAt ?? formatCurrentTime();
        const nextWaiter = table.assignedWaiterId ?? activeWaiter.id;

        return {
          ...table,
          status: nextStatus,
          guests: nextGuests,
          seatedAt: nextSeatedAt,
          assignedWaiterId: nextWaiter,
          draftItems: nextDraft,
        };
      }),
    );
  };

  const handleUpdateDraftQty = (
    tableId: string,
    lineId: string,
    delta: number,
  ) => {
    if (tableId === '__counter__' || tableId.startsWith('__takeaway__')) {
      setTakeawayDrafts((prev) => ({
        ...prev,
        [tableId]: (prev[tableId] ?? [])
          .map((line) =>
            line.lineId === lineId
              ? { ...line, quantity: line.quantity + delta }
              : line,
          )
          .filter((line) => line.quantity > 0),
      }));
      return;
    }
    setTables((prev) =>
      prev.map((table) => {
        if (table.id !== tableId) return table;
        const nextDraft = table.draftItems
          .map((line) =>
            line.lineId === lineId
              ? { ...line, quantity: line.quantity + delta }
              : line,
          )
          .filter((line) => line.quantity > 0);
        return { ...table, draftItems: nextDraft };
      }),
    );
  };

  const handleToggleHoldItem = (tableId: string, lineId: string) => {
    if (tableId === '__counter__' || tableId.startsWith('__takeaway__')) {
      setTakeawayDrafts((prev) => ({
        ...prev,
        [tableId]: (prev[tableId] ?? []).map((line) =>
          line.lineId === lineId
            ? { ...line, holdCourse: !line.holdCourse }
            : line,
        ),
      }));
      return;
    }
    setTables((prev) =>
      prev.map((table) => {
        if (table.id !== tableId) return table;
        return {
          ...table,
          draftItems: table.draftItems.map((line) =>
            line.lineId === lineId
              ? { ...line, holdCourse: !line.holdCourse }
              : line,
          ),
        };
      }),
    );
  };

  const handleClearDraft = (tableId: string) => {
    if (tableId === '__counter__' || tableId.startsWith('__takeaway__')) {
      setTakeawayDrafts((prev) => {
        const next = { ...prev };
        delete next[tableId];
        return next;
      });
      return;
    }
    setTables((prev) =>
      prev.map((table) =>
        table.id === tableId ? { ...table, draftItems: [] } : table,
      ),
    );
  };

  const buildTakeawayTables = (): DiningTable[] => {
    const activeTakeaways = liveOrders.filter(
      (o) =>
        !o.tableId &&
        (o.orderType === 'Takeaway' || !o.tableCode) &&
        o.paymentStatus === 'Unpaid',
    );
    const existingSlots: DiningTable[] = activeTakeaways.map((o) => {
      const slotId = `__takeaway__:${o.id}`;
      return {
        id: slotId,
        number: o.pickupName || `#${o.orderNo}`,
        zone: 'Takeaway',
        capacity: 1,
        guests: 1,
        status: o.paymentStatus === 'Paid' ? 'open' : 'ordered',
        openOrderId: o.id,
        openOrderTotal: o.totals.grandTotal,
        assignedWaiterId: activeWaiter.id,
        seatedAt: null,
        draftItems: takeawayDrafts[slotId] ?? [],
      };
    });
    const newSlot: DiningTable = {
      id: '__takeaway__',
      number: t('New Takeaway'),
      zone: 'Takeaway',
      capacity: 1,
      guests: 1,
      status: 'seated',
      openOrderId: null,
      assignedWaiterId: activeWaiter.id,
      seatedAt: null,
      draftItems: takeawayDrafts['__takeaway__'] ?? [],
    };
    return [newSlot, ...existingSlots];
  };

  const handleFireOrder = async (
    tableId: string,
    options?: { pickupName?: string; payFirst?: boolean },
  ): Promise<boolean> => {
    const takeawaySlots = buildTakeawayTables();
    const isTakeawaySlot =
      tableId === '__counter__' || tableId.startsWith('__takeaway__');
    const targetTable = isTakeawaySlot
      ? takeawaySlots.find((t) => t.id === tableId)
      : tables.find((t) => t.id === tableId);
    if (!targetTable || targetTable.draftItems.length === 0) return false;

    if (isLiveMode) {
      setIsSubmitting(true);
      try {
        const res = await rmsApiClient.fireDraftOrder(
          apiConfig,
          targetTable,
          targetTable.draftItems,
          {
            pickupName: options?.pickupName,
            sendNow: !options?.payFirst,
          },
        );
        if (isTakeawaySlot) {
          setTakeawayDrafts((prev) => {
            const next = { ...prev };
            delete next[tableId];
            return next;
          });
          setTakeawayPickupName('');
          if (tableId === '__takeaway__') {
            setSelectedTableId(
              options?.payFirst ? `__takeaway__:${res.orderId}` : '__takeaway__',
            );
          }
        } else {
          setTables((prev) =>
            prev.map((table) =>
              table.id === tableId ? { ...table, draftItems: [] } : table,
            ),
          );
        }
        await syncFromLiveServer();
        if (options?.payFirst) {
          const label =
            options.pickupName?.trim() || targetTable.number || t('Takeaway');
          setPendingAutoSendOrderId(res.orderId);
          setPaymentModal({
            isOpen: true,
            orderId: res.orderId,
            orderLabel: `${t('Takeaway')} · ${label}`,
          });
        }
        return true;
      } catch (err) {
        const createdOrderId =
          err && typeof err === 'object'
            ? (err as { createdOrderId?: string }).createdOrderId
            : undefined;
        if (
          err instanceof RmsApiError &&
          err.code === 'PAYMENT_REQUIRED_FIRST' &&
          createdOrderId
        ) {
          setTakeawayDrafts((prev) => {
            const next = { ...prev };
            delete next[tableId];
            return next;
          });
          setTakeawayPickupName('');
          setSelectedTableId(`__takeaway__:${createdOrderId}`);
          await syncFromLiveServer();
          setPendingAutoSendOrderId(createdOrderId);
          setPaymentModal({
            isOpen: true,
            orderId: createdOrderId,
            orderLabel: `${t('Takeaway')} · ${options?.pickupName?.trim() || targetTable.number}`,
          });
          return false;
        }
        // The server answers 404 for an order that belongs to another waiter.
        const ownedByOther =
          err instanceof RmsApiError &&
          err.status === 404 &&
          Boolean(targetTable.openOrderId) &&
          !liveOrders.some((o) => o.id === targetTable.openOrderId);
        setApiError(
          ownedByOther
            ? t(
                "Another staff member opened this table's order. Ask them, a cashier or a supervisor to add items.",
              )
            : err instanceof Error
              ? err.message
              : 'Failed to fire order to RMS-BMC.',
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    }

    const subtotal = targetTable.draftItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0,
    );
    const nextOrderNumber = 4084 + tickets.length;

    const newTicket: KitchenTicket = {
      id: `k-${Date.now()}`,
      ticketNumber: `ORD-${nextOrderNumber}`,
      tableId: targetTable.id,
      tableNumber: targetTable.number,
      waiterName: activeWaiter.name,
      firedAt: formatCurrentTime(),
      elapsedMinutes: 0,
      status: 'queued',
      subtotal,
      items: targetTable.draftItems,
    };

    setTickets((prev) => [newTicket, ...prev]);
    setTables((prev) =>
      prev.map((table) =>
        table.id === tableId
          ? {
              ...table,
              status: 'ordered',
              assignedWaiterId: table.assignedWaiterId ?? activeWaiter.id,
              seatedAt: table.seatedAt ?? formatCurrentTime(),
              guests: table.guests === 0 ? 2 : table.guests,
              draftItems: [],
            }
          : table,
      ),
    );
    return true;
  };

  const handleUpdateTicketStatus = async (
    ticketId: string,
    nextStatus: TicketStatus,
  ) => {
    if (isLiveMode) {
      const ticket = tickets.find((t) => t.id === ticketId);
      if (!ticket) return;
      try {
        if (nextStatus === 'served' && ticket.orderId) {
          const serveIds = ticket.items
            .filter((i) => !i.itemStatus || i.itemStatus === 'Ready')
            .map((i) => i.lineId);
          await rmsApiClient.serveTicket(
            apiConfig,
            ticket.orderId,
            serveIds.length > 0 ? serveIds : ticket.items.map((i) => i.lineId),
          );
        } else if (nextStatus === 'ready') {
          await rmsApiClient.bumpTicket(apiConfig, ticket.id);
        } else if (nextStatus === 'preparing') {
          for (const item of ticket.items) {
            if (item.itemStatus === 'Sent') {
              await rmsApiClient.updateKitchenItemStatus(
                apiConfig,
                item.lineId,
                'InPreparation',
                item.version,
              );
            }
          }
        }
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Failed to update ticket status.',
        );
      }
      return;
    }

    const updatedTickets = tickets.map((t) =>
      t.id === ticketId ? { ...t, status: nextStatus } : t,
    );
    setTickets(updatedTickets);

    const changed = tickets.find((t) => t.id === ticketId);
    if (!changed) return;

    const siblingTickets = updatedTickets.filter(
      (t) => t.tableId === changed.tableId,
    );
    const hasReady = siblingTickets.some((t) => t.status === 'ready');
    const hasPreparing = siblingTickets.some(
      (t) => t.status === 'queued' || t.status === 'preparing',
    );

    setTables((prev) =>
      prev.map((table) => {
        if (table.id !== changed.tableId) return table;
        if (table.status === 'bill_requested') return table;
        if (hasReady) return { ...table, status: 'ready' };
        if (hasPreparing) return { ...table, status: 'ordered' };
        return { ...table, status: 'seated' };
      }),
    );
  };

  const handleMoveItems = async (
    orderId: string,
    request: MoveRequest,
  ): Promise<boolean> => {
    try {
      const target =
        request.kind === 'merge'
          ? await rmsApiClient.mergeOrders(
              apiConfig,
              orderId,
              request.fromOrderId,
            )
          : await rmsApiClient.moveOrderItems(
              apiConfig,
              orderId,
              request.items,
              request.to,
            );
      await syncFromLiveServer();
      const tableId = target.tableId;
      if (tableId) {
        setChosenOrders((prev) => ({ ...prev, [tableId]: target.orderId }));
        setSelectedTableId(tableId);
      } else {
        setSelectedTableId(`__takeaway__:${target.orderId}`);
      }
      return true;
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Failed to move the items.',
      );
      return false;
    }
  };

  const handleServeTable = async (tableId: string) => {
    if (isLiveMode) {
      const order = tableId.startsWith('__takeaway__:')
        ? liveOrders.find(
            (o) => o.id === tableId.slice('__takeaway__:'.length),
          )
        : (() => {
            const targetTable = tables.find((t) => t.id === tableId);
            return targetTable?.openOrderId
              ? liveOrders.find((o) => o.id === targetTable.openOrderId)
              : liveOrders.find((o) => o.tableId === tableId);
          })();
      if (!order) return;
      const readyIds = order.items
        .filter((i) => i.itemStatus === 'Ready')
        .map((i) => i.lineId);
      try {
        await rmsApiClient.serveTicket(
          apiConfig,
          order.id,
          readyIds.length > 0 ? readyIds : undefined,
        );
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Failed to mark order as served.',
        );
      }
      return;
    }

    const updatedTickets = tickets.map((t) =>
      t.tableId === tableId && t.status === 'ready'
        ? { ...t, status: 'served' as TicketStatus }
        : t,
    );
    setTickets(updatedTickets);
    const hasPreparing = updatedTickets.some(
      (t) =>
        t.tableId === tableId &&
        (t.status === 'queued' || t.status === 'preparing'),
    );
    setTables((prev) =>
      prev.map((table) => {
        if (table.id !== tableId || table.status === 'bill_requested') {
          return table;
        }
        return { ...table, status: hasPreparing ? 'ordered' : 'seated' };
      }),
    );
  };

  const handleToggleItemStatus = async (
    ticketId: string,
    item: OrderLineItem,
  ) => {
    const current = item.itemStatus ?? 'Sent';
    const next = current === 'Sent' ? 'InPreparation' : 'Ready';
    if (isLiveMode) {
      try {
        await rmsApiClient.updateKitchenItemStatus(
          apiConfig,
          item.lineId,
          next,
          item.version,
        );
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Failed to update kitchen item status.',
        );
      }
      return;
    }

    setTickets((prev) =>
      prev.map((tk) => {
        if (tk.id !== ticketId) return tk;
        const nextItems = tk.items.map((it) =>
          it.lineId === item.lineId ? { ...it, itemStatus: next } : it,
        );
        const allReady = nextItems.every((it) => it.itemStatus === 'Ready');
        return {
          ...tk,
          status: allReady ? 'ready' : 'preparing',
          items: nextItems,
        };
      }),
    );
  };

  const handleTogglePriority = async (
    ticketId: string,
    nextPriority: number,
  ) => {
    if (isLiveMode) {
      try {
        await rmsApiClient.setTicketPriority(apiConfig, ticketId, nextPriority);
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Failed to update ticket priority.',
        );
      }
      return;
    }

    setTickets((prev) =>
      prev.map((tk) =>
        tk.id === ticketId ? { ...tk, priority: nextPriority } : tk,
      ),
    );
  };

  const handleRecallTicket = async (ticketId: string) => {
    if (!isLiveMode) return;
    try {
      await rmsApiClient.recallTicket(apiConfig, ticketId);
      await syncFromLiveServer();
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Failed to recall kitchen ticket.',
      );
    }
  };

  const handleScreenAlive = useCallback(
    (stationCodes: string[]) =>
      rmsApiClient
        .reportKitchenScreen(apiConfig, stationCodes)
        .catch(() => undefined), // silence is the signal: the printer takes over
    [apiConfig],
  );

  const handleLoadKitchenHistory = useCallback(
    async (stationCode?: string): Promise<KitchenHistoryEntry[]> => {
      if (!isLiveMode) {
        return tickets
          .filter((tk) => tk.status === 'served')
          .map((tk, idx) => ({
            ticketId: tk.id,
            ticketNo: idx + 1,
            stationCode: tk.stationCode ?? 'HOT',
            orderId: tk.orderId ?? tk.id,
            orderNo: tk.orderNo ?? tk.ticketNumber,
            orderType: 'DineIn',
            where: tk.tableNumber,
            items: tk.items.map((i) => `${i.quantity}x ${i.name}`).join(', '),
            cancelledItems: 0,
            priority: tk.priority ?? 0,
            createdAt: '',
            bumpedAt: '',
            prepSeconds: tk.elapsedMinutes * 60,
            orderOpen: true,
          }));
      }
      try {
        return await rmsApiClient.fetchKitchenHistory(apiConfig, stationCode);
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Failed to load kitchen history.',
        );
        return [];
      }
    },
    [isLiveMode, apiConfig, tickets],
  );

  const handleRecordWaste = async (
    itemId: string,
    outcome: 'Wastage' | 'Reusable',
  ) => {
    if (!isLiveMode) return;
    try {
      await rmsApiClient.recordWasteOutcome(apiConfig, itemId, outcome);
      await syncFromLiveServer();
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Failed to record waste outcome.',
      );
    }
  };

  const handleToggleMenuAvailability = async (
    itemId: string,
    available: boolean,
    reason?: string,
  ) => {
    if (isLiveMode) {
      try {
        await rmsApiClient.setMenuAvailability(
          apiConfig,
          itemId,
          available,
          available ? undefined : reason,
        );
        await syncFromLiveServer();
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Failed to update menu item availability.',
        );
      }
      return;
    }

    setMenuItems((prev) =>
      prev.map((m) =>
        m.id === itemId
          ? {
              ...m,
              available,
              unavailableReason: available
                ? null
                : reason?.trim() || 'Sold out',
            }
          : m,
      ),
    );
  };

  if (sessionPhase === 'checking') {
    return (
      <div className="min-h-screen bg-[var(--pos-bg)] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-zinc-600">
          <span className="w-11 h-11 rounded-2xl bg-brand-900 text-white flex items-center justify-center shadow-xs">
            <UtensilsCrossed className="w-5 h-5" />
          </span>
          <p className="text-sm font-medium">{t('Checking RMS-BMC session...')}</p>
        </div>
      </div>
    );
  }

  if (sessionPhase === 'signed_out') {
    return (
      <StaffSignInView
        staff={WAITER_STAFF}
        apiBaseUrl={apiConfig.baseUrl}
        webAppUrl={apiConfig.webAppUrl}
        onLivePinLogin={handleLivePinLogin}
        onLivePasswordLogin={handleLivePasswordLogin}
        onEnterDemoMode={handleSwitchToDemoWaiter}
      />
    );
  }

  const allowedViews = getAllowedViews(activeWaiter, isLiveMode);
  const canViewTables =
    !isLiveMode || (activeWaiter.permissions?.includes('tables.view') ?? false);
  const canOperateTables =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('tables.operate') ?? false);
  const canCreateOrders =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('orders.create') ?? false);
  const canEditOrders =
    !isLiveMode || (activeWaiter.permissions?.includes('orders.edit') ?? false);
  const canOperateKitchen =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('kitchen.operate') ?? false);
  const canManageKitchen =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('kitchen.manage') ?? false);
  const canServeOrders = canEditOrders;
  const canMoveItems =
    isLiveMode &&
    (activeWaiter.permissions?.includes('orders.transfer') ?? false);
  const canCreatePayments =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('payments.create') ?? false);
  const canOperateCash =
    isLiveMode && (activeWaiter.permissions?.includes('cash.operate') ?? false);
  const canManageAvailability =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('menu.availability') ?? false);
  const canRecordWastage =
    !isLiveMode ||
    ((activeWaiter.permissions?.includes('kitchen.operate') ?? false) &&
      (activeWaiter.permissions?.includes('inventory.wastage') ?? false));

  const has = (permission: string) =>
    isLiveMode && (activeWaiter.permissions?.includes(permission) ?? false);
  const canManageDelivery = has('delivery.manage');

  const effectiveView = allowedViews.includes(activeView)
    ? activeView
    : getDefaultView(activeWaiter, isLiveMode);

  const handleServeDirectOrder = async (orderId: string) => {
    if (!isLiveMode) return;
    const order = liveOrders.find((o) => o.id === orderId);
    if (!order) return;
    const readyIds = order.items
      .filter((i) => i.itemStatus === 'Ready')
      .map((i) => i.lineId);
    try {
      await rmsApiClient.serveTicket(
        apiConfig,
        order.id,
        readyIds.length > 0 ? readyIds : undefined,
      );
      await syncFromLiveServer();
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'Failed to mark order as served.',
      );
    }
  };

  const handlePaymentModalCompleted = async () => {
    const oid = pendingAutoSendOrderId ?? paymentModal.orderId;
    if (oid && isLiveMode) {
      const targetOrder = liveOrders.find((o) => o.id === oid);
      const hasPending =
        oid === pendingAutoSendOrderId ||
        Boolean(targetOrder?.items.some((i) => i.itemStatus === 'Pending'));
      if (hasPending) {
        try {
          await rmsApiClient.sendOrder(apiConfig, oid);
          setPendingAutoSendOrderId(null);
        } catch {
          // Order may not be fully paid yet (split/partial) — wait until balance clears
        }
      }
    }
    await syncFromLiveServer();
  };

  const takeawayTables = buildTakeawayTables();
  const orderEntryTables: DiningTable[] = !canViewTables
    ? canCreateOrders || canEditOrders
      ? takeawayTables
      : []
    : canCreateOrders || canEditOrders
      ? [...tables, ...takeawayTables]
      : tables;

  return (
    <div
      className={`min-h-dvh overflow-x-clip text-zinc-950 ${
        effectiveView === 'kitchen' ? 'bg-[#18181b]' : 'bg-[var(--pos-bg)]'
      } ${allowedViews.length > 4 ? '[--bar:128px] 2xl:[--bar:74px]' : '[--bar:74px]'} ${allowedViews.length > 1 ? 'pb-[calc(58px+env(safe-area-inset-bottom))] md:pb-0' : ''}`}
    >
      <TopBar
        activeView={effectiveView}
        allowedViews={allowedViews}
        onSelectView={setActiveView}
        activeWaiter={activeWaiter}
        readyCount={readyTicketCount}
        isLiveMode={isLiveMode}
        isSyncing={isSyncing}
        webAppUrl={apiConfig.webAppUrl}
        canOperateCash={canOperateCash}
        cashierSession={cashierSession}
        waitingCount={waiting.length}
        deliveryCount={
          deliveries.filter((d) =>
            canManageDelivery
              ? ['PendingAssignment', 'Failed'].includes(d.status)
              : d.status !== 'Delivered',
          ).length
        }
        onOpenCashSession={() => setActiveView('drawer')}
        onRefreshSync={() => void syncFromLiveServer()}
        onOpenPinModal={() => setIsPinModalOpen(true)}
        onSignOut={() => void handleLiveLogout()}
      />

      {apiError && (
        <div className="px-3 sm:px-4 pt-4">
          <div className="bg-red-50 border border-red-200 text-red-900 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{apiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setApiError(null)}
              aria-label="Dismiss error"
              className="p-1 rounded-lg hover:bg-red-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {allowedViews.length === 0 ? (
        <main className="max-w-[900px] mx-auto px-4 sm:px-6 py-12">
          <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center shadow-xs space-y-4">
            <h1 className="text-lg font-bold text-zinc-950">
              {t('No Tablet Workspace for This Role')}
            </h1>
            <p className="text-sm text-zinc-600">
              {t('Your role ({role}) operates in the Back Office web portal.', {
                role: activeWaiter.role,
              })}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <a
                href={apiConfig.webAppUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs font-semibold inline-flex items-center"
              >
                {t('Open Back Office')}
              </a>
              <button
                type="button"
                onClick={() => setIsPinModalOpen(true)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700"
              >
                {t('Staff Sign-In & Waiter Switch')}
              </button>
            </div>
          </div>
        </main>
      ) : (
        <>
          {effectiveView === 'floor' && (
            <FloorPlanView
              tables={tables}
              tickets={tickets}
              orders={liveOrders}
              staff={WAITER_STAFF}
              selectedTableId={selectedTableId}
              activeWaiter={activeWaiter}
              isLiveMode={isLiveMode}
              canOperateTables={canOperateTables}
              canCreateOrders={canCreateOrders}
              canEditOrders={canEditOrders}
              canServeOrders={canServeOrders}
              canCreatePayments={isLiveMode && canCreatePayments}
              onSelectTable={setSelectedTableId}
              onSelectOrder={(tableId, orderId) =>
                setChosenOrders((prev) => ({ ...prev, [tableId]: orderId }))
              }
              onSeatTable={handleSeatTable}
              onOpenOrderEntry={handleOpenOrderEntry}
              onServeReady={handleServeTable}
              onPayOrder={(orderId, tableLabel) =>
                setPaymentModal({ isOpen: true, orderId, orderLabel: tableLabel })
              }
              onRequestBill={handleRequestBill}
              onCloseTable={handleCloseTable}
              onStartTakeaway={() => {
                setSelectedTableId('__takeaway__');
                setActiveView('order');
              }}
              onOpenTakeawayOrder={(orderId) => {
                setSelectedTableId(`__takeaway__:${orderId}`);
                setActiveView('order');
              }}
              onServeOrder={handleServeDirectOrder}
              onArrange={
                isLiveMode && has('tables.manage')
                  ? handleArrangeTables
                  : undefined
              }
            />
          )}

          {effectiveView === 'order' && (
            <OrderEntryView
              tables={orderEntryTables}
              selectedTableId={
                !canViewTables &&
                orderEntryTables.length > 0 &&
                !selectedTableId.startsWith('__takeaway__')
                  ? orderEntryTables[0].id
                  : selectedTableId
              }
              menuItems={menuItems}
              menuCategories={menuCategories}
              tickets={tickets}
              orders={liveOrders}
              activeWaiter={activeWaiter}
              apiConfig={apiConfig}
              isLiveMode={isLiveMode}
              canEditOrders={canCreateOrders || canEditOrders}
              canServeOrders={canServeOrders}
              canCreatePayments={isLiveMode && canCreatePayments}
              isSubmitting={isSubmitting}
              pickupName={takeawayPickupName}
              onChangePickupName={setTakeawayPickupName}
              onSelectTable={setSelectedTableId}
              onAddDraftItem={handleAddDraftItem}
              onUpdateDraftQty={handleUpdateDraftQty}
              onToggleHoldItem={handleToggleHoldItem}
              onClearDraft={handleClearDraft}
              onFireOrder={handleFireOrder}
              onServeReady={handleServeTable}
              onPayOrder={(orderId, label) =>
                setPaymentModal({ isOpen: true, orderId, orderLabel: label })
              }
              onSelectOrder={(tableId, orderId) =>
                setChosenOrders((prev) => ({ ...prev, [tableId]: orderId }))
              }
              onMoveItems={canMoveItems ? handleMoveItems : undefined}
            />
          )}

          {effectiveView === 'kitchen' && (
            <div className="fo-dark">
            <KitchenQueueView
              tickets={tickets}
              stations={kitchenStations}
              menuItems={menuItems}
              isLiveMode={isLiveMode}
              canOperateKitchen={canOperateKitchen}
              canManageKitchen={canManageKitchen}
              canServeOrders={canServeOrders}
              canManageAvailability={canManageAvailability}
              canRecordWastage={canRecordWastage}
              onUpdateTicketStatus={handleUpdateTicketStatus}
              onToggleItemStatus={handleToggleItemStatus}
              onTogglePriority={handleTogglePriority}
              onRecallTicket={handleRecallTicket}
              onLoadHistory={handleLoadKitchenHistory}
              onRecordWaste={handleRecordWaste}
              onToggleMenuAvailability={handleToggleMenuAvailability}
              onScreenAlive={handleScreenAlive}
            />
            </div>
          )}

          {effectiveView === 'door' && (
            <DoorView
              reservations={reservations}
              waiting={waiting}
              tables={tables}
              apiConfig={apiConfig}
              canManage={has('reservations.manage')}
              canSeat={
                has('reservations.manage') && canCreateOrders && canViewTables
              }
              onChanged={() => syncFromLiveServer()}
            />
          )}

          {effectiveView === 'delivery' && (
            <DeliveriesView
              deliveries={deliveries}
              apiConfig={apiConfig}
              seesAll={has('delivery.view')}
              canManage={canManageDelivery}
              isRider={has('delivery.operate') && !has('delivery.view')}
              canTakePayment={canCreatePayments}
              onPay={(orderId, orderLabel) =>
                setPaymentModal({ isOpen: true, orderId, orderLabel })
              }
              onChanged={() => syncFromLiveServer()}
            />
          )}

          {effectiveView === 'drawer' && (
            <DrawerView
              session={cashierSession}
              apiConfig={apiConfig}
              onSessionChanged={setCashierSession}
              onChanged={() => syncFromLiveServer()}
            />
          )}
        </>
      )}

      <PaymentSessionModal
        isOpen={paymentModal.isOpen}
        orderId={paymentModal.orderId}
        orderLabel={paymentModal.orderLabel}
        apiConfig={apiConfig}
        cashierSession={cashierSession}
        canOperateCash={canOperateCash}
        canCreatePayments={canCreatePayments}
        onSessionChanged={setCashierSession}
        onPaymentCompleted={handlePaymentModalCompleted}
        onClose={() => {
          const closingOid = paymentModal.orderId;
          setPendingAutoSendOrderId(null);
          setPaymentModal({ isOpen: false, orderId: null });
          if (closingOid && selectedTableId === `__takeaway__:${closingOid}`) {
            const closedOrder = liveOrders.find((o) => o.id === closingOid);
            if (!closedOrder || closedOrder.paymentStatus !== 'Unpaid') {
              setSelectedTableId('__takeaway__');
            }
          }
        }}
      />

      <WaiterPinModal
        isOpen={isPinModalOpen}
        staff={WAITER_STAFF}
        activeWaiter={activeWaiter}
        isLiveMode={isLiveMode}
        apiBaseUrl={apiConfig.baseUrl}
        onLivePinLogin={handleLivePinLogin}
        onLivePasswordLogin={handleLivePasswordLogin}
        onSwitchToDemoWaiter={handleSwitchToDemoWaiter}
        onLiveLogout={handleLiveLogout}
        onClose={() => setIsPinModalOpen(false)}
      />
    </div>
  );
}
