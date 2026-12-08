'use client';

import { useState } from 'react';
import {
  Check,
  Flame,
  Image as ImageIcon,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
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
import { ModifierModal } from './ModifierModal';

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
  isSubmitting: boolean;
  onSelectTable: (tableId: string) => void;
  onAddDraftItem: (tableId: string, item: Omit<OrderLineItem, 'lineId'>) => void;
  onUpdateDraftQty: (tableId: string, lineId: string, delta: number) => void;
  onToggleHoldItem: (tableId: string, lineId: string) => void;
  onClearDraft: (tableId: string) => void;
  onFireOrder: (tableId: string) => Promise<boolean> | void;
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
  isSubmitting,
  onSelectTable,
  onAddDraftItem,
  onUpdateDraftQty,
  onToggleHoldItem,
  onClearDraft,
  onFireOrder,
}: OrderEntryViewProps) {
  const { lang, t, tv } = useI18n();
  const [category, setCategory] = useState<'All' | MenuCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSeat, setActiveSeat] = useState(1);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [firedNotice, setFiredNotice] = useState<string | null>(null);
  const [showPhotos, setShowPhotos] = useState(true);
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

  const selectedTable =
    tables.find((tb) => tb.id === selectedTableId) ?? tables[0];

  if (!selectedTable) {
    return (
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-10">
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
    if (!item.available) return;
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

  const handleFire = async () => {
    if (selectedTable.draftItems.length === 0 || isSubmitting) return;
    const itemCount = selectedTable.draftItems.reduce(
      (sum, i) => sum + i.quantity,
      0,
    );
    const ok = await onFireOrder(selectedTable.id);
    if (ok !== false) {
      setFiredNotice(
        t('Sent {count} item(s) for {table} to kitchen', {
          count: itemCount,
          table: selectedTable.number,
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
    <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section aria-label="Menu catalog" className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-zinc-200/90 rounded-2xl p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="active-table-select"
                className="text-xs font-semibold text-zinc-500"
              >
                {t('Table')}
              </label>
              <select
                id="active-table-select"
                value={selectedTable.id}
                onChange={(e) => {
                  onSelectTable(e.target.value);
                  setActiveSeat(1);
                }}
                className="min-h-[42px] px-3 py-2 text-sm font-semibold font-mono bg-zinc-50 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
              >
                {tables.map((tb) => (
                  <option key={tb.id} value={tb.id}>
                    {tb.number} · {tb.zone} ({tb.guests}/{tb.capacity})
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1.5 pl-2.5 border-l border-zinc-200">
                <span className="text-xs font-medium text-zinc-500 mr-1">
                  {t('Seat')}
                </span>
                {seatButtons.map((seat) => (
                  <button
                    key={seat}
                    type="button"
                    onClick={() => setActiveSeat(seat)}
                    className={`min-w-[36px] min-h-[36px] rounded-lg font-mono text-xs font-semibold tabular-nums transition-colors ${
                      activeSeat === seat
                        ? 'bg-zinc-950 text-white'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    S{seat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <div className="relative flex-1 md:w-64">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('Search dish, ខ្មែរ, or code...')}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowPhotos((prev) => !prev)}
                aria-pressed={showPhotos}
                title={showPhotos ? t('Hide photos') : t('Show photos')}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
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

          <div
            role="tablist"
            aria-label="Menu categories"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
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
                      ? 'bg-zinc-950 text-white border-zinc-950 shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-400">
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
                          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-zinc-950/75 text-white font-mono text-[10px] font-semibold backdrop-blur-xs">
                            {item.stationCode}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between border-b border-zinc-100 bg-zinc-50/70">
                        <span className="font-mono text-[11px] font-medium text-zinc-500 tabular-nums">
                          {item.sku} ·{' '}
                          {lang === 'km' && item.categoryKm
                            ? item.categoryKm
                            : tv(item.category)}
                        </span>
                        {item.stationCode ? (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-200/70 text-zinc-700 font-mono text-[10px] font-semibold">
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
                            <p className="font-mono text-[11px] text-zinc-400 line-through tabular-nums">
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
                    <button
                      type="button"
                      disabled={!item.available}
                      onClick={() => handleQuickAdd(item)}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 disabled:bg-zinc-300 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      {item.available
                        ? t('Add to S{seat}', { seat: activeSeat })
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
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside
          aria-label="Current order ticket"
          className="lg:col-span-4 bg-white border border-zinc-200/90 rounded-2xl shadow-xs flex flex-col sticky top-20 max-h-[calc(100vh-6.25rem)]"
        >
          <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-lg font-bold text-zinc-950 tabular-nums">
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
            <div className="mx-5 mt-4 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-800" />
              <span>{firedNotice}</span>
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
                      <span className="font-mono text-xs text-zinc-400 tabular-nums">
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
                              <span className="w-7 text-center font-mono text-sm font-semibold tabular-nums">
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
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                  {t('Sent Check (#{no} · {status})', {
                    no: liveOrder.orderNo,
                    status: tv(liveOrder.kitchenStatus),
                  })}
                </p>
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
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                  {t('Already Sent ({count})', {
                    count: tableFiredTickets.length,
                  })}
                </p>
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
                <div className="flex justify-between text-xs font-semibold text-emerald-900 pt-1">
                  <dt>{t('Server Check Total')}</dt>
                  <dd className="font-mono tabular-nums">
                    {apiConfig.currencySymbol}
                    {liveOrder.totals.grandTotal.toFixed(2)}
                  </dd>
                </div>
              )}
            </dl>

            <button
              type="button"
              disabled={selectedTable.draftItems.length === 0 || isSubmitting}
              onClick={() => void handleFire()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-zinc-300 disabled:text-zinc-500 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
            >
              <Flame className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? t('Sending to Kitchen...')
                  : t('Fire Order to Kitchen')}
              </span>
            </button>
          </div>
        </aside>
      </div>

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
