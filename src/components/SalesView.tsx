import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Eye,
  History,
  Minus,
  Plus,
  Receipt,
  ScanBarcode,
  Search,
  ShoppingBag,
  Split,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatUSD, t } from '../i18n/translations';
import {
  formatPaymentLabel,
  getPaymentIcon,
  getPaymentTint,
  inferProviderType,
  parseSplitPaymentSummary,
} from '../lib/paymentProviders';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ProductThumb } from './ProductThumb';
import type { Language, PaymentMethodOption, Product, SaleItemRecord, SaleRecord } from '../types';

interface SalesViewProps {
  lang: Language;
}

interface SaleLine {
  productId: string;
  quantity: number;
  unitSellingPrice: number;
}

interface PaymentSplitLine {
  paymentMethod: string;
  amount: number;
}

type SalesViewMode = 'pos' | 'history';

export const SalesView: React.FC<SalesViewProps> = ({ lang }) => {
  const [mode, setMode] = useState<SalesViewMode>('pos');

  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalSalesCount, setTotalSalesCount] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [error, setError] = useState('');
  const [lastCompletedSaleId, setLastCompletedSaleId] = useState<string | null>(null);

  // POS state
  const [productSearch, setProductSearch] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<string>('EVC Plus (Hormuud)');
  const [splitMode, setSplitMode] = useState(false);
  const [paymentLines, setPaymentLines] = useState<PaymentSplitLine[]>([]);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // History state
  const [historySearch, setHistorySearch] = useState('');
  const [viewingSale, setViewingSale] = useState<{ sale: SaleRecord; items: SaleItemRecord[] } | null>(null);

  const loadProductsAndProviders = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const [prodRes, pmRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/business/products?limit=200'),
        apiFetch<{ paymentMethods: PaymentMethodOption[] }>('/api/business/payment-methods'),
      ]);
      setProducts(prodRes.products);
      setPaymentMethods(pmRes.paymentMethods);
      if (pmRes.paymentMethods.length > 0) {
        setPaymentMethod((prev) => {
          if (pmRes.paymentMethods.some((m) => m.name === prev)) return prev;
          const evc = pmRes.paymentMethods.find((m) => m.name.toLowerCase().includes('evc'));
          return evc?.name ?? pmRes.paymentMethods[0].name;
        });
      }
    } catch {
      // ignore
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const loadSales = useCallback(async () => {
    setLoadingHistory(true);
    setError('');
    try {
      const res = await apiFetch<{
        sales: SaleRecord[];
        pagination: { total: number; totalPages: number };
      }>(`/api/business/sales?page=${page}&limit=25`);
      setSales(res.sales);
      setTotalPages(res.pagination.totalPages);
      setTotalSalesCount(res.pagination.total ?? res.sales.length);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sales');
    } finally {
      setLoadingHistory(false);
    }
  }, [page]);

  useEffect(() => {
    loadProductsAndProviders();
  }, [loadProductsAndProviders]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const availableProducts = useMemo(() => products.filter((p) => p.quantity > 0), [products]);

  const filteredPosProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return availableProducts;
    return availableProducts.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.sku && p.sku.toLowerCase().includes(q))
    );
  }, [availableProducts, productSearch]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter((s) => {
      const displayMethod = formatPaymentLabel(s.payment_method, lang);
      return (
        s.invoice_number.toLowerCase().includes(q) ||
        (s.customer_name || '').toLowerCase().includes(q) ||
        (s.items_summary || '').toLowerCase().includes(q) ||
        displayMethod.toLowerCase().includes(q)
      );
    });
  }, [sales, historySearch, lang]);

  function addProductToCart(prod: Product) {
    setLastCompletedSaleId(null);
    setLines((prev) => {
      const existingIdx = prev.findIndex((l) => l.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((l, i) =>
          i === existingIdx ? { ...l, quantity: Math.min(prod.quantity, l.quantity + 1) } : l
        );
      }
      return [...prev, { productId: prod.id, quantity: 1, unitSellingPrice: prod.selling_price }];
    });
  }

  function updateLine(idx: number, patch: Partial<SaleLine>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleBarcodeDetected(code: string) {
    setShowScanner(false);
    const normalized = code.trim().toLowerCase();
    const match = availableProducts.find((p) => p.sku.trim().toLowerCase() === normalized);
    if (match) {
      addProductToCart(match);
      setProductSearch('');
    } else {
      setProductSearch(code);
    }
  }

  const computedLines = lines.map((l) => {
    const prod = products.find((p) => p.id === l.productId);
    const revenue = l.quantity * l.unitSellingPrice;
    const cogs = prod ? l.quantity * prod.purchase_price : 0;
    const overStock = prod ? l.quantity > prod.quantity : true;
    return { ...l, prod, revenue, cogs, profit: revenue - cogs, overStock };
  });

  const totalRevenue = Math.round((computedLines.reduce((acc, l) => acc + l.revenue, 0) + Number.EPSILON) * 100) / 100;
  const totalCogs = computedLines.reduce((acc, l) => acc + l.cogs, 0);
  const totalGrossProfit = totalRevenue - totalCogs;
  const hasStockError = computedLines.some((l) => l.overStock || l.quantity <= 0);

  const splitPaidSum = useMemo(
    () =>
      Math.round(
        (paymentLines.reduce((sum, p) => sum + (Number.isFinite(p.amount) && p.amount > 0 ? p.amount : 0), 0) +
          Number.EPSILON) *
          100
      ) / 100,
    [paymentLines]
  );
  const splitRemaining = Math.round((totalRevenue - splitPaidSum + Number.EPSILON) * 100) / 100;
  const splitOverpaid = splitMode && splitPaidSum > totalRevenue + 0.01;
  const splitEmptyAmounts = splitMode && totalRevenue > 0 && splitPaidSum <= 0;

  function toggleSplitMode() {
    if (!splitMode) {
      const firstMethod = paymentMethod || paymentMethods[0]?.name || 'EVC Plus (Hormuud)';
      const secondMethod =
        paymentMethods.find((m) => m.name !== firstMethod)?.name ?? firstMethod;
      const half = totalRevenue > 0 ? Math.round((totalRevenue / 2) * 100) / 100 : 0;
      const rest = totalRevenue > 0 ? Math.round((totalRevenue - half) * 100) / 100 : 0;
      setPaymentLines([
        { paymentMethod: firstMethod, amount: half },
        { paymentMethod: secondMethod, amount: rest },
      ]);
      setSplitMode(true);
    } else {
      setSplitMode(false);
      setPaymentLines([]);
    }
  }

  function addPaymentSplitLine() {
    const used = new Set(paymentLines.map((p) => p.paymentMethod));
    const nextCompany =
      paymentMethods.find((m) => !used.has(m.name))?.name ??
      paymentMethods[0]?.name ??
      'Kaash (Cash)';
    setPaymentLines((prev) => [
      ...prev,
      { paymentMethod: nextCompany, amount: Math.max(0, splitRemaining) },
    ]);
  }

  function updatePaymentSplitLine(idx: number, patch: Partial<PaymentSplitLine>) {
    setPaymentLines((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  }

  function removePaymentSplitLine(idx: number) {
    setPaymentLines((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleCompleteSale(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0 || hasStockError || splitOverpaid || splitEmptyAmounts) return;
    setSubmitting(true);
    setError('');
    try {
      const validSplits = splitMode
        ? paymentLines.filter((p) => p.paymentMethod.trim() && Number.isFinite(p.amount) && p.amount > 0)
        : [];

      const res = await apiFetch<{ id?: string; sale?: { id: string } }>('/api/business/sales', {
        method: 'POST',
        body: JSON.stringify({
          saleDate,
          customerName,
          paymentMethod: validSplits.length === 1 ? validSplits[0].paymentMethod : paymentMethod,
          payments: validSplits.length > 0 ? validSplits : undefined,
          notes: '',
          items: lines,
        }),
      });
      setLines([]);
      setCustomerName('');
      setProductSearch('');
      setSplitMode(false);
      setPaymentLines([]);
      setLastCompletedSaleId(res.id ?? res.sale?.id ?? null);
      await Promise.all([loadSales(), loadProductsAndProviders()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to complete sale');
    } finally {
      setSubmitting(false);
    }
  }

  async function openSaleDetail(saleId: string) {
    try {
      const res = await apiFetch<{ sale: SaleRecord; items: SaleItemRecord[] }>(
        `/api/business/sales/${saleId}`
      );
      setViewingSale(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sale details');
    }
  }

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      map.set(l.productId, (map.get(l.productId) ?? 0) + l.quantity);
    }
    return map;
  }, [lines]);

  const receiptPayments = useMemo(() => {
    if (!viewingSale) return [];
    if (viewingSale.sale.payments && viewingSale.sale.payments.length > 0) {
      return viewingSale.sale.payments;
    }
    return parseSplitPaymentSummary(viewingSale.sale.payment_method);
  }, [viewingSale]);

  return (
    <div className="space-y-4">
      {/* Clean Two-Mode Switcher: Sales vs Sales History */}
      <div className="flex items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:inline-grid w-full sm:w-auto p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setMode('pos')}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              mode === 'pos'
                ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'newSaleTab')}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('history')}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              mode === 'history'
                ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            <span>{t(lang, 'salesHistoryTab')}</span>
            {totalSalesCount > 0 && (
              <span className="font-mono-num text-[11px] opacity-75">· {totalSalesCount}</span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {mode === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Product Picker Workspace */}
          <div className="lg:col-span-7 space-y-3">
            {lastCompletedSaleId && (
              <div className="px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{t(lang, 'saleRecorded')}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openSaleDetail(lastCompletedSaleId)}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 underline whitespace-nowrap"
                  >
                    {t(lang, 'viewReceipt')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('history')}
                    className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap"
                  >
                    {t(lang, 'salesHistoryTab')}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-stretch gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={t(lang, 'searchProducts')}
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(true)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
              >
                <ScanBarcode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t(lang, 'scanSku')}</span>
              </button>
            </div>

            {loadingProducts ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 text-center text-sm text-slate-500">
                {t(lang, 'loading')}
              </div>
            ) : filteredPosProducts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 text-center text-sm text-slate-500">
                {t(lang, 'noData')}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {filteredPosProducts.map((p) => {
                  const inCartQty = cartQtyByProductId.get(p.id) ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToCart(p)}
                      className={`text-left p-3.5 rounded-xl border transition-colors min-h-[86px] flex flex-col justify-between ${
                        inCartQty > 0
                          ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          {p.image_url ? (
                            <ProductThumb imageUrl={p.image_url} name={p.name} size="sm" />
                          ) : null}
                          <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                            {p.name}
                          </div>
                        </div>
                        {inCartQty > 0 && (
                          <span className="font-mono-num text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                            ×{inCartQty}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2 text-xs font-mono-num">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {formatUSD(p.selling_price)}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {p.quantity} {lang === 'so' ? 'yaal' : 'left'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Checkout Cart Panel */}
          <form
            onSubmit={handleCompleteSale}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4 lg:sticky lg:top-20"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t(lang, 'checkout')}
                </h2>
              </div>
              {lines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLines([])}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
                >
                  {lang === 'so' ? 'Faaruqi' : 'Clear'}
                </button>
              )}
            </div>

            {computedLines.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'cartEmpty')}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[260px] overflow-y-auto -mx-1 px-1">
                {computedLines.map((line, idx) => (
                  <div key={`${line.productId}-${idx}`} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {line.prod?.name ?? 'Product'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                        aria-label={t(lang, 'delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-5 flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            line.quantity <= 1
                              ? removeLine(idx)
                              : updateLine(idx, { quantity: line.quantity - 1 })
                          }
                          className="min-h-[36px] w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={line.quantity}
                          onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                          className="w-full text-center text-xs font-bold font-mono-num bg-transparent py-1.5 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateLine(idx, { quantity: line.quantity + 1 })}
                          className="min-h-[36px] w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="col-span-4">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={line.unitSellingPrice}
                          onChange={(e) => updateLine(idx, { unitSellingPrice: Number(e.target.value) })}
                          aria-label={t(lang, 'unitPrice')}
                          className="w-full min-h-[36px] px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num"
                        />
                      </div>

                      <div className="col-span-3 text-right text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                        {formatUSD(line.revenue)}
                      </div>
                    </div>

                    {line.overStock && line.prod && (
                      <div className="text-[11px] font-medium text-red-600 dark:text-red-400">
                        {lang === 'so'
                          ? `Kaydka "${line.prod.name}" waa ${line.prod.quantity} keliya.`
                          : `Only ${line.prod.quantity} available for "${line.prod.name}".`}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Compact Customer, Date & Single / Multi-Company Split Payment */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  required
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  aria-label={t(lang, 'saleDate')}
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-num"
                />
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={lang === 'so' ? 'Macmiil (Ikhtiyaari)' : 'Customer (Optional)'}
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t(lang, 'paymentMethod')}
                  </label>
                  <button
                    type="button"
                    onClick={toggleSplitMode}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                  >
                    <Split className="w-3.5 h-3.5" />
                    <span>{splitMode ? t(lang, 'singlePayment') : t(lang, 'splitPayment')}</span>
                  </button>
                </div>

                {!splitMode ? (
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.name}>
                        {pm.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    {paymentLines.map((pl, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={pl.paymentMethod}
                          onChange={(e) => updatePaymentSplitLine(idx, { paymentMethod: e.target.value })}
                          className="flex-1 min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          {paymentMethods.map((pm) => (
                            <option key={pm.id} value={pm.name}>
                              {pm.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={pl.amount || ''}
                          placeholder="0.00"
                          onChange={(e) =>
                            updatePaymentSplitLine(idx, { amount: Math.max(0, Number(e.target.value)) })
                          }
                          className="w-24 min-h-[38px] px-2.5 py-1.5 text-xs text-right font-mono-num font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                        {paymentLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePaymentSplitLine(idx)}
                            className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                            aria-label={t(lang, 'delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={addPaymentSplitLine}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t(lang, 'addPaymentLine')}</span>
                      </button>

                      <div className="flex items-center gap-3 text-[11px] font-mono-num">
                        <span className="text-slate-500 dark:text-slate-400">
                          {t(lang, 'paidAmount')}:{' '}
                          <strong className="text-slate-900 dark:text-slate-100">{formatUSD(splitPaidSum)}</strong>
                        </span>
                        <span
                          className={
                            splitRemaining > 0.01
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : splitOverpaid
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          }
                        >
                          {t(lang, 'remainingBalance')}: {formatUSD(Math.max(0, splitRemaining))}
                        </span>
                      </div>
                    </div>

                    {splitRemaining > 0.01 && totalRevenue > 0 && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300">
                        {t(lang, 'remainingAsCredit')}: {formatUSD(splitRemaining)}
                      </div>
                    )}
                    {splitOverpaid && (
                      <div className="text-[11px] font-medium text-red-600 dark:text-red-400">
                        {t(lang, 'overpaidError')}
                      </div>
                    )}
                    {splitEmptyAmounts && (
                      <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        {t(lang, 'enterPaymentAmounts')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Totals & Primary Action */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-baseline justify-between">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t(lang, 'totalSales')}
                  {totalRevenue > 0 && (
                    <span className="ml-2 font-mono-num text-emerald-600 dark:text-emerald-400">
                      (+{formatUSD(totalGrossProfit)})
                    </span>
                  )}
                </div>
                <div className="font-display text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {formatUSD(totalRevenue)}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || hasStockError || lines.length === 0 || splitOverpaid || splitEmptyAmounts}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold transition-colors whitespace-nowrap"
              >
                {submitting ? t(lang, 'loading') : t(lang, 'confirmSale')}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* Clean Sales History Tab */
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder={t(lang, 'searchSales')}
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {/* Mobile Sales History List */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {loadingHistory ? (
                <div className="py-10 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
              ) : filteredHistory.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
              ) : (
                filteredHistory.map((s) => {
                  const label = formatPaymentLabel(s.payment_method, lang);
                  const pType = inferProviderType(label, paymentMethods);
                  const Icon = getPaymentIcon(pType);
                  const tint = getPaymentTint(pType);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openSaleDetail(s.id)}
                      className="w-full text-left p-4 flex items-center justify-between gap-3 min-h-[70px] hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                              {s.invoice_number}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                              {s.sale_date}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {label}
                            {s.customer_name ? ` · ${s.customer_name}` : ''}
                            {s.items_summary ? ` · ${s.items_summary}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                            {formatUSD(s.total_amount)}
                          </div>
                          <div className="text-xs font-mono-num text-emerald-600 dark:text-emerald-400">
                            +{formatUSD(s.gross_profit)}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Desktop Sales History Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900">
                    <th className="py-3.5 px-5">{t(lang, 'invoice')}</th>
                    <th className="py-3.5 px-4">{t(lang, 'saleDate')}</th>
                    <th className="py-3.5 px-4">{t(lang, 'paymentMethod')}</th>
                    <th className="py-3.5 px-4">{t(lang, 'items')}</th>
                    <th className="py-3.5 px-4 text-right">{t(lang, 'revenue')}</th>
                    <th className="py-3.5 px-4 text-right">{t(lang, 'grossProfit')}</th>
                    <th className="py-3.5 px-5 text-right">{t(lang, 'actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {loadingHistory ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        {t(lang, 'loading')}
                      </td>
                    </tr>
                  ) : filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500">
                        {t(lang, 'noData')}
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((s) => {
                      const label = formatPaymentLabel(s.payment_method, lang);
                      const pType = inferProviderType(label, paymentMethods);
                      const Icon = getPaymentIcon(pType);
                      const tint = getPaymentTint(pType);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => openSaleDetail(s.id)}
                          className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                              {s.invoice_number}
                            </div>
                            {s.customer_name && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">{s.customer_name}</div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                            {s.sale_date}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-200 max-w-xs">
                            <span className="inline-flex items-center gap-2">
                              <span className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${tint}`}>
                                <Icon className="w-3.5 h-3.5" />
                              </span>
                              <span className="truncate">{label}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-xs truncate">
                            {s.items_summary}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                            {formatUSD(s.total_amount)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                            +{formatUSD(s.gross_profit)}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSaleDetail(s.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t(lang, 'invoice')}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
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
        </div>
      )}

      {/* Receipt Detail Modal */}
      {viewingSale && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold font-mono text-slate-900 dark:text-slate-100">
                    {viewingSale.sale.invoice_number}
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                    {viewingSale.sale.sale_date} · {viewingSale.sale.customer_name || 'Walk-in'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingSale(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 px-3">{t(lang, 'productName')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'quantity')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'unitPrice')}</th>
                    <th className="py-2.5 px-3 text-right">{t(lang, 'lineTotal')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {viewingSale.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                        {it.product_name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{it.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatUSD(it.unit_selling_price)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatUSD(it.total_price)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Payment Breakdown */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t(lang, 'paymentBreakdown')}
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {receiptPayments.length > 0 ? (
                  receiptPayments.map((pm, idx) => (
                    <div key={`${pm.payment_method}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{pm.payment_method}</span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                        {formatUSD(pm.amount)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {formatPaymentLabel(viewingSale.sale.payment_method, lang)}
                    </span>
                    <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatUSD(viewingSale.sale.total_amount)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-3 text-xs font-mono-num">
              <div>
                <div className="text-slate-500">COGS</div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatUSD(viewingSale.sale.total_cogs)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t(lang, 'grossProfit')}</div>
                <div className="mt-1 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {formatUSD(viewingSale.sale.gross_profit)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-slate-500">{t(lang, 'totalSales')}</div>
                <div className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatUSD(viewingSale.sale.total_amount)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showScanner && (
        <BarcodeScannerModal
          lang={lang}
          onDetected={handleBarcodeDetected}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
};
