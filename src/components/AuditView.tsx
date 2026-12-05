import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, History, PackageCheck, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatUSD, t } from '../i18n/translations';
import type { Language } from '../types';

interface AuditViewProps {
  lang: Language;
}

interface StockMovementRow {
  id: string;
  product_name: string;
  movement_type: string;
  quantity_change: number;
  balance_after: number;
  unit_cost: number;
  notes: string;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  actor_username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export const AuditView: React.FC<AuditViewProps> = ({ lang }) => {
  const [stockMovements, setStockMovements] = useState<StockMovementRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ stockMovements: StockMovementRow[]; auditLogs: AuditLogRow[] }>('/api/business/audit')
      .then((res) => {
        setStockMovements(res.stockMovements);
        setAuditLogs(res.auditLogs);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-72 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  const inboundCount = stockMovements.filter((m) => m.quantity_change > 0).length;
  const outboundCount = stockMovements.filter((m) => m.quantity_change < 0).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-600 to-slate-900 text-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-emerald-100">{t(lang, 'audit')}</div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {lang === 'so' ? 'Dhaqdhaqaaqa Kaydka & Baaritaanka' : 'Inventory & Audit Trail'}
            </h2>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="px-3.5 py-2 rounded-xl bg-white/10 backdrop-blur-xs">
              <div className="text-emerald-100">{lang === 'so' ? 'Soo Galay' : 'Stock In'}</div>
              <div className="font-mono-num text-base font-bold">{inboundCount}</div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-white/10 backdrop-blur-xs">
              <div className="text-emerald-100">{lang === 'so' ? 'Baxay' : 'Stock Out'}</div>
              <div className="font-mono-num text-base font-bold">{outboundCount}</div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-white/10 backdrop-blur-xs">
              <div className="text-emerald-100">{lang === 'so' ? 'Diiwaanka' : 'Audit Events'}</div>
              <div className="font-mono-num text-base font-bold">{auditLogs.length}</div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Stock Movements */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <PackageCheck className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              {lang === 'so' ? 'Dhaqdhaqaaqa Kaydka (Stock Movements)' : 'Stock Movements Ledger'}
            </h3>
          </div>

          <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
            {stockMovements.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">{t(lang, 'noData')}</div>
            ) : (
              stockMovements.map((m) => (
                <div key={m.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        m.quantity_change >= 0
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {m.quantity_change >= 0 ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {m.product_name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        {m.movement_type} · {lang === 'so' ? 'Haraaga' : 'Bal'}: {m.balance_after}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-bold font-mono-num ${
                        m.quantity_change >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      {formatUSD(m.unit_cost)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto max-h-[540px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-900">
                  <th className="py-3 px-4">{t(lang, 'productName')}</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {stockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      {t(lang, 'noData')}
                    </td>
                  </tr>
                ) : (
                  stockMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {m.product_name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500 capitalize">{m.movement_type}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono-num font-bold ${
                          m.quantity_change >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{m.balance_after}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatUSD(m.unit_cost)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Audit Logs */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              {lang === 'so' ? 'Diiwaanka Baaritaanka (Audit Logs)' : 'Account Audit Logs'}
            </h3>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {auditLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">{t(lang, 'noData')}</div>
            ) : (
              auditLogs.map((a) => (
                <div key={a.id} className="px-4 py-3.5 flex items-start gap-3 text-xs">
                  <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {a.action}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                        {a.created_at.slice(0, 16)}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      @{a.actor_username} · {a.entity_type}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
