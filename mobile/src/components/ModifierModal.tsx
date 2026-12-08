'use client';

import { useEffect, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  CourseType,
  MenuItem,
  MenuVariantOption,
  ModifierOption,
  OrderLineItem,
} from '../types/pos';

interface ModifierModalProps {
  item: MenuItem | null;
  defaultSeat: number;
  maxSeats: number;
  onConfirm: (lineItem: Omit<OrderLineItem, 'lineId'>) => void;
  onClose: () => void;
}

const COURSES: CourseType[] = ['Drinks', 'Starters', 'Mains', 'Desserts'];
const QUICK_NOTES = [
  'Sauce on side',
  'Allergy — check kitchen',
  'No garnish',
  'Share plate',
  'Extra hot',
];

export function ModifierModal({
  item,
  defaultSeat,
  maxSeats,
  onConfirm,
  onClose,
}: ModifierModalProps) {
  const { lang, t, tv } = useI18n();
  const [selectedVariant, setSelectedVariant] =
    useState<MenuVariantOption | null>(null);
  const [selectedByGroup, setSelectedByGroup] = useState<
    Record<string, ModifierOption[]>
  >({});
  const [quantity, setQuantity] = useState(1);
  const [seatNumber, setSeatNumber] = useState(defaultSeat);
  const [course, setCourse] = useState<CourseType>('Mains');
  const [holdCourse, setHoldCourse] = useState(false);
  const [notes, setNotes] = useState('');
  const [brokenImg, setBrokenImg] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setSelectedVariant(item.variants?.[0] ?? null);
    const defaults: Record<string, ModifierOption[]> = {};
    item.modifierGroups?.forEach((group) => {
      if (group.required && group.options.length > 0) {
        const minCount = Math.max(1, group.minSelect ?? 1);
        defaults[group.id] = group.options.slice(0, minCount);
      } else {
        defaults[group.id] = [];
      }
    });
    setSelectedByGroup(defaults);
    setQuantity(1);
    setSeatNumber(defaultSeat);
    setCourse(item.defaultCourse);
    setHoldCourse(false);
    setNotes('');
  }, [item, defaultSeat]);

  if (!item) return null;

  const basePrice = selectedVariant ? selectedVariant.price : item.price;
  const selectedModifiers = Object.values(selectedByGroup).flat();
  const modifiersDelta = selectedModifiers.reduce(
    (sum, opt) => sum + opt.priceDelta,
    0,
  );
  const unitPrice = Math.max(0, basePrice + modifiersDelta);
  const lineTotal = unitPrice * quantity;

  const missingRequiredGroup = item.modifierGroups?.find((group) => {
    const minReq = group.minSelect ?? (group.required ? 1 : 0);
    return (selectedByGroup[group.id]?.length ?? 0) < minReq;
  });

  const toggleOption = (
    groupId: string,
    multiSelect: boolean,
    maxSelect: number | undefined,
    option: ModifierOption,
  ) => {
    setSelectedByGroup((prev) => {
      const current = prev[groupId] ?? [];
      if (!multiSelect) {
        return { ...prev, [groupId]: [option] };
      }
      const exists = current.some((o) => o.id === option.id);
      if (exists) {
        return {
          ...prev,
          [groupId]: current.filter((o) => o.id !== option.id),
        };
      }
      if (maxSelect && current.length >= maxSelect) {
        return {
          ...prev,
          [groupId]: [...current.slice(1), option],
        };
      }
      return {
        ...prev,
        [groupId]: [...current, option],
      };
    });
  };

  const appendQuickNote = (text: string) => {
    setNotes((prev) => {
      if (!prev.trim()) return text;
      if (prev.toLowerCase().includes(text.toLowerCase())) return prev;
      return `${prev.trim()}, ${text}`;
    });
  };

  const itemTitle = lang === 'km' && item.nameKm ? item.nameKm : item.name;

  const handleConfirm = () => {
    if (missingRequiredGroup) return;
    const variantLabel =
      lang === 'km' && selectedVariant?.nameKm
        ? selectedVariant.nameKm
        : selectedVariant?.name;
    const displayName =
      selectedVariant && selectedVariant.name !== 'Regular'
        ? `${itemTitle} (${variantLabel})`
        : itemTitle;
    onConfirm({
      menuItemId: item.id,
      variantId: selectedVariant?.id ?? item.variantId,
      variantName: selectedVariant?.name,
      name: displayName,
      unitPrice,
      quantity,
      course,
      seatNumber,
      selectedModifiers,
      notes: notes.trim(),
      holdCourse,
    });
    onClose();
  };

  const seatRange = Array.from(
    { length: Math.max(4, Math.min(maxSeats, 8)) },
    (_, i) => i + 1,
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modifier-modal-title"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-zinc-200">
          <div className="flex items-center gap-3.5 min-w-0">
            {item.imageUrl && brokenImg !== item.imageUrl && (
              <img
                src={item.imageUrl}
                alt={itemTitle}
                onError={() => setBrokenImg(item.imageUrl ?? null)}
                className="w-14 h-14 rounded-xl object-cover border border-zinc-200 shrink-0 bg-zinc-100"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs text-zinc-500 font-mono tabular-nums">
                {item.sku} ·{' '}
                {lang === 'km' && item.categoryKm
                  ? item.categoryKm
                  : tv(item.category)}
                {item.stationCode ? ` · ${item.stationCode}` : ''}
              </p>
              <h2
                id="modifier-modal-title"
                className="text-xl font-semibold text-zinc-900 mt-0.5 truncate"
              >
                {itemTitle}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item customization"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-6">
          {item.variants && item.variants.length > 1 && (
            <div>
              <div className="flex items-baseline justify-between mb-2.5">
                <h3 className="text-sm font-semibold text-zinc-900">
                  {t('Portion / Variant')}
                </h3>
                <span className="text-xs text-zinc-500">
                  {t('Required · Choose 1')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {item.variants.map((variant) => {
                  const isSelected = selectedVariant?.id === variant.id;
                  const vLabel =
                    lang === 'km' && variant.nameKm
                      ? variant.nameKm
                      : variant.name;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariant(variant)}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                          : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                      }`}
                    >
                      <span className="text-sm font-medium flex items-center gap-2 truncate">
                        {isSelected && (
                          <Check className="w-4 h-4 text-emerald-800 shrink-0" />
                        )}
                        <span className="truncate">{vLabel}</span>
                      </span>
                      <span className="font-mono text-xs text-zinc-700 tabular-nums shrink-0">
                        ${variant.price.toFixed(2)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {item.modifierGroups && item.modifierGroups.length > 0 && (
            <div className="space-y-5">
              {item.modifierGroups.map((group) => {
                const chosen = selectedByGroup[group.id] ?? [];
                const gName =
                  lang === 'km' && group.nameKm ? group.nameKm : group.name;
                return (
                  <div key={group.id}>
                    <div className="flex items-baseline justify-between mb-2.5">
                      <h3 className="text-sm font-semibold text-zinc-900">
                        {gName}
                      </h3>
                      <span className="text-xs text-zinc-500">
                        {group.required
                          ? t('Required · Min {min}', {
                              min: group.minSelect ?? 1,
                            })
                          : group.maxSelect
                            ? t('Optional · Max {max}', {
                                max: group.maxSelect,
                              })
                            : t('Optional')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {group.options.map((opt) => {
                        const isSelected = chosen.some((c) => c.id === opt.id);
                        const oLabel =
                          lang === 'km' && opt.labelKm
                            ? opt.labelKm
                            : opt.label;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              toggleOption(
                                group.id,
                                group.multiSelect,
                                group.maxSelect,
                                opt,
                              )
                            }
                            className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                              isSelected
                                ? 'border-emerald-800 bg-emerald-50/70 text-emerald-950'
                                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                            }`}
                          >
                            <span className="text-sm font-medium flex items-center gap-2 truncate">
                              {isSelected && (
                                <Check className="w-4 h-4 text-emerald-800 shrink-0" />
                              )}
                              <span className="truncate">{oLabel}</span>
                            </span>
                            {opt.priceDelta !== 0 && (
                              <span className="font-mono text-xs text-zinc-600 tabular-nums shrink-0">
                                {opt.priceDelta > 0 ? '+' : '-'}$
                                {Math.abs(opt.priceDelta).toFixed(2)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-zinc-200">
            <div>
              <p className="text-sm font-semibold text-zinc-900 mb-2">
                {t('Seat Assignment')}
              </p>
              <div className="flex flex-wrap gap-2">
                {seatRange.map((seat) => (
                  <button
                    key={seat}
                    type="button"
                    onClick={() => setSeatNumber(seat)}
                    className={`min-w-[44px] min-h-[44px] px-3 rounded-xl border font-mono text-sm font-medium tabular-nums transition-colors ${
                      seatNumber === seat
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    S{seat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-sm font-semibold text-zinc-900 mb-2">
                {t('Course Timing')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {COURSES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCourse(c)}
                    className={`min-h-[44px] px-3 rounded-xl border text-sm font-medium transition-colors whitespace-nowrap ${
                      course === c
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {t(c)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-200">
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="kitchen-note-input"
                className="text-sm font-semibold text-zinc-900"
              >
                {t('Kitchen Preparation Note')}
              </label>
              <button
                type="button"
                onClick={() => setHoldCourse((prev) => !prev)}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-medium transition-colors ${
                  holdCourse
                    ? 'border-amber-700 bg-amber-50 text-amber-900'
                    : 'border-zinc-200 text-zinc-600 hover:border-zinc-400'
                }`}
              >
                {holdCourse
                  ? t('Holding Course (Fire Later)')
                  : t('Fire Immediately')}
              </button>
            </div>
            <input
              id="kitchen-note-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t(
                'Allergies, pacing instructions, or plating notes...',
              )}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-zinc-300 rounded-xl bg-white text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-800 focus:border-emerald-800"
            />
            <div className="flex flex-wrap gap-2 mt-2.5">
              {QUICK_NOTES.map((preset) => {
                const translated = t(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => appendQuickNote(translated)}
                    className="min-h-[36px] px-3 py-1 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors whitespace-nowrap"
                  >
                    + {translated}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-zinc-200 bg-zinc-50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-800"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-10 text-center font-mono text-base font-semibold text-zinc-900 tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => q + 1)}
              aria-label="Increase quantity"
              className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 flex items-center justify-center text-zinc-800"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={Boolean(missingRequiredGroup)}
            onClick={handleConfirm}
            className="min-h-[48px] px-6 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-zinc-300 active:scale-[0.99] text-white text-sm font-semibold transition-all flex items-center gap-3 whitespace-nowrap"
          >
            <span>
              {missingRequiredGroup
                ? t('Select {group}', {
                    group:
                      lang === 'km' && missingRequiredGroup.nameKm
                        ? missingRequiredGroup.nameKm
                        : missingRequiredGroup.name,
                  })
                : t('Add to Ticket')}
            </span>
            <span className="font-mono tabular-nums">
              ${lineTotal.toFixed(2)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
