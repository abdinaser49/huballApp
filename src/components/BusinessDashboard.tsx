import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Layers,
  PackagePlus,
  Plus,
  Receipt,
  ShoppingBag,
  TrendingUp,
  AlertTriangle,
  Wallet,
  ChevronRight,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatUSD, t } from '../i18n/translations';
import type { DashboardResponse, Language } from '../types';

interface BusinessDashboardProps {
  lang: Language;
  onNavigate: (tab: 'products' | 'purchases' | 'sales' | 'expenses' | 'reports') => void;
}

type PeriodKey = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom';

export const BusinessDashboard: React.FC<BusinessDashboardProps> = ({ lang, onNavigate }) => {
  const [period, setPeriod] = useState<PeriodKey>('this_month');
  const [customStart, setCustomStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [appliedCustom, setAppliedCustom] = useState<{ start: string; end: string } | null>(null);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs =
        period === 'custom' && appliedCustom
          ? `period=custom&startDate=${appliedCustom.start}&endDate=${appliedCustom.end}`
          : `period=${period}`;
      const res = await apiFetch<DashboardResponse>(`/api/business/dashboard?${qs}`);
      setData(res);
      setSelectedDayIdx(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [period, appliedCustom]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = data?.kpis;
  const totalSales = kpis?.totalSales ?? 0;
  const grossProfit = kpis?.grossProfit ?? 0;
  const netProfit = kpis?.netProfit ?? 0;
  const grossMarginPct = totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(1) : '0.0';
  const netMarginPct = totalSales > 0 ? ((netProfit / totalSales) * 100).toFixed(1) : '0.0';

  const maxBar = Math.max(
    1,
    ...(data?.dailySeries.map((d) => Math.max(d.sales, d.cogs)) ?? [1])
  );

  const activeDay =
    selectedDayIdx !== null && data?.dailySeries[selectedDayIdx]
      ? data.dailySeries[selectedDayIdx]
      : data?.dailySeries[data.dailySeries.length - 1] ?? null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Period Selector Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
          {(
            [
              ['today', 'today'],
              ['yesterday', 'yesterday'],
              ['this_week', 'thisWeek'],
              ['this_month', 'thisMonth'],
              ['custom', 'customRange'],
            ] as const
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                period === key
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t(lang, labelKey)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="min-h-[38px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono-num"
              />
              <span className="text-xs text-slate-400">→</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="min-h-[38px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono-num"
              />
              <button
                type="button"
                onClick={() => setAppliedCustom({ start: customStart, end: customEnd })}
                className="min-h-[38px] px-3.5 py-1 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
              >
                {t(lang, 'apply')}
              </button>
            </div>
          )}

          {data && (
            <div className="inline-flex items-center gap-1.5 text-xs font-mono-num text-slate-500 dark:text-slate-400 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {data.range.startDate} → {data.range.endDate}
              </span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* App-Style Financial Overview Hero Card */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-5 sm:p-7 shadow-sm border border-emerald-600/30">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-100/90">
              <span>{t(lang, 'netProfit')}</span>
              <span className="text-emerald-200/50">·</span>
              <span className="font-mono-num text-emerald-100">
                {t(lang, 'margin')}: {netMarginPct}%
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-3 flex-wrap">
              <span
                className={`font-display text-3xl sm:text-4xl font-bold tracking-tight font-mono-num ${
                  netProfit < 0 ? 'text-rose-200' : 'text-white'
                }`}
              >
                {loading ? '—' : formatUSD(netProfit)}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-100">
                {netProfit >= 0 ? (
                  <ArrowUpRight className="w-4 h-4 text-emerald-300" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 text-rose-300" />
                )}
                <span>{lang === 'so' ? 'Faa’iidada saafiga ah' : 'After operating expenses'}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-colors whitespace-nowrap"
            >
              {t(lang, 'reports')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 text-xs font-bold shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'recordSale')}</span>
            </button>
          </div>
        </div>

        {/* Hero Summary Strip */}
        <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-2 gap-4 sm:gap-6">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-emerald-100/75">
              {t(lang, 'totalSales')}
            </div>
            <div className="mt-1 text-xl font-bold font-mono-num text-white">
              {loading ? '—' : formatUSD(totalSales)}
            </div>
            <div className="mt-0.5 text-xs text-emerald-100/80 font-mono-num">
              {kpis?.salesCount ?? 0} {t(lang, 'sales').toLowerCase()}
            </div>
          </div>

          <div className="border-l border-white/15 pl-4 sm:pl-6">
            <div className="text-[11px] uppercase tracking-wider text-emerald-100/75">
              {t(lang, 'grossProfit')}
            </div>
            <div className="mt-1 text-xl font-bold font-mono-num text-white">
              {loading ? '—' : formatUSD(grossProfit)}
            </div>
            <div className="mt-0.5 text-xs text-emerald-100/80 font-mono-num">
              {grossMarginPct}% {lang === 'so' ? 'heerka faa’iidada' : 'gross margin'}
            </div>
          </div>
        </div>
      </section>

      {/* Quick Actions Dock */}
      <section aria-label={lang === 'so' ? 'Hawlaha Degdegga ah' : 'Quick Actions'}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="min-h-[60px] p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300 dark:hover:border-emerald-700 flex items-center gap-3 text-left transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {t(lang, 'recordSale')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {lang === 'so' ? 'Biil cusub' : 'New invoice'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('purchases')}
            className="min-h-[60px] p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 dark:hover:border-sky-700 flex items-center gap-3 text-left transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {t(lang, 'recordPurchase')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {lang === 'so' ? 'Kayd soo gala' : 'Stock intake'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="min-h-[60px] p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700 flex items-center gap-3 text-left transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {t(lang, 'addProduct')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {lang === 'so' ? 'Alaab & SKU' : 'Catalog & SKU'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="min-h-[60px] p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-300 dark:hover:border-amber-700 flex items-center gap-3 text-left transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {t(lang, 'recordExpense')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {lang === 'so' ? 'Kharash shaqo' : 'Operating cost'}
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Core Accounting Metric Tiles */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'totalSales')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {loading ? '—' : formatUSD(totalSales)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {kpis?.salesCount ?? 0} {t(lang, 'sales').toLowerCase()}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'totalPurchases')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {loading ? '—' : formatUSD(kpis?.totalPurchases ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {kpis?.purchasesCount ?? 0} {t(lang, 'purchases').toLowerCase()}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'cogs')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {loading ? '—' : formatUSD(kpis?.cogs ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {lang === 'so' ? 'Celceliska miisaaman' : 'Weighted average cost'}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t(lang, 'totalExpenses')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-xl sm:text-2xl font-bold font-mono-num text-amber-600 dark:text-amber-400">
            {loading ? '—' : formatUSD(kpis?.totalExpenses ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
            {kpis?.expensesCount ?? 0} {t(lang, 'expenses').toLowerCase()}
          </div>
        </div>
      </section>

      {/* Revenue vs COGS Chart & Expense Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-8 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {t(lang, 'revenueVsCogs')}
                </h3>
                {activeDay && (
                  <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                    {activeDay.date}: {formatUSD(activeDay.sales)} · COGS {formatUSD(activeDay.cogs)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                {t(lang, 'revenue')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
                COGS
              </span>
            </div>
          </div>

          {!data || data.dailySeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-200 dark:border-slate-800">
              {t(lang, 'noData')}
            </div>
          ) : (
            <div className="relative pt-3">
              <div className="pointer-events-none absolute inset-x-0 top-3 bottom-7 flex flex-col justify-between">
                <div className="border-t border-dashed border-slate-200/80 dark:border-slate-800" />
                <div className="border-t border-dashed border-slate-200/80 dark:border-slate-800" />
                <div className="border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative h-56 flex items-end gap-2 overflow-x-auto pb-1">
                {data.dailySeries.map((day, idx) => {
                  const revH = Math.max(6, Math.round((day.sales / maxBar) * 168));
                  const cogsH = Math.max(6, Math.round((day.cogs / maxBar) * 168));
                  const isSelected = selectedDayIdx === idx;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDayIdx(idx)}
                      className={`flex-1 min-w-[44px] flex flex-col items-center gap-2 rounded-xl py-1 px-1 transition-colors ${
                        isSelected
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                      title={`${day.date}: ${formatUSD(day.sales)} / COGS ${formatUSD(day.cogs)}`}
                    >
                      <div className="flex items-end gap-1 h-[172px]">
                        <div
                          className="w-3.5 rounded-t-md bg-emerald-600 dark:bg-emerald-500"
                          style={{ height: `${revH}px` }}
                        />
                        <div
                          className="w-3.5 rounded-t-md bg-slate-300 dark:bg-slate-600"
                          style={{ height: `${cogsH}px` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                        {day.date.slice(5)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'expenseBreakdown')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline min-h-[32px]"
            >
              <span>{t(lang, 'expenses')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {!data || data.expenseBreakdown.length === 0 ? (
            <div className="flex-1 py-12 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-200 dark:border-slate-800">
              {t(lang, 'noData')}
            </div>
          ) : (
            <div className="space-y-3.5">
              {data.expenseBreakdown.map((item) => {
                const totalExp = kpis?.totalExpenses || 1;
                const pct = Math.min(100, Math.round((item.total / totalExp) * 100));
                return (
                  <div key={item.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {t(lang, item.category)}
                      </span>
                      <span className="font-mono-num text-slate-900 dark:text-slate-100">
                        {formatUSD(item.total)} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 dark:bg-amber-400 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Sales & Low Stock App Feed Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'recentSalesTitle')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline min-h-[32px]"
            >
              <span>{t(lang, 'sales')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data || data.recentSales.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'noData')}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.recentSales.map((s) => (
                <div
                  key={s.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Receipt className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {s.invoice_number}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num truncate">
                        {s.sale_date}
                        {s.customer_name ? ` · ${s.customer_name}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatUSD(s.total_amount)}
                    </div>
                    <div className="text-xs font-mono-num text-emerald-600 dark:text-emerald-400">
                      +{formatUSD(s.gross_profit)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'lowStockTitle')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline min-h-[32px]"
            >
              <span>{t(lang, 'recordPurchase')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!data || data.lowStockProducts.length === 0 ? (
            <div className="py-10 px-5 text-center text-sm text-slate-500 dark:text-slate-400">
              {lang === 'so' ? 'Dhammaan alaabtu kayd ku filan bay leeyihiin.' : 'All products are well stocked.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.lowStockProducts.map((p) => {
                const ratio =
                  p.low_stock_threshold > 0
                    ? Math.min(100, Math.round((p.quantity / p.low_stock_threshold) * 100))
                    : 0;
                return (
                  <div key={p.id} className="px-5 py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </span>
                      <span className="text-xs font-mono-num font-bold text-red-600 dark:text-red-400 shrink-0">
                        {p.quantity} / {p.low_stock_threshold}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-red-500 dark:bg-red-400"
                        style={{ width: `${Math.max(8, ratio)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
