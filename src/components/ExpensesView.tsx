import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Home, Plus, Receipt, Trash2, Truck, Users, Wallet, X, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatUSD, t } from '../i18n/translations';
import type { ExpenseCategory, ExpenseRecord, Language } from '../types';

interface ExpensesViewProps {
  lang: Language;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = ['rent', 'transport', 'electricity', 'salaries', 'other'];

function categoryIcon(cat: ExpenseCategory) {
  if (cat === 'rent') return Home;
  if (cat === 'transport') return Truck;
  if (cat === 'electricity') return Zap;
  if (cat === 'salaries') return Users;
  return Receipt;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({ lang }) => {
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [summary, setSummary] = useState<Array<{ category: ExpenseCategory; total: number }>>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [showModal, setShowModal] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('rent');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        expenses: ExpenseRecord[];
        summary: Array<{ category: ExpenseCategory; total: number }>;
        pagination: { totalPages: number };
      }>(`/api/business/expenses?page=${page}&limit=25`);
      setExpenses(res.expenses);
      setSummary(res.summary);
      setTotalPages(res.pagination.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const totalAllExpenses = useMemo(
    () => summary.reduce((sum, item) => sum + item.total, 0),
    [summary]
  );

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === 'all') return expenses;
    return expenses.filter((e) => e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/business/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category,
          description,
          amount: Number(amount),
          expenseDate,
        }),
      });
      setShowModal(false);
      setDescription('');
      setAmount('');
      await loadExpenses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/business/expenses/${id}`, { method: 'DELETE' });
      await loadExpenses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense');
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Modern App Expenses Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 shadow-sm border border-emerald-600/30">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-emerald-100/85">
              {t(lang, 'totalExpenses')}
            </div>
            <div className="mt-1.5 font-display text-3xl font-bold tracking-tight font-mono-num">
              {loading ? '—' : formatUSD(totalAllExpenses)}
            </div>
            <p className="mt-1.5 text-xs text-emerald-100/75">
              {lang === 'so'
                ? 'Kharashaadka shaqada (kiro, gaadiid, koronto, mushahar) waxaa si toos ah looga jaraa faa’iidada saafiga ah.'
                : 'Operating costs across rent, transport, electricity, salaries, and other categories.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 text-sm font-bold shadow-xs transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t(lang, 'recordExpense')}</span>
          </button>
        </div>
      </section>

      {/* Interactive Category Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {EXPENSE_CATEGORIES.map((cat) => {
          const found = summary.find((s) => s.category === cat);
          const Icon = categoryIcon(cat);
          const active = categoryFilter === cat;
          const pct = totalAllExpenses > 0 ? Math.round(((found?.total ?? 0) / totalAllExpenses) * 100) : 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(active ? 'all' : cat)}
              className={`text-left p-4 rounded-2xl border transition-colors ${
                active
                  ? 'border-amber-500 bg-amber-50/60 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                  {t(lang, cat)}
                </span>
                <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2.5 text-lg font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatUSD(found?.total ?? 0)}
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-amber-500 rounded-full" style={{ width: `${pct}%` }} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Expenses Feed (Mobile) + Table (Desktop) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
          ) : (
            filteredExpenses.map((ex) => {
              const Icon = categoryIcon(ex.category);
              return (
                <div key={ex.id} className="p-4 flex items-center justify-between gap-3 min-h-[72px]">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {t(lang, ex.category)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        <span className="font-mono-num">{ex.expense_date}</span> · {ex.description || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-mono-num text-amber-600 dark:text-amber-400">
                      {formatUSD(ex.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(ex.id)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400"
                      aria-label={t(lang, 'delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900">
                <th className="py-3.5 px-5">{t(lang, 'expenseDate')}</th>
                <th className="py-3.5 px-4">{t(lang, 'category')}</th>
                <th className="py-3.5 px-4">{t(lang, 'description')}</th>
                <th className="py-3.5 px-4 text-right">{t(lang, 'amount')}</th>
                <th className="py-3.5 px-5 text-right">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    {t(lang, 'loading')}
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((ex) => {
                  const Icon = categoryIcon(ex.category);
                  return (
                    <tr key={ex.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-5 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                        {ex.expense_date}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 inline-flex items-center justify-center">
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span>{t(lang, ex.category)}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400">
                        {ex.description || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-bold text-amber-600 dark:text-amber-400">
                        {formatUSD(ex.amount)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(ex.id)}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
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

      {/* Add Expense Modal (Bottom Sheet on Mobile) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Wallet className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold">{t(lang, 'recordExpense')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t(lang, 'category')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {EXPENSE_CATEGORIES.map((c) => {
                    const Icon = categoryIcon(c);
                    const active = category === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCategory(c)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t(lang, c)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'amount')}
                  </label>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'expenseDate')}
                  </label>
                  <input
                    required
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t(lang, 'description')}
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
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
                  className="min-h-[44px] px-6 py-2 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {submitting ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
