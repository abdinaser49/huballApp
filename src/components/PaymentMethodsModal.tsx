import React, { useState } from 'react';
import { Banknote, CreditCard, Landmark, Plus, Smartphone, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getPaymentIcon, getPaymentTint } from '../lib/paymentProviders';
import { t } from '../i18n/translations';
import type { Language, PaymentMethodOption, PaymentProviderType } from '../types';

interface PaymentMethodsModalProps {
  lang: Language;
  paymentMethods: PaymentMethodOption[];
  onChanged: (methods: PaymentMethodOption[], newlyAddedName?: string) => void;
  onClose: () => void;
}

const PROVIDER_TYPES: Array<{
  key: PaymentProviderType;
  labelEn: string;
  labelSo: string;
  icon: typeof Smartphone;
}> = [
  { key: 'mobile_money', labelEn: 'Mobile Money', labelSo: 'Mobile Money', icon: Smartphone },
  { key: 'bank', labelEn: 'Bank', labelSo: 'Bangi', icon: Landmark },
  { key: 'cash', labelEn: 'Cash', labelSo: 'Kaash', icon: Banknote },
  { key: 'credit', labelEn: 'Credit', labelSo: 'Dayn', icon: CreditCard },
];

export const PaymentMethodsModal: React.FC<PaymentMethodsModalProps> = ({
  lang,
  paymentMethods,
  onChanged,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState<PaymentProviderType>('mobile_money');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch<{ paymentMethod: PaymentMethodOption }>('/api/business/payment-methods', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed, providerType }),
      });
      const res = await apiFetch<{ paymentMethods: PaymentMethodOption[] }>('/api/business/payment-methods');
      setName('');
      onChanged(res.paymentMethods, trimmed);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add payment company');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(pm: PaymentMethodOption) {
    setDeletingId(pm.id);
    setError('');
    try {
      await apiFetch(`/api/business/payment-methods/${pm.id}`, { method: 'DELETE' });
      const res = await apiFetch<{ paymentMethods: PaymentMethodOption[] }>('/api/business/payment-methods');
      onChanged(res.paymentMethods);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove payment company');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col max-h-[90vh] overflow-hidden">
        <div className="px-6 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {t(lang, 'managePaymentProviders')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(lang, 'customProviderHint')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form
            onSubmit={handleAdd}
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t(lang, 'addPaymentProvider')}
            </div>

            <input
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t(lang, 'providerNamePlaceholder')}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PROVIDER_TYPES.map((pt) => {
                const Icon = pt.icon;
                const active = providerType === pt.key;
                return (
                  <button
                    key={pt.key}
                    type="button"
                    onClick={() => setProviderType(pt.key)}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lang === 'so' ? pt.labelSo : pt.labelEn}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={submitting || name.trim().length < 2}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? t(lang, 'loading') : t(lang, 'addPaymentProvider')}</span>
            </button>
          </form>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t(lang, 'paymentProviders')} ({paymentMethods.length})
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {paymentMethods.map((pm) => {
                const Icon = getPaymentIcon(pm.provider_type);
                const tint = getPaymentTint(pm.provider_type);
                return (
                  <div
                    key={pm.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-slate-900"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${tint}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {pm.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {pm.is_default ? t(lang, 'builtInProvider') : t(lang, 'customProvider')}
                        </div>
                      </div>
                    </div>

                    {paymentMethods.length > 1 && (
                      <button
                        type="button"
                        disabled={deletingId === pm.id}
                        onClick={() => handleDelete(pm)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
                        aria-label={t(lang, 'delete')}
                        title={t(lang, 'delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
