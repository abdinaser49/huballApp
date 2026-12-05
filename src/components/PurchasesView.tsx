import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Search, Settings2, ShoppingBag, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatUSD, t } from '../i18n/translations';
import { formatPaymentLabel, getPaymentIcon } from '../lib/paymentProviders';
import { PaymentMethodsModal } from './PaymentMethodsModal';
import type { Language, PaymentMethodOption, Product, PurchaseRecord, Supplier } from '../types';

interface PurchasesViewProps {
  lang: Language;
}

interface PurchaseLine {
  productId: string;
  quantity: number;
  unitPurchasePrice: number;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({ lang }) => {
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending' | 'partial'>('all');

  const [showModal, setShowModal] = useState(false);
  const [showProvidersModal, setShowProvidersModal] = useState(false);
  const [supplierName, setSupplierName] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending' | 'partial'>('paid');
  const [paymentMethod, setPaymentMethod] = useState<string>('Kaash (Cash)');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [prodRes, supRes, pmRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/business/products?limit=200'),
        apiFetch<{ suppliers: Supplier[] }>('/api/business/suppliers'),
        apiFetch<{ paymentMethods: PaymentMethodOption[] }>('/api/business/payment-methods'),
      ]);
      setProducts(prodRes.products);
      setSuppliers(supRes.suppliers);
      setPaymentMethods(pmRes.paymentMethods);
      if (pmRes.paymentMethods.length > 0) {
        setPaymentMethod((prev) =>
          pmRes.paymentMethods.some((m) => m.name === prev) ? prev : pmRes.paymentMethods[0].name
        );
      }
    } catch {
      // ignore
    }
  }, []);

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        purchases: PurchaseRecord[];
        pagination: { totalPages: number };
      }>(`/api/business/purchases?page=${page}&limit=25`);
      setPurchases(res.purchases);
      setTotalPages(res.pagination.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load purchases');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases]);

  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchases.filter((p) => {
      if (statusFilter !== 'all' && p.payment_status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.supplier_name.toLowerCase().includes(q) ||
        (p.items_summary || '').toLowerCase().includes(q) ||
        (p.payment_method || '').toLowerCase().includes(q)
      );
    });
  }, [purchases, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    const total = filteredPurchases.reduce((sum, p) => sum + p.total_amount, 0);
    const paidCount = filteredPurchases.filter((p) => p.payment_status === 'paid').length;
    return { total, paidCount, count: filteredPurchases.length };
  }, [filteredPurchases]);

  function openNewPurchase() {
    setSupplierId('');
    setSupplierName('');
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setPaymentStatus('paid');
    if (paymentMethods.length > 0) {
      setPaymentMethod(paymentMethods[0].name);
    }
    setNotes('');
    const first = products[0];
    setLines(
      first
        ? [{ productId: first.id, quantity: 1, unitPurchasePrice: first.purchase_price }]
        : []
    );
    setShowModal(true);
  }

  function addLine() {
    const first = products[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      { productId: first.id, quantity: 1, unitPurchasePrice: first.purchase_price },
    ]);
  }

  function updateLine(idx: number, patch: Partial<PurchaseLine>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  const grandTotal = lines.reduce((acc, l) => acc + l.quantity * l.unitPurchasePrice, 0);

  async function handleConfirmPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/business/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: supplierId || null,
          supplierName: supplierName.trim(),
          purchaseDate,
          paymentStatus,
          paymentMethod,
          notes,
          items: lines,
        }),
      });
      setShowModal(false);
      await Promise.all([loadPurchases(), loadMeta()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to record purchase');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Modern App Purchases Hero Card */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 shadow-sm border border-emerald-600/30">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-emerald-100/85">
              {t(lang, 'purchases')} · {stats.count} {lang === 'so' ? 'iibsi' : 'orders'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
              <span className="font-display text-3xl font-bold tracking-tight font-mono-num">
                {loading ? '—' : formatUSD(stats.total)}
              </span>
              <span className="text-xs font-mono-num text-emerald-200">
                {stats.paidCount}/{stats.count} {t(lang, 'paid').toLowerCase()}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-emerald-100/75">
              {lang === 'so'
                ? 'Iibsi kasta wuxuu si toos ah u kordhiyaa kaydka wuxuuna cusboonaysiiyaa celceliska qiimaha (WAC).'
                : 'Confirmed purchases update inventory quantities and recalculate weighted average unit costs.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowProvidersModal(true)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-4 h-4" />
              <span>{t(lang, 'paymentProviders')}</span>
            </button>
            <button
              type="button"
              onClick={openNewPurchase}
              disabled={products.length === 0}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 text-sm font-bold shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'recordPurchase')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Search & Payment Status Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'so'
                ? 'Raadi alaab-qeybiye, alaab, ama shirkad...'
                : 'Search supplier, items, or provider...'
            }
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
          {(
            [
              ['all', 'allStatuses'],
              ['paid', 'paid'],
              ['pending', 'pending'],
              ['partial', 'partial'],
            ] as const
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`min-h-[36px] px-3.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === key
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t(lang, labelKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Purchases Feed (Mobile) + Ledger (Desktop) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
          ) : filteredPurchases.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
          ) : (
            filteredPurchases.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-3 min-h-[72px]">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {p.supplier_name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      <span className="font-mono-num">{p.purchase_date}</span>
                      {p.payment_method ? ` · ${formatPaymentLabel(p.payment_method, lang)}` : ''}
                      {p.items_summary ? ` · ${p.items_summary}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatUSD(p.total_amount)}
                  </div>
                  <div
                    className={`text-xs font-semibold ${
                      p.payment_status === 'paid'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : p.payment_status === 'partial'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {t(lang, p.payment_status)}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900">
                <th className="py-3.5 px-5">{t(lang, 'purchaseDate')}</th>
                <th className="py-3.5 px-4">{t(lang, 'supplierName')}</th>
                <th className="py-3.5 px-4">{t(lang, 'paymentMethod')}</th>
                <th className="py-3.5 px-4">{t(lang, 'items')}</th>
                <th className="py-3.5 px-4">{t(lang, 'paymentStatus')}</th>
                <th className="py-3.5 px-5 text-right">{t(lang, 'lineTotal')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    {t(lang, 'loading')}
                  </td>
                </tr>
              ) : filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-5 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                      {p.purchase_date}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {p.supplier_name}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {formatPaymentLabel(p.payment_method || 'Kaash (Cash)', lang)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-xs truncate">
                      {p.items_summary}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          p.payment_status === 'paid'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : p.payment_status === 'partial'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {t(lang, p.payment_status)}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono-num font-bold text-slate-900 dark:text-slate-100">
                      {formatUSD(p.total_amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono-num">
            {t(lang, 'page')} {page} {t(lang, 'of')} {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              {t(lang, 'previous')}
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              {t(lang, 'next')}
            </button>
          </div>
        </div>
      </div>

      {/* Record Purchase Modal (Bottom Sheet on Mobile) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col max-h-[94vh] overflow-hidden">
            <div className="px-6 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    {t(lang, 'recordPurchase')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleConfirmPurchase} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'supplierName')}
                  </label>
                  <input
                    required
                    list="suppliers-list"
                    value={supplierName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSupplierName(val);
                      const matched = suppliers.find((s) => s.name === val);
                      setSupplierId(matched?.id ?? '');
                    }}
                    placeholder={lang === 'so' ? 'Magaca alaab-qeybiyaha' : 'Supplier name'}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <datalist id="suppliers-list">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'purchaseDate')}
                  </label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'paymentStatus')}
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending' | 'partial')}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="paid">{t(lang, 'paid')}</option>
                    <option value="pending">{t(lang, 'pending')}</option>
                    <option value="partial">{t(lang, 'partial')}</option>
                  </select>
                </div>
              </div>

              {/* Somali & Custom Payment Provider Chips */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t(lang, 'paymentMethod')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowProvidersModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline min-h-[32px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t(lang, 'addPaymentProvider')}</span>
                  </button>
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {paymentMethods.map((pm) => {
                    const active = paymentMethod === pm.name;
                    const Icon = getPaymentIcon(pm.provider_type);
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.name)}
                        className={`shrink-0 min-h-[42px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          active
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{pm.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {t(lang, 'items')} ({lines.length})
                  </span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline min-h-[32px]"
                  >
                    + {t(lang, 'addLine')}
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          updateLine(idx, {
                            productId: e.target.value,
                            unitPurchasePrice: prod ? prod.purchase_price : line.unitPurchasePrice,
                          });
                        }}
                        className="flex-1 min-h-[40px] px-3 py-1.5 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({t(lang, 'quantity')}: {p.quantity})
                          </option>
                        ))}
                      </select>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-12 gap-2.5 items-center">
                      <div className="col-span-5 sm:col-span-4">
                        <div className="text-[11px] text-slate-500 mb-1">{t(lang, 'quantity')}</div>
                        <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateLine(idx, { quantity: Math.max(1, line.quantity - 1) })}
                            className="min-h-[38px] w-9 flex items-center justify-center text-slate-600 dark:text-slate-300"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={line.quantity}
                            onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                            className="w-full text-center text-xs font-bold font-mono-num bg-transparent py-2 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateLine(idx, { quantity: line.quantity + 1 })}
                            className="min-h-[38px] w-9 flex items-center justify-center text-slate-600 dark:text-slate-300"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="col-span-4 sm:col-span-4">
                        <div className="text-[11px] text-slate-500 mb-1">{t(lang, 'unitCost')}</div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={line.unitPurchasePrice}
                          onChange={(e) => updateLine(idx, { unitPurchasePrice: Number(e.target.value) })}
                          className="w-full min-h-[38px] px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-4 text-right">
                        <div className="text-[11px] text-slate-500 mb-1">{t(lang, 'lineTotal')}</div>
                        <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                          {formatUSD(line.quantity * line.unitPurchasePrice)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t(lang, 'notes')}
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs text-slate-500">{t(lang, 'lineTotal')}: </span>
                  <span className="text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatUSD(grandTotal)}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    {t(lang, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[44px] px-5 py-2 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {submitting ? t(lang, 'loading') : t(lang, 'confirmPurchase')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {showProvidersModal && (
        <PaymentMethodsModal
          lang={lang}
          paymentMethods={paymentMethods}
          onChanged={(methods, newlyAddedName) => {
            setPaymentMethods(methods);
            if (newlyAddedName) setPaymentMethod(newlyAddedName);
          }}
          onClose={() => setShowProvidersModal(false)}
        />
      )}
    </div>
  );
};
