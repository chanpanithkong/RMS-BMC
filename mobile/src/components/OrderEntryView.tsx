'use client';

import { useState } from 'react';
import {
  Check,
  ChevronDown,
  Flame,
  Image as ImageIcon,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { Spinner } from '../lib/useBusy';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  CourseType,
  DiningTable,
  KitchenTicket,
  LiveOrderSummary,
  MenuCategory,
  MenuItem,
  OrderLineItem,
  RmsApiConfig,
  WaiterStaff,
} from '../types/pos';
import { OrderSwitcher } from './OrderSwitcher';
import { ModifierModal } from './ModifierModal';
import { MoveItemsModal, MoveRequest } from './MoveItemsModal';

interface OrderEntryViewProps {
  tables: DiningTable[];
  selectedTableId: string;
  menuItems: MenuItem[];
  menuCategories: string[];
  tickets: KitchenTicket[];
  orders: LiveOrderSummary[];
  activeWaiter: WaiterStaff;
  apiConfig: RmsApiConfig;
  isLiveMode: boolean;
  canEditOrders?: boolean;
  canServeOrders?: boolean;
  canCreatePayments?: boolean;
  isSubmitting: boolean;
  pickupName?: string;
  onChangePickupName?: (name: string) => void;
  onSelectTable: (tableId: string) => void;
  onAddDraftItem: (tableId: string, item: Omit<OrderLineItem, 'lineId'>) => void;
  onUpdateDraftQty: (tableId: string, lineId: string, delta: number) => void;
  onToggleHoldItem: (tableId: string, lineId: string) => void;
  onClearDraft: (tableId: string) => void;
  onFireOrder: (
    tableId: string,
    options?: { pickupName?: string; payFirst?: boolean },
  ) => Promise<boolean> | void;
  onServeReady?: (tableId: string) => Promise<void> | void;
  onPayOrder?: (orderId: string, label: string) => void;
  /** Tables with separate bills: which order of the table is shown. */
  onSelectOrder?: (tableId: string, orderId: string) => void;
  /** Given only to staff who may split and merge orders. */
  onMoveItems?: (orderId: string, request: MoveRequest) => Promise<boolean>;
}

const COURSE_ORDER: CourseType[] = ['Drinks', 'Starters', 'Mains', 'Desserts'];

export function OrderEntryView({
  tables,
  selectedTableId,
  menuItems,
  menuCategories,
  tickets,
  orders,
  activeWaiter,
  apiConfig,
  isLiveMode,
  canEditOrders = true,
  canServeOrders = false,
  canCreatePayments = false,
  isSubmitting,
  pickupName = '',
  onChangePickupName,
  onSelectTable,
  onAddDraftItem,
  onUpdateDraftQty,
  onToggleHoldItem,
  onClearDraft,
  onFireOrder,
  onServeReady,
  onPayOrder,
  onSelectOrder,
  onMoveItems,
}: OrderEntryViewProps) {
  const { lang, t, tv } = useI18n();
  const [category, setCategory] = useState<'All' | MenuCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSeat, setActiveSeat] = useState(1);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [firedNotice, setFiredNotice] = useState<string | null>(null);
  const [showPhotos, setShowPhotos] = useState(true);
  const [movingItems, setMovingItems] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const categories: ('All' | MenuCategory)[] = [
    'All',
    ...Array.from(
      new Set(
        menuCategories.length > 0
          ? menuCategories
          : menuItems.map((item) => item.category),
      ),
    ),
  ];
  const activeCategory = categories.includes(category) ? category : 'All';

  const dineInTables = tables.filter(
    (tb) => !tb.id.startsWith('__takeaway__') && tb.id !== '__counter__',
  );
  const takeawayTables = tables.filter(
    (tb) => tb.id.startsWith('__takeaway__') || tb.id === '__counter__',
  );
  const selectedTable =
    tables.find((tb) => tb.id === selectedTableId) ?? tables[0];
  const isTakeawayMode = Boolean(
    selectedTable &&
      (selectedTable.id.startsWith('__takeaway__') ||
        selectedTable.id === '__counter__'),
  );
  const scopedTables = isTakeawayMode ? takeawayTables : dineInTables;

  if (!selectedTable) {
    return (
      <main className="px-3 sm:px-4 py-10">
        <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center">
          <p className="text-base font-semibold text-zinc-900">
            {t('No tables available for order entry')}
          </p>
        </div>
      </main>
    );
  }

  const liveOrder = selectedTable.openOrderId
    ? orders.find((o) => o.id === selectedTable.openOrderId)
    : orders.find((o) => o.tableId === selectedTable.id);
  const tableOrders = isTakeawayMode
    ? []
    : orders.filter((o) => o.tableId === selectedTable.id);
  const isPaymentStarted = Boolean(
    liveOrder && liveOrder.paymentStatus !== 'Unpaid',
  );
  const tableFiredTickets = tickets.filter(
    (k) => k.tableId === selectedTable.id,
  );

  const filteredMenu = menuItems.filter((item) => {
    if (activeCategory !== 'All' && item.category !== activeCategory) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        (item.nameKm ?? '').toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const draftSubtotal = selectedTable.draftItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const taxAmount = draftSubtotal * (apiConfig.taxRatePercent / 100);
  const serviceAmount = draftSubtotal * (apiConfig.serviceChargePercent / 100);
  const draftGrandTotal = draftSubtotal + taxAmount + serviceAmount;

  const handleQuickAdd = (item: MenuItem) => {
    if (!item.available || isPaymentStarted) return;
    const hasRequiredModifiers = item.modifierGroups?.some((g) => g.required);
    const hasMultipleVariants = (item.variants?.length ?? 0) > 1;
    if (hasRequiredModifiers || hasMultipleVariants) {
      setCustomizingItem(item);
      return;
    }
    const defaultVariant = item.variants?.[0];
    onAddDraftItem(selectedTable.id, {
      menuItemId: item.id,
      variantId: defaultVariant?.id ?? item.variantId,
      variantName: defaultVariant?.name,
      name: lang === 'km' && item.nameKm ? item.nameKm : item.name,
      unitPrice: defaultVariant?.price ?? item.price,
      quantity: 1,
      course: item.defaultCourse,
      seatNumber: activeSeat,
      selectedModifiers: [],
      notes: '',
      holdCourse: false,
    });
  };

  const handleFire = async (payFirst = false) => {
    if (selectedTable.draftItems.length === 0 || isSubmitting) return;
    const itemCount = selectedTable.draftItems.reduce(
      (sum, i) => sum + i.quantity,
      0,
    );
    const effectivePickup =
      isTakeawayMode
        ? liveOrder?.pickupName ?? (pickupName.trim() || 'Walk-in')
        : undefined;
    const ok = await onFireOrder(selectedTable.id, {
      pickupName: effectivePickup,
      payFirst,
    });
    if (ok !== false) {
      setFiredNotice(
        t('Sent {count} item(s) for {table} to kitchen', {
          count: itemCount,
          table:
            isTakeawayMode && effectivePickup
              ? `${t('Takeaway')} (${effectivePickup})`
              : selectedTable.number,
        }),
      );
      setTimeout(() => setFiredNotice(null), 3500);
    }
  };

  const seatButtons = Array.from(
    { length: Math.max(selectedTable.guests || 4, 4) },
    (_, i) => i + 1,
  ).slice(0, 6);

  return (
    <main className="px-3 sm:px-4 py-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Menu catalog"
          className="lg:col-span-8 min-w-0 space-y-4"
        >
          <div className="bg-white border border-zinc-200/90 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                {dineInTables.length > 0 && takeawayTables.length > 0 && (
                  <div
                    role="tablist"
                    aria-label="Order mode"
                    className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 border border-zinc-200 shrink-0"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={!isTakeawayMode}
                      onClick={() => {
                        if (dineInTables[0]) {
                          onSelectTable(dineInTables[0].id);
                          setActiveSeat(1);
                        }
                      }}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                        !isTakeawayMode
                          ? 'bg-white text-zinc-950 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      <UtensilsCrossed className="w-3.5 h-3.5" />
                      <span>{t('Dine-In')}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isTakeawayMode}
                      onClick={() => {
                        if (takeawayTables[0]) {
                          onSelectTable(takeawayTables[0].id);
                          setActiveSeat(1);
                        }
                      }}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                        isTakeawayMode
                          ? 'bg-brand-900 text-white shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{t('Takeaway')}</span>
                    </button>
                  </div>
                )}

                <div className="w-full sm:w-auto flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-zinc-500 shrink-0">
                    {isTakeawayMode ? t('Takeaway') : t('Table')}
                  </span>
                  <DropdownMenu className="flex-1 sm:flex-initial min-w-0">
                    <DropdownMenuTrigger
                      id="active-table-select"
                      aria-label={isTakeawayMode ? t('Takeaway') : t('Table')}
                      className="inline-flex items-center justify-between gap-2.5 min-h-[40px] w-full sm:w-auto min-w-0 sm:min-w-[190px] px-3 py-1.5 text-sm font-semibold bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg text-zinc-900 shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-800"
                    >
                      <span className="truncate">
                        {isTakeawayMode
                          ? selectedTable.openOrderId
                            ? `${selectedTable.number}${selectedTable.openOrderTotal ? ` ($${selectedTable.openOrderTotal.toFixed(2)})` : ''}`
                            : t('New Takeaway')
                          : `${selectedTable.number} · ${selectedTable.zone} (${selectedTable.guests}/${selectedTable.capacity})`}
                      </span>
                      <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className="w-64 sm:w-72"
                    >
                      <DropdownMenuLabel>
                        {isTakeawayMode ? t('Takeaway') : t('Table')}
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {scopedTables.map((tb) => {
                        const label = isTakeawayMode
                          ? tb.openOrderId
                            ? `${tb.number}${tb.openOrderTotal ? ` · $${tb.openOrderTotal.toFixed(2)}` : ''}`
                            : t('New Takeaway')
                          : `${tb.number} · ${tb.zone} (${tb.guests}/${tb.capacity})`;
                        return (
                          <DropdownMenuItem
                            key={tb.id}
                            selected={tb.id === selectedTable.id}
                            onClick={() => {
                              onSelectTable(tb.id);
                              setActiveSeat(1);
                            }}
                            className="tabular-nums"
                          >
                            {label}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative flex-1 md:w-56 xl:w-64">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('Search dish, ខ្មែរ, or code...')}
                    className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-sm border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand-800"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowPhotos((prev) => !prev)}
                  aria-pressed={showPhotos}
                  title={showPhotos ? t('Hide photos') : t('Show photos')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showPhotos
                      ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                      : 'border-zinc-200 bg-zinc-100 text-zinc-500 hover:bg-zinc-200'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span className="hidden sm:inline">
                    {showPhotos ? t('Hide photos') : t('Show photos')}
                  </span>
                </button>
              </div>
            </div>

            {isTakeawayMode ? (
              !liveOrder && (
                <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-zinc-100">
                  <span className="text-xs font-medium text-zinc-500">
                    {t('Pickup Name')}:
                  </span>
                  <input
                    type="text"
                    aria-label={t('Pickup Name')}
                    value={pickupName}
                    onChange={(e) => onChangePickupName?.(e.target.value)}
                    placeholder={t('Pickup name and phone number')}
                    className="min-h-[38px] flex-1 min-w-[160px] sm:max-w-xs px-3 py-1.5 text-xs font-medium bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-800"
                  />
                  <button
                    type="button"
                    onClick={() => onChangePickupName?.('Walk-in')}
                    className="min-h-[36px] px-3 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-xs font-semibold text-zinc-700"
                  >
                    {t('Walk-in')}
                  </button>
                </div>
              )
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-zinc-100">
                <span className="text-xs font-medium text-zinc-500 mr-1">
                  {t('Seat')}:
                </span>
                {seatButtons.map((seat) => (
                  <button
                    key={seat}
                    type="button"
                    onClick={() => setActiveSeat(seat)}
                    className={`min-w-[36px] min-h-[34px] rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                      activeSeat === seat
                        ? 'bg-brand-900 text-white'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    S{seat}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Menu categories"
            className="flex flex-wrap items-center gap-1.5"
          >
            {categories.map((cat) => {
              const active = activeCategory === cat;
              const count =
                cat === 'All'
                  ? menuItems.length
                  : menuItems.filter((m) => m.category === cat).length;
              const catMatch = menuItems.find((m) => m.category === cat);
              const label =
                cat === 'All'
                  ? t('All')
                  : lang === 'km' && catMatch?.categoryKm
                    ? catMatch.categoryKm
                    : tv(cat);

              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border transition-all whitespace-nowrap shrink-0 flex items-center gap-2 ${
                    active
                      ? 'bg-brand-900 text-white border-brand-900 shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      active ? 'text-brand-50/80' : 'text-zinc-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredMenu.map((item) => {
              const imgSrc = item.imageUrl;
              const hasImage =
                showPhotos && Boolean(imgSrc) && !brokenImages[imgSrc!];
              const primaryName =
                lang === 'km' && item.nameKm ? item.nameKm : item.name;
              const secondaryName =
                lang === 'km' && item.nameKm ? item.name : item.nameKm;

              return (
                <article
                  key={item.id}
                  className={`bg-white border border-zinc-200/90 rounded-2xl overflow-hidden flex flex-col justify-between transition-all shadow-2xs ${
                    item.available
                      ? 'hover:border-zinc-400 hover:shadow-xs'
                      : 'opacity-60 bg-zinc-50'
                  }`}
                >
                  <div>
                    {hasImage && imgSrc ? (
                      <div className="aspect-[16/10] w-full bg-zinc-100 overflow-hidden relative">
                        <img
                          src={imgSrc}
                          alt={primaryName}
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setBrokenImages((prev) => ({
                              ...prev,
                              [imgSrc]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                        {item.stationCode && (
                          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-zinc-950/75 text-white text-[11px] font-semibold backdrop-blur-xs">
                            {item.stationCode}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between border-b border-zinc-100 bg-zinc-50/70">
                        <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
                          {item.sku} ·{' '}
                          {lang === 'km' && item.categoryKm
                            ? item.categoryKm
                            : tv(item.category)}
                        </span>
                        {item.stationCode ? (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 text-zinc-700 text-[11px] font-semibold">
                            {item.stationCode}
                          </span>
                        ) : (
                          <UtensilsCrossed className="w-3.5 h-3.5 text-zinc-400" />
                        )}
                      </div>
                    )}

                    <div className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-semibold text-zinc-950 leading-snug">
                            {primaryName}
                          </h3>
                          {secondaryName && (
                            <p className="text-xs text-zinc-500 mt-0.5 truncate">
                              {secondaryName}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono text-sm font-bold text-zinc-950 tabular-nums">
                            {apiConfig.currencySymbol}
                            {item.price.toFixed(2)}
                          </span>
                          {item.regularPrice !== undefined && (
                            <p className="text-[11px] text-zinc-400 line-through tabular-nums">
                              {apiConfig.currencySymbol}
                              {item.regularPrice.toFixed(2)}
                            </p>
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] text-zinc-500 mt-1.5 tabular-nums">
                        {item.variants && item.variants.length > 1
                          ? t('{count} sizes', { count: item.variants.length })
                          : t('{min} min prep', { min: item.prepMinutes })}
                        {item.modifierGroups?.some((g) => g.required)
                          ? ` · ${t('Option required')}`
                          : ''}
                      </p>

                      <p className="text-xs text-zinc-600 mt-2 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                    {canEditOrders && !isPaymentStarted ? (
                      <>
                        <button
                          type="button"
                          disabled={!item.available}
                          onClick={() => handleQuickAdd(item)}
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-brand-900 hover:bg-brand-800 disabled:bg-zinc-300 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          {item.available
                            ? isTakeawayMode
                              ? t('Add')
                              : t('Add to S{seat}', { seat: activeSeat })
                            : item.unavailableReason || t('86 Sold Out')}
                        </button>
                        {item.available && (
                          <button
                            type="button"
                            onClick={() => setCustomizingItem(item)}
                            aria-label={`Customize ${primaryName}`}
                            className="min-w-[42px] min-h-[42px] px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 flex items-center justify-center transition-colors"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-xs font-medium text-zinc-400 py-2">
                        {isPaymentStarted
                          ? t('Payment already started on this order.')
                          : item.available
                            ? t('Read-only view for your role.')
                            : item.unavailableReason || t('86 Sold Out')}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside
          aria-label="Current order ticket"
          className="lg:col-span-4 min-w-0 bg-white border border-zinc-200/90 rounded-2xl shadow-xs flex flex-col lg:sticky lg:top-[var(--bar)] lg:max-h-[calc(100dvh-var(--bar)-12px)]"
        >
          <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-zinc-950 tabular-nums">
                {t('{table} Ticket', { table: selectedTable.number })}
              </h2>
              <p className="text-xs text-zinc-500">
                {selectedTable.zone} · {activeWaiter.name}
                {liveOrder ? ` · #${liveOrder.orderNo}` : ''}
              </p>
            </div>
            {selectedTable.draftItems.length > 0 && (
              <button
                type="button"
                onClick={() => onClearDraft(selectedTable.id)}
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-red-700 hover:bg-red-50 flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('Clear')}</span>
              </button>
            )}
          </div>

          {firedNotice && (
            <div className="mx-5 mt-4 px-3.5 py-2.5 rounded-xl bg-brand-50 border border-brand-200 text-brand-900 text-xs font-medium flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-brand-800" />
              <span>{firedNotice}</span>
            </div>
          )}

          {tableOrders.length > 1 && onSelectOrder && (
            <div className="px-5 pt-4">
              <OrderSwitcher
                orders={tableOrders}
                currentId={liveOrder?.id}
                currencySymbol={apiConfig.currencySymbol}
                onSelect={(id) => onSelectOrder(selectedTable.id, id)}
              />
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {selectedTable.draftItems.length === 0 ? (
              <div className="py-8 text-center bg-zinc-50/70 rounded-xl border border-dashed border-zinc-200 px-4">
                <p className="text-sm font-medium text-zinc-900">
                  {t('No unsent items in draft')}
                </p>
                <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                  {t(
                    'Tap dishes to add to Seat {seat}, or use the sliders icon for variants, modifiers, and kitchen notes.',
                    { seat: activeSeat },
                  )}
                </p>
              </div>
            ) : (
              COURSE_ORDER.map((courseName) => {
                const itemsInCourse = selectedTable.draftItems.filter(
                  (line) => line.course === courseName,
                );
                if (itemsInCourse.length === 0) return null;
                return (
                  <div key={courseName}>
                    <div className="flex items-center justify-between pb-1.5 border-b border-zinc-200">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        {t(courseName)}
                      </span>
                      <span className="text-xs text-zinc-400 tabular-nums">
                        {itemsInCourse.reduce((s, i) => s + i.quantity, 0)}
                      </span>
                    </div>

                    <div className="divide-y divide-zinc-100">
                      {itemsInCourse.map((line) => (
                        <div key={line.lineId} className="py-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-zinc-950 leading-snug">
                                {line.name}
                              </p>
                              <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                                {t('Seat {seat}', { seat: line.seatNumber })}
                                {line.holdCourse ? ` · ${t('Hold course')}` : ''}
                              </p>
                              {line.selectedModifiers.length > 0 && (
                                <p className="text-xs text-zinc-600 mt-1">
                                  {line.selectedModifiers
                                    .map((m) =>
                                      lang === 'km' && m.labelKm
                                        ? m.labelKm
                                        : m.label,
                                    )
                                    .join(', ')}
                                </p>
                              )}
                              {line.notes && (
                                <p className="text-xs text-amber-800 mt-1">
                                  {t('Note:')} {line.notes}
                                </p>
                              )}
                            </div>
                            <span className="font-mono text-sm font-semibold text-zinc-900 tabular-nums shrink-0">
                              {apiConfig.currencySymbol}
                              {(line.unitPrice * line.quantity).toFixed(2)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onToggleHoldItem(selectedTable.id, line.lineId)
                              }
                              className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                                line.holdCourse
                                  ? 'border-amber-600 bg-amber-50 text-amber-900'
                                  : 'border-zinc-200 text-zinc-600 hover:border-zinc-400'
                              }`}
                            >
                              {line.holdCourse ? t('Held') : t('Hold')}
                            </button>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateDraftQty(
                                    selectedTable.id,
                                    line.lineId,
                                    -1,
                                  )
                                }
                                aria-label={`Decrease quantity for ${line.name}`}
                                className="min-w-[36px] min-h-[36px] rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-800"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-sm font-semibold tabular-nums">
                                {line.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateDraftQty(
                                    selectedTable.id,
                                    line.lineId,
                                    1,
                                  )
                                }
                                aria-label={`Increase quantity for ${line.name}`}
                                className="min-w-[36px] min-h-[36px] rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-800"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}

            {isLiveMode && liveOrder && liveOrder.items.length > 0 && (
              <div className="pt-4 border-t border-zinc-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    {t('Sent Check (#{no} · {status})', {
                      no: liveOrder.orderNo,
                      status: tv(liveOrder.kitchenStatus),
                    })}
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onMoveItems && !isPaymentStarted && (
                      <button
                        type="button"
                        onClick={() => setMovingItems(true)}
                        className="px-2.5 py-1 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 text-[11px] font-semibold transition-colors"
                      >
                        {t('Split or merge')}
                      </button>
                    )}
                    {canServeOrders &&
                      onServeReady &&
                      liveOrder.items.some((i) => i.itemStatus === 'Ready') && (
                        <button
                          type="button"
                          onClick={() => void onServeReady(selectedTable.id)}
                          className="px-2.5 py-1 rounded-lg bg-brand-900 hover:bg-brand-800 text-white text-[11px] font-semibold transition-colors"
                        >
                          {t('Mark Served')}
                        </button>
                      )}
                    {canCreatePayments &&
                      onPayOrder &&
                      liveOrder.paymentStatus !== 'Paid' &&
                      liveOrder.totals.grandTotal > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onPayOrder(
                              liveOrder.id,
                              `${selectedTable.number} · #${liveOrder.orderNo}`,
                            )
                          }
                          className="px-2.5 py-1 rounded-lg border border-brand-800 bg-white hover:bg-brand-50 text-brand-900 text-[11px] font-semibold transition-colors"
                        >
                          {t('Pay')}
                        </button>
                      )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {liveOrder.items.map((item) => (
                    <div
                      key={item.lineId}
                      className="flex items-center justify-between text-xs text-zinc-700 py-1 gap-2"
                    >
                      <span className="truncate">
                        {item.quantity}x {item.name} · S{item.seatNumber} (
                        {tv(item.itemStatus)})
                      </span>
                      <span className="font-mono font-medium text-zinc-900 tabular-nums shrink-0">
                        {apiConfig.currencySymbol}
                        {(item.unitPrice * item.quantity).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!isLiveMode && tableFiredTickets.length > 0 && (
              <div className="pt-4 border-t border-zinc-200">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    {t('Already Sent ({count})', {
                      count: tableFiredTickets.length,
                    })}
                  </p>
                  {canServeOrders &&
                    onServeReady &&
                    tableFiredTickets.some((tk) => tk.status === 'ready') && (
                      <button
                        type="button"
                        onClick={() => void onServeReady(selectedTable.id)}
                        className="px-2.5 py-1 rounded-lg bg-brand-900 hover:bg-brand-800 text-white text-[11px] font-semibold transition-colors shrink-0"
                      >
                        {t('Mark Served')}
                      </button>
                    )}
                </div>
                <div className="space-y-1.5">
                  {tableFiredTickets.map((ticket) => (
                    <div
                      key={ticket.id}
                      className="flex items-center justify-between text-xs text-zinc-600 py-1"
                    >
                      <span className="font-mono tabular-nums">
                        {ticket.ticketNumber} · {tv(ticket.status)}
                      </span>
                      <span className="font-mono font-medium text-zinc-900 tabular-nums">
                        {apiConfig.currencySymbol}
                        {ticket.subtotal.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="p-5 border-t border-zinc-200 bg-zinc-50/80 rounded-b-2xl space-y-4">
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between text-zinc-600">
                <dt>{t('Draft Subtotal')}</dt>
                <dd className="font-mono tabular-nums">
                  {apiConfig.currencySymbol}
                  {draftSubtotal.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between text-zinc-600">
                <dt>{t('Est. Tax ({rate}%)', { rate: apiConfig.taxRatePercent })}</dt>
                <dd className="font-mono tabular-nums">
                  {apiConfig.currencySymbol}
                  {taxAmount.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between text-zinc-600">
                <dt>
                  {t('Est. Service ({rate}%)', {
                    rate: apiConfig.serviceChargePercent,
                  })}
                </dt>
                <dd className="font-mono tabular-nums">
                  {apiConfig.currencySymbol}
                  {serviceAmount.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between text-sm font-bold text-zinc-950 pt-2 border-t border-zinc-200">
                <dt>{t('Draft Total')}</dt>
                <dd className="font-mono text-base tabular-nums">
                  {apiConfig.currencySymbol}
                  {draftGrandTotal.toFixed(2)}
                </dd>
              </div>
              {isLiveMode && liveOrder && (
                <div className="flex justify-between text-xs font-semibold text-brand-900 pt-1">
                  <dt>{t('Server Check Total')}</dt>
                  <dd className="font-mono tabular-nums">
                    {apiConfig.currencySymbol}
                    {liveOrder.totals.grandTotal.toFixed(2)}
                  </dd>
                </div>
              )}
            </dl>

            {canEditOrders &&
              (isTakeawayMode ? (
                <div className="space-y-2">
                  {isPaymentStarted && (
                    <button
                      type="button"
                      onClick={() => onSelectTable('__takeaway__')}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>{t('New Takeaway')}</span>
                    </button>
                  )}
                  {canCreatePayments &&
                    liveOrder &&
                    liveOrder.paymentStatus === 'Unpaid' &&
                    liveOrder.totals.grandTotal > 0 &&
                    selectedTable.draftItems.length === 0 &&
                    onPayOrder && (
                      <button
                        type="button"
                        onClick={() =>
                          onPayOrder(
                            liveOrder.id,
                            `${t('Takeaway')} · #${liveOrder.orderNo} (${liveOrder.pickupName || selectedTable.number})`,
                          )
                        }
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>
                          {t('Take Payment')} (
                          {apiConfig.currencySymbol}
                          {liveOrder.totals.grandTotal.toFixed(2)})
                        </span>
                      </button>
                    )}
                  {!isPaymentStarted && (
                    <>
                      {canCreatePayments && (
                        <button
                          type="button"
                          disabled={
                            selectedTable.draftItems.length === 0 || isSubmitting
                          }
                          onClick={() => void handleFire(true)}
                          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 disabled:bg-brand-900/40 disabled:text-white/85 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                        >
                          {isSubmitting ? <Spinner /> : <Receipt className="w-4 h-4" />}
                          <span>
                            {isSubmitting
                              ? t('Processing...')
                              : t('Pay & Send to Kitchen')}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={
                          selectedTable.draftItems.length === 0 || isSubmitting
                        }
                        onClick={() => void handleFire(false)}
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl active:scale-[0.99] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                          canCreatePayments
                            ? 'border border-brand-800 bg-white hover:bg-brand-50 disabled:opacity-50 text-brand-900'
                            : 'bg-brand-900 hover:bg-brand-800 disabled:bg-brand-900/40 text-white shadow-xs'
                        }`}
                      >
                        {isSubmitting ? <Spinner /> : <Flame className="w-4 h-4" />}
                        <span>
                          {isSubmitting
                            ? t('Sending to Kitchen...')
                            : canCreatePayments
                              ? t('Send to Kitchen (Pay Later)')
                              : t('Send Takeaway to Kitchen')}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={selectedTable.draftItems.length === 0 || isSubmitting}
                  onClick={() => void handleFire(false)}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 disabled:bg-brand-900/40 disabled:text-white/85 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                >
                  {isSubmitting ? <Spinner /> : <Flame className="w-4 h-4" />}
                  <span>
                    {isSubmitting
                      ? t('Sending to Kitchen...')
                      : t('Fire Order to Kitchen')}
                  </span>
                </button>
              ))}
          </div>
        </aside>
      </div>

      {movingItems && liveOrder && onMoveItems && (
        <MoveItemsModal
          order={liveOrder}
          orders={orders}
          tables={dineInTables}
          onSubmit={(request) => onMoveItems(liveOrder.id, request)}
          onClose={() => setMovingItems(false)}
        />
      )}

      <ModifierModal
        item={customizingItem}
        defaultSeat={activeSeat}
        maxSeats={selectedTable.capacity}
        onConfirm={(line) => onAddDraftItem(selectedTable.id, line)}
        onClose={() => setCustomizingItem(null)}
      />
    </main>
  );
}
