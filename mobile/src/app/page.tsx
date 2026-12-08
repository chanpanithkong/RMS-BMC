'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, UtensilsCrossed, X } from 'lucide-react';
import { FloorPlanView } from '../components/FloorPlanView';
import { KitchenQueueView } from '../components/KitchenQueueView';
import { OrderEntryView } from '../components/OrderEntryView';
import { StaffSignInView } from '../components/StaffSignInView';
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
import { rmsApiClient } from '../services/rmsApi';
import {
  AppView,
  DiningTable,
  KitchenTicket,
  LiveOrderSummary,
  MenuItem,
  OrderLineItem,
  TicketStatus,
  WaiterStaff,
} from '../types/pos';

const DEMO_MODE_KEY = 'rms_mob_demo_username';
const ACTIVE_VIEW_KEY = 'rms_mob_active_view';

type SessionPhase = 'checking' | 'signed_out' | 'live' | 'demo';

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
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuCategories, setMenuCategories] = useState<string[]>([]);
  const [liveOrders, setLiveOrders] = useState<LiveOrderSummary[]>([]);
  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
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
        setSelectedTableId((prevId) =>
          data.tables.some((t) => t.id === prevId)
            ? prevId
            : data.tables[0]?.id ?? '',
        );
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

  // Restore live or demo session once on initial mount
  useEffect(() => {
    let active = true;
    const savedView =
      typeof window !== 'undefined'
        ? (window.sessionStorage.getItem(ACTIVE_VIEW_KEY) as AppView | null)
        : null;
    if (savedView === 'floor' || savedView === 'order' || savedView === 'kitchen') {
      setActiveView(savedView);
    }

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

  // WebSocket realtime updates + periodic sync fallback when live
  useEffect(() => {
    if (!isLiveMode || !activeWaiter.branchId) return;
    const topics = [
      `branch:${activeWaiter.branchId}`,
      `tables:${activeWaiter.branchId}`,
      `user:${activeWaiter.id}`,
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
    setSelectedTableId('');
    await syncFromLiveServer(waiter);
    setSessionPhase('live');
    setActiveView('floor');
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
    setSelectedTableId('');
    await syncFromLiveServer(waiter);
    setSessionPhase('live');
    setActiveView('floor');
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

  const handleCloseTable = async (tableId: string) => {
    if (isLiveMode) {
      const table = tables.find((t) => t.id === tableId);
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

  const handleAddDraftItem = (
    tableId: string,
    incoming: Omit<OrderLineItem, 'lineId'>,
  ) => {
    setTables((prev) =>
      prev.map((table) => {
        if (table.id !== tableId) return table;
        const canMerge =
          incoming.selectedModifiers.length === 0 &&
          incoming.notes === '' &&
          !incoming.holdCourse;

        const existingIndex = canMerge
          ? table.draftItems.findIndex(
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

        let nextDraft: OrderLineItem[];
        if (existingIndex >= 0) {
          nextDraft = table.draftItems.map((line, idx) =>
            idx === existingIndex
              ? { ...line, quantity: line.quantity + incoming.quantity }
              : line,
          );
        } else {
          nextDraft = [
            ...table.draftItems,
            {
              ...incoming,
              lineId: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            },
          ];
        }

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
    setTables((prev) =>
      prev.map((table) =>
        table.id === tableId ? { ...table, draftItems: [] } : table,
      ),
    );
  };

  const handleFireOrder = async (tableId: string): Promise<boolean> => {
    const targetTable = tables.find((t) => t.id === tableId);
    if (!targetTable || targetTable.draftItems.length === 0) return false;

    if (isLiveMode) {
      setIsSubmitting(true);
      try {
        await rmsApiClient.fireDraftOrder(
          apiConfig,
          targetTable,
          targetTable.draftItems,
        );
        setTables((prev) =>
          prev.map((table) =>
            table.id === tableId ? { ...table, draftItems: [] } : table,
          ),
        );
        await syncFromLiveServer();
        return true;
      } catch (err) {
        setApiError(
          err instanceof Error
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
          await rmsApiClient.serveTicket(
            apiConfig,
            ticket.orderId,
            ticket.items.map((i) => i.lineId),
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

  if (sessionPhase === 'checking') {
    return (
      <div className="min-h-screen bg-[var(--pos-bg)] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-zinc-600">
          <span className="w-11 h-11 rounded-2xl bg-emerald-900 text-white flex items-center justify-center shadow-xs">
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

  const canOperateKitchen =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('kitchen.operate') ?? false);
  const canServeOrders =
    !isLiveMode ||
    (activeWaiter.permissions?.includes('orders.edit') ?? false);

  return (
    <div className="min-h-screen bg-[var(--pos-bg)] text-zinc-950">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        activeWaiter={activeWaiter}
        readyCount={readyTicketCount}
        isLiveMode={isLiveMode}
        isSyncing={isSyncing}
        webAppUrl={apiConfig.webAppUrl}
        onRefreshSync={() => void syncFromLiveServer()}
        onOpenPinModal={() => setIsPinModalOpen(true)}
      />

      {apiError && (
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-4">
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

      {activeView === 'floor' && (
        <FloorPlanView
          tables={tables}
          tickets={tickets}
          orders={liveOrders}
          staff={WAITER_STAFF}
          selectedTableId={selectedTableId}
          activeWaiter={activeWaiter}
          isLiveMode={isLiveMode}
          onSelectTable={setSelectedTableId}
          onSeatTable={handleSeatTable}
          onOpenOrderEntry={handleOpenOrderEntry}
          onRequestBill={handleRequestBill}
          onCloseTable={handleCloseTable}
        />
      )}

      {activeView === 'order' && (
        <OrderEntryView
          tables={tables}
          selectedTableId={selectedTableId}
          menuItems={menuItems}
          menuCategories={menuCategories}
          tickets={tickets}
          orders={liveOrders}
          activeWaiter={activeWaiter}
          apiConfig={apiConfig}
          isLiveMode={isLiveMode}
          isSubmitting={isSubmitting}
          onSelectTable={setSelectedTableId}
          onAddDraftItem={handleAddDraftItem}
          onUpdateDraftQty={handleUpdateDraftQty}
          onToggleHoldItem={handleToggleHoldItem}
          onClearDraft={handleClearDraft}
          onFireOrder={handleFireOrder}
        />
      )}

      {activeView === 'kitchen' && (
        <KitchenQueueView
          tickets={tickets}
          canOperateKitchen={canOperateKitchen}
          canServeOrders={canServeOrders}
          onUpdateTicketStatus={handleUpdateTicketStatus}
        />
      )}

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
