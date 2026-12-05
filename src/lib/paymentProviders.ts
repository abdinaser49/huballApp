import { Banknote, CreditCard, Landmark, Smartphone, type LucideIcon } from 'lucide-react';
import { t } from '../i18n/translations';
import type { Language, PaymentMethodOption, PaymentProviderType } from '../types';

export function inferProviderType(
  methodName: string,
  methods: PaymentMethodOption[] = []
): PaymentProviderType {
  const found = methods.find((m) => m.name.toLowerCase() === methodName.trim().toLowerCase());
  if (found) return found.provider_type;

  const lower = methodName.trim().toLowerCase();
  if (
    lower === 'mobile_money' ||
    lower.includes('evc') ||
    lower.includes('zaad') ||
    lower.includes('sahal') ||
    lower.includes('edahab') ||
    lower.includes('jeeb') ||
    lower.includes('wallet') ||
    lower.includes('waafi') ||
    lower.includes('hormuud') ||
    lower.includes('telesom') ||
    lower.includes('golis') ||
    lower.includes('somtel') ||
    lower.includes('somnet')
  ) {
    return 'mobile_money';
  }
  if (
    lower === 'bank' ||
    lower.includes('bank') ||
    lower.includes('salaam') ||
    lower.includes('ibs') ||
    lower.includes('amal') ||
    lower.includes('dahabshiil bank') ||
    lower.includes('premier bank')
  ) {
    return 'bank';
  }
  if (lower === 'credit' || lower.includes('dayn') || lower.includes('credit')) {
    return 'credit';
  }
  return 'cash';
}

export function getPaymentIcon(type: PaymentProviderType): LucideIcon {
  if (type === 'mobile_money') return Smartphone;
  if (type === 'bank') return Landmark;
  if (type === 'credit') return CreditCard;
  return Banknote;
}

export function getPaymentTint(type: PaymentProviderType): string {
  if (type === 'mobile_money') {
    return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400';
  }
  if (type === 'bank') {
    return 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400';
  }
  if (type === 'credit') {
    return 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400';
  }
  return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
}

export function formatPaymentLabel(method: string, lang: Language): string {
  const lower = method.trim().toLowerCase();
  if (lower === 'cash') return 'Kaash (Cash)';
  if (lower === 'mobile_money') return 'EVC Plus (Hormuud)';
  if (lower === 'bank') return 'Salaam Somali Bank';
  if (lower === 'credit') return t(lang, 'credit');
  return method;
}

export function formatSplitPaymentSummary(
  payments: Array<{ payment_method: string; amount: number }>
): string {
  if (payments.length === 0) return 'Kaash (Cash)';
  if (payments.length === 1) return payments[0].payment_method;
  return payments
    .map((p) => `${p.payment_method}: $${Number(p.amount).toFixed(2)}`)
    .join(' + ');
}

export function parseSplitPaymentSummary(
  method: string
): Array<{ payment_method: string; amount: number }> {
  const trimmed = method.trim();
  if (!trimmed.includes(': $')) return [];
  const parts = trimmed.split(' + ');
  const parsed: Array<{ payment_method: string; amount: number }> = [];
  for (const part of parts) {
    const idx = part.lastIndexOf(': $');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const amt = Number(part.slice(idx + 3).trim());
    if (name && Number.isFinite(amt) && amt > 0) {
      parsed.push({ payment_method: name, amount: amt });
    }
  }
  return parsed.length > 1 ? parsed : [];
}

