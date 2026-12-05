import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Landmark,
  LogOut,
  Moon,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Settings,
  Smartphone,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getPaymentIcon, getPaymentTint } from '../lib/paymentProviders';
import { t } from '../i18n/translations';
import { PWAInstallButton } from './PWAInstallButton';
import type { AuthUser, Language, PaymentMethodOption, PaymentProviderType, ThemeMode } from '../types';

interface SettingsViewProps {
  user: AuthUser;
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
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

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  lang,
  setLang,
  theme,
  setTheme,
  onUserUpdated,
  onLogout,
}) => {
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState<PaymentProviderType>('mobile_money');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [editingProfile, setEditingProfile] = useState(false);
  const [profileFullName, setProfileFullName] = useState(user.fullName);
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [profileBusinessName, setProfileBusinessName] = useState(user.businessName || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingData, setResettingData] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  useEffect(() => {
    if (!editingProfile) {
      setProfileFullName(user.fullName);
      setProfilePhone(user.phone || '');
      setProfileBusinessName(user.businessName || '');
    }
  }, [user, editingProfile]);

  const loadPaymentMethods = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ paymentMethods: PaymentMethodOption[] }>('/api/business/payment-methods');
      setPaymentMethods(res.paymentMethods);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load payment companies');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPaymentMethods();
  }, [loadPaymentMethods]);

  async function handleAddProvider(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/business/payment-methods', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed, providerType }),
      });
      setName('');
      await loadPaymentMethods();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add payment company');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteProvider(pm: PaymentMethodOption) {
    setDeletingId(pm.id);
    setError('');
    try {
      await apiFetch(`/api/business/payment-methods/${pm.id}`, { method: 'DELETE' });
      await loadPaymentMethods();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove payment company');
    } finally {
      setDeletingId(null);
    }
  }

  function openProfileEditor() {
    setProfileFullName(user.fullName);
    setProfilePhone(user.phone || '');
    setProfileBusinessName(user.businessName || '');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setProfileError('');
    setProfileSuccess('');
    setEditingProfile(true);
  }

  function cancelProfileEditor() {
    setEditingProfile(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setProfileError('');
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');

    const trimmedName = profileFullName.trim();
    if (trimmedName.length < 2) {
      setProfileError(
        lang === 'so'
          ? 'Magaca buuxa waa inuu ahaadaa ugu yaraan 2 xaraf.'
          : 'Full name must be at least 2 characters.'
      );
      return;
    }

    if (newPassword || confirmNewPassword) {
      if (newPassword.length < 6) {
        setProfileError(t(lang, 'passwordMinLength'));
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setProfileError(t(lang, 'passwordMismatch'));
        return;
      }
    }

    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: trimmedName,
          phone: profilePhone.trim(),
          businessName: user.role === 'business_admin' ? profileBusinessName.trim() : undefined,
          currentPassword,
          newPassword,
        }),
      });
      onUserUpdated(res.user);
      setEditingProfile(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setProfileSuccess(t(lang, 'profileUpdated'));
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleResetAllData(e: React.FormEvent) {
    e.preventDefault();
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') return;
    setResettingData(true);
    setResetError('');
    setResetSuccess('');
    try {
      await apiFetch('/api/business/reset-data', {
        method: 'POST',
        body: JSON.stringify({ confirmation: 'RESET' }),
      });
      setResetModalOpen(false);
      setResetConfirmText('');
      setResetSuccess(t(lang, 'resetDataSuccess'));
      await loadPaymentMethods();
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : 'Failed to reset business data');
    } finally {
      setResettingData(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'settings')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'so'
              ? 'Maamul shirkadaha lacag-bixinta, luuqadda, muuqaalka, iyo xisaabta ganacsiga.'
              : 'Manage payment companies, language, appearance, and your business account.'}
          </p>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Payment Companies Configuration */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'paymentProviders')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(lang, 'customProviderHint')}
            </p>
          </div>
          <span className="text-xs font-mono-num font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            {paymentMethods.length}
          </span>
        </div>

        <div className="p-5 space-y-5">
          <form
            onSubmit={handleAddProvider}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t(lang, 'addPaymentProvider')}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t(lang, 'providerNamePlaceholder')}
                className="flex-1 min-h-[42px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={submitting || name.trim().length < 2}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{submitting ? t(lang, 'loading') : t(lang, 'addPaymentProvider')}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PROVIDER_TYPES.map((pt) => {
                const Icon = pt.icon;
                const active = providerType === pt.key;
                return (
                  <button
                    key={pt.key}
                    type="button"
                    onClick={() => setProviderType(pt.key)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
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
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">{t(lang, 'loading')}</div>
            ) : (
              paymentMethods.map((pm) => {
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
                        onClick={() => handleDeleteProvider(pm)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
                        aria-label={t(lang, 'delete')}
                        title={t(lang, 'delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Appearance & Language */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'appearance')}
          </h2>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'so' ? 'Luuqadda' : 'Language'}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  lang === 'en'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('so')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  lang === 'so'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Af-Soomaali
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {lang === 'so' ? 'Muuqaalka Shaashadda' : 'Theme'}
            </div>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  theme === 'light'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{t(lang, 'lightMode')}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  theme === 'dark'
                    ? 'bg-slate-800 text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{t(lang, 'darkMode')}</span>
              </button>
            </div>
          </div>

          <div className="pt-1">
            <PWAInstallButton lang={lang} />
          </div>
        </section>

        {/* Business & Account */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'accountInfo')}
              </h2>
              {!editingProfile && (
                <button
                  type="button"
                  onClick={openProfileEditor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{t(lang, 'editProfile')}</span>
                </button>
              )}
            </div>

            {profileSuccess && (
              <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{profileSuccess}</span>
              </div>
            )}

            {profileError && (
              <div className="px-3.5 py-2.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {profileError}
              </div>
            )}

            {editingProfile ? (
              <form onSubmit={handleSaveProfile} className="space-y-3 pt-1">
                {user.role === 'business_admin' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t(lang, 'businessName')}
                    </label>
                    <input
                      value={profileBusinessName}
                      onChange={(e) => setProfileBusinessName(e.target.value)}
                      maxLength={80}
                      className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {t(lang, 'fullName')}
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={profileFullName}
                    onChange={(e) => setProfileFullName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {t(lang, 'phoneNumber')}
                  </label>
                  <input
                    type="tel"
                    maxLength={30}
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="+252..."
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{t(lang, 'changePasswordOptional')}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1"
                    >
                      {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {t(lang, 'leaveBlankKeepPassword')}
                  </p>

                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={t(lang, 'currentPassword')}
                    autoComplete="current-password"
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t(lang, 'newPassword')}
                    autoComplete="new-password"
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />

                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder={t(lang, 'confirmNewPassword')}
                    autoComplete="new-password"
                    className="w-full min-h-[40px] px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="flex-1 min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                  >
                    {savingProfile ? t(lang, 'loading') : t(lang, 'save')}
                  </button>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={cancelProfileEditor}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {t(lang, 'cancel')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{t(lang, 'businessName')}</span>
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {user.businessName || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    <span>{t(lang, 'fullName')}</span>
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {user.fullName}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>{t(lang, 'phoneNumber')}</span>
                  </span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {user.phone || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-500 dark:text-slate-400">{t(lang, 'username')}</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">{user.username}</span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(lang, 'signOut')}</span>
          </button>
        </section>
      </div>

      {user.role === 'business_admin' && (
        <section className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <h2 className="font-display text-sm font-bold">{t(lang, 'dangerZone')}</h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'resetAllDataHint')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetConfirmText('');
                setResetError('');
                setResetModalOpen(true);
              }}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t(lang, 'resetAllData')}</span>
            </button>
          </div>

          {resetSuccess && (
            <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{resetSuccess}</span>
            </div>
          )}
        </section>
      )}

      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
                <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/60 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {t(lang, 'resetConfirmTitle')}
                </h3>
              </div>
              <button
                type="button"
                disabled={resettingData}
                onClick={() => setResetModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t(lang, 'resetConfirmBody')}
            </p>

            {resetError && (
              <div className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {resetError}
              </div>
            )}

            <form onSubmit={handleResetAllData} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {t(lang, 'resetTypePrompt')}
                </label>
                <input
                  required
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="RESET"
                  autoFocus
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-600"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={resettingData}
                  onClick={() => setResetModalOpen(false)}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={resettingData || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                >
                  {resettingData ? t(lang, 'loading') : t(lang, 'resetAllData')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
