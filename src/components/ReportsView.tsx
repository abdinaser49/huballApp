import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, FileDown, FileSpreadsheet } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportReportExcel, exportReportPdf } from '../lib/exportReports';
import { formatPaymentLabel } from '../lib/paymentProviders';
import { formatUSD, t } from '../i18n/translations';
import type { Language, ReportResponse } from '../types';

interface ReportsViewProps {
  lang: Language;
  businessName: string;
}

type ReportType = 'profit_loss' | 'sales' | 'purchases' | 'expenses' | 'inventory';
type PeriodType = 'daily' | 'weekly' | 'monthly' | 'annual' | 'custom';

export const ReportsView: React.FC<ReportsViewProps> = ({ lang, businessName }) => {
  const [reportType, setReportType] = useState<ReportType>('profit_loss');
  const [period, setPeriod] = useState<PeriodType>('monthly');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [appliedRange, setAppliedRange] = useState<{ start: string; end: string } | null>(null);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs =
        period === 'custom' && appliedRange
          ? `type=${reportType}&period=custom&startDate=${appliedRange.start}&endDate=${appliedRange.end}`
          : `type=${reportType}&period=${period}`;
      const res = await apiFetch<ReportResponse>(`/api/business/reports?${qs}`);
      setReport(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [reportType, period, appliedRange]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <div className="space-y-5">
      {/* Modern App Reports Hero Card */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 shadow-sm border border-emerald-600/30">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-100/85">
              <span>{t(lang, 'reports')}</span>
              {report && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Calendar className="w-3.5 h-3.5" />
                    {report.range.startDate} → {report.range.endDate}
                  </span>
                </>
              )}
            </div>
            <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
              <span className="font-display text-3xl font-bold tracking-tight font-mono-num">
                {loading || !report ? '—' : formatUSD(report.summary.netProfit)}
              </span>
              <span className="text-xs text-emerald-200">{t(lang, 'netProfit')}</span>
            </div>
            <p className="mt-1.5 text-xs text-emerald-100/75">
              {lang === 'so'
                ? 'Soo saar warbixinnada maaliyadeed ee PDF iyo Excel (.xlsx) oo leh xisaabaad sax ah.'
                : 'Generate clean financial PDF and Excel (.xlsx) statements across any timeframe.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!report}
              onClick={() => report && exportReportPdf(report, reportType, businessName, lang)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white text-xs font-semibold border border-white/15 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-4 h-4 text-rose-200" />
              <span>{t(lang, 'exportPdf')}</span>
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={() => report && exportReportExcel(report, reportType, businessName, lang)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 text-xs font-bold shadow-xs transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>{t(lang, 'exportExcel')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Report Type & Period Selectors */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
          {(
            [
              ['profit_loss', 'profitLossReport'],
              ['sales', 'salesReport'],
              ['purchases', 'purchaseReport'],
              ['expenses', 'expenseReport'],
              ['inventory', 'inventoryReport'],
            ] as const
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              onClick={() => setReportType(key)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                reportType === key
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t(lang, labelKey)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
            {(
              [
                ['daily', 'daily'],
                ['weekly', 'weekly'],
                ['monthly', 'monthly'],
                ['annual', 'annual'],
                ['custom', 'customRange'],
              ] as const
            ).map(([key, labelKey]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  period === key
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t(lang, labelKey)}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[38px] px-2.5 py-1 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
              />
              <span className="text-xs text-slate-400">→</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[38px] px-2.5 py-1 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
              />
              <button
                type="button"
                onClick={() => setAppliedRange({ start: startDate, end: endDate })}
                className="min-h-[38px] px-3.5 py-1 text-xs font-bold rounded-xl bg-emerald-600 text-white"
              >
                {t(lang, 'apply')}
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Report Preview Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {loading || !report ? (
          <div className="p-10 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
        ) : reportType === 'profit_loss' ? (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-900">
                <th className="py-3.5 px-5">{t(lang, 'profitLossReport')}</th>
                <th className="py-3.5 px-5 text-right">USD ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr>
                <td className="py-3.5 px-5 font-medium">{t(lang, 'totalSales')}</td>
                <td className="py-3.5 px-5 text-right font-mono-num font-semibold">
                  {formatUSD(report.summary.revenue)}
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 text-slate-600 dark:text-slate-400">{t(lang, 'cogs')}</td>
                <td className="py-3.5 px-5 text-right font-mono-num text-slate-600 dark:text-slate-400">
                  ({formatUSD(report.summary.cogs)})
                </td>
              </tr>
              <tr className="bg-slate-50/60 dark:bg-slate-800/30">
                <td className="py-3.5 px-5 font-semibold">{t(lang, 'grossProfit')}</td>
                <td className="py-3.5 px-5 text-right font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                  {formatUSD(report.summary.grossProfit)}
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 text-slate-600 dark:text-slate-400">{t(lang, 'totalExpenses')}</td>
                <td className="py-3.5 px-5 text-right font-mono-num text-amber-600 dark:text-amber-400">
                  ({formatUSD(report.summary.totalExpenses)})
                </td>
              </tr>
              <tr className="bg-emerald-50/50 dark:bg-emerald-950/25">
                <td className="py-4 px-5 font-bold">{t(lang, 'netProfit')}</td>
                <td
                  className={`py-4 px-5 text-right font-mono-num font-bold text-base ${
                    report.summary.netProfit >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatUSD(report.summary.netProfit)}
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 text-slate-500">{t(lang, 'totalPurchases')}</td>
                <td className="py-3.5 px-5 text-right font-mono-num text-slate-500">
                  {formatUSD(report.summary.totalPurchases)}
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 text-slate-500">{t(lang, 'remainingStockValue')}</td>
                <td className="py-3.5 px-5 text-right font-mono-num text-slate-500">
                  {formatUSD(report.summary.inventoryValue)}
                </td>
              </tr>
            </tbody>
          </table>
        ) : reportType === 'sales' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-900">
                  <th className="py-3.5 px-4">{t(lang, 'invoice')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'date')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'paymentMethod')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'customerName')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'revenue')}</th>
                  <th className="py-3.5 px-4 text-right">COGS</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'grossProfit')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.salesRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      {t(lang, 'noData')}
                    </td>
                  </tr>
                ) : (
                  report.salesRows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono text-xs font-semibold">{r.invoice_number}</td>
                      <td className="py-3 px-4 font-mono-num text-xs">{r.sale_date}</td>
                      <td className="py-3 px-4 text-xs">{formatPaymentLabel(r.payment_method, lang)}</td>
                      <td className="py-3 px-4">{r.customer_name || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatUSD(r.total_amount)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatUSD(r.total_cogs)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatUSD(r.gross_profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : reportType === 'purchases' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-900">
                  <th className="py-3.5 px-4">{t(lang, 'date')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'supplierName')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'paymentStatus')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.purchaseRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      {t(lang, 'noData')}
                    </td>
                  </tr>
                ) : (
                  report.purchaseRows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono-num text-xs">{r.purchase_date}</td>
                      <td className="py-3 px-4 font-medium">{r.supplier_name}</td>
                      <td className="py-3 px-4 text-xs">{r.payment_status}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {formatUSD(r.total_amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : reportType === 'expenses' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-900">
                  <th className="py-3.5 px-4">{t(lang, 'date')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'category')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'description')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.expenseRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      {t(lang, 'noData')}
                    </td>
                  </tr>
                ) : (
                  report.expenseRows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono-num text-xs">{r.expense_date}</td>
                      <td className="py-3 px-4 font-medium">{t(lang, r.category)}</td>
                      <td className="py-3 px-4">{r.description || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {formatUSD(r.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-900">
                  <th className="py-3.5 px-4">{t(lang, 'productName')}</th>
                  <th className="py-3.5 px-4">{t(lang, 'category')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'quantity')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'purchasePrice')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'sellingPrice')}</th>
                  <th className="py-3.5 px-4 text-right">{t(lang, 'stockValue')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.inventoryRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      {t(lang, 'noData')}
                    </td>
                  </tr>
                ) : (
                  report.inventoryRows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-medium">{r.name}</td>
                      <td className="py-3 px-4 text-slate-500">{r.category_name}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{r.quantity}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatUSD(r.purchase_price)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatUSD(r.selling_price)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {formatUSD(r.stock_value)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
