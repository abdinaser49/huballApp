import React, { useEffect, useState } from 'react';
import { Lock, Sun, Moon, Globe, ShieldCheck, UserPlus, Mail } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import {
  apiFetch,
  checkSupabaseStatus,
  getPendingGoogleUser,
  logoutSession,
  setAuthToken,
  signInWithGoogle,
} from '../lib/api';
import { t } from '../i18n/translations';
import type { AuthUser, Language, ThemeMode } from '../types';

interface LoginViewProps {
  lang: Language;
  setLang: (l: Language) => void;
  theme: ThemeMode;
  setTheme: (th: ThemeMode) => void;
  onAuthenticated: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'signup';

export const LoginView: React.FC<LoginViewProps> = ({
  lang,
  setLang,
  theme,
  setTheme,
  onAuthenticated,
}) => {
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [supabaseReady, setSupabaseReady] = useState(false);
  const [pendingGoogle, setPendingGoogle] = useState<{ email: string; fullName: string } | null>(null);
  const [loadingSetup, setLoadingSetup] = useState(true);
  const [mode, setMode] = useState<AuthMode>('login');

  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    Promise.all([
      apiFetch<{ needsAdminSetup: boolean }>('/api/auth/setup-status').catch(() => ({
        needsAdminSetup: false,
      })),
      checkSupabaseStatus().catch(() => ({ schemaReady: false })),
      getPendingGoogleUser().catch(() => null),
    ])
      .then(([setupRes, sbStatus, googleUser]) => {
        if (!mounted) return;
        setNeedsAdminSetup(Boolean(setupRes.needsAdminSetup));
        setSupabaseReady(Boolean(sbStatus.schemaReady));
        if (googleUser) {
          setPendingGoogle(googleUser);
          setOwnerName(googleUser.fullName || '');
          setEmail(googleUser.email || '');
        }
      })
      .finally(() => {
        if (mounted) setLoadingSetup(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError('');
    setPassword('');
    setConfirmPassword('');
  }

  async function handleGoogleContinue() {
    setError('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
      setSubmitting(false);
    }
  }

  async function handleCancelGoogleSetup() {
    setSubmitting(true);
    await logoutSession();
    setPendingGoogle(null);
    setError('');
    setSubmitting(false);
  }

  async function handleCompleteGoogleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!businessName.trim() || !ownerName.trim()) {
      setError(
        lang === 'so'
          ? 'Geli magaca ganacsiga iyo magaca milkiilaha.'
          : 'Business name and owner name are required.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>(
        '/api/auth/complete-oauth-signup',
        {
          method: 'POST',
          body: JSON.stringify({ businessName, ownerName, phone }),
        }
      );
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (needsAdminSetup) {
      if (password !== confirmPassword) {
        setError(lang === 'so' ? 'Furayaasha sirta isma laha.' : 'Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ username: identifier, fullName, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Setup failed');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'signup') {
      if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError(
          lang === 'so'
            ? 'Geli cinwaan Gmail ah oo sax ah.'
            : 'Please enter a valid Gmail address.'
        );
        return;
      }
      if (password.length < 6) {
        setError(
          lang === 'so'
            ? 'Furaha sirta waa inuu ahaadaa ugu yaraan 6 xaraf.'
            : 'Password must be at least 6 characters.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(lang === 'so' ? 'Furayaasha sirta isma laha.' : 'Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            businessName,
            ownerName,
            email: email.trim().toLowerCase(),
            phone,
            password,
          }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Sign up failed');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  const isSignUp = !needsAdminSetup && mode === 'signup';
  const showGoogleButton = !needsAdminSetup && !pendingGoogle && supabaseReady;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-display font-bold text-xs flex items-center justify-center shadow-xs">
              HS
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              HUBAAL SALES
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={lang} compact />
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'so' : 'en')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'SO' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {theme === 'light' ? t(lang, 'darkMode') : t(lang, 'lightMode')}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-md">
          <section className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            {loadingSetup ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'loading')}
              </div>
            ) : pendingGoogle ? (
              <form onSubmit={handleCompleteGoogleSetup} className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-900 shrink-0">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                      {t(lang, 'completeBusinessSetup')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {t(lang, 'completeSetupHint')}
                    </p>
                    {pendingGoogle.email && (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-1">
                        {pendingGoogle.email}
                      </p>
                    )}
                  </div>
                </div>

                {error && (
                  <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t(lang, 'businessName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder={lang === 'so' ? 'Tusaale: Hubaal Trading' : 'e.g. Hubaal Trading Co.'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t(lang, 'ownerName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder={lang === 'so' ? 'Magaca milkiilaha' : 'Owner full name'}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t(lang, 'phoneOptional')}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+252 61 ..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-xs"
                >
                  {submitting ? t(lang, 'loading') : t(lang, 'createBusiness')}
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={handleCancelGoogleSetup}
                    disabled={submitting}
                    className="min-h-[44px] px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline"
                  >
                    {t(lang, 'cancelGoogleSetup')}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {!needsAdminSetup && (
                  <div
                    role="tablist"
                    aria-label={lang === 'so' ? 'Nooca Galitaanka' : 'Authentication Mode'}
                    className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      onClick={() => switchMode('login')}
                      className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                        mode === 'login'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t(lang, 'signIn')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signup'}
                      onClick={() => switchMode('signup')}
                      className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                        mode === 'signup'
                          ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t(lang, 'signUp')}
                    </button>
                  </div>
                )}

                <div className="flex items-start gap-3 pt-1">
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-900 shrink-0">
                    {needsAdminSetup ? (
                      <ShieldCheck className="w-5 h-5" />
                    ) : isSignUp ? (
                      <UserPlus className="w-5 h-5" />
                    ) : (
                      <Lock className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                      {needsAdminSetup
                        ? t(lang, 'claimAdminTitle')
                        : isSignUp
                          ? t(lang, 'createAccount')
                          : t(lang, 'signIn')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {needsAdminSetup
                        ? t(lang, 'claimAdminSubtitle')
                        : isSignUp
                          ? t(lang, 'signUpSubtitle')
                          : t(lang, 'loginSubtitle')}
                    </p>
                  </div>
                </div>

                {error && (
                  <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                {showGoogleButton && (
                  <>
                    <button
                      type="button"
                      onClick={handleGoogleContinue}
                      disabled={submitting}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2.5 transition-colors shadow-2xs"
                    >
                      <Mail className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{t(lang, 'continueWithGoogle')}</span>
                    </button>
                    <div className="relative flex items-center py-0.5">
                      <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                      <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        {t(lang, 'orSeparator')}
                      </span>
                      <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    </div>
                  </>
                )}

                {needsAdminSetup && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t(lang, 'fullName')}
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Super Admin"
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t(lang, 'username')}
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="admin"
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </>
                )}

                {isSignUp && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t(lang, 'businessName')}
                      </label>
                      <input
                        type="text"
                        required
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder={
                          lang === 'so' ? 'Tusaale: Hubaal Trading' : 'e.g. Hubaal Trading Co.'
                        }
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t(lang, 'ownerName')}
                      </label>
                      <input
                        type="text"
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder={lang === 'so' ? 'Magaca milkiilaha' : 'Owner full name'}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t(lang, 'gmailAddress')}
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="magacaaga@gmail.com"
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t(lang, 'phoneOptional')}
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+252 61 ..."
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    </div>
                  </>
                )}

                {!needsAdminSetup && mode === 'login' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t(lang, 'loginIdentifier')}
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="magacaaga@gmail.com / +252 61..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}

                <div className={needsAdminSetup || isSignUp ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t(lang, 'password')}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={needsAdminSetup || isSignUp ? 6 : undefined}
                      autoComplete={needsAdminSetup || isSignUp ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>

                  {(needsAdminSetup || isSignUp) && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t(lang, 'confirmPassword')}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-xs"
                >
                  {submitting
                    ? t(lang, 'loading')
                    : needsAdminSetup
                      ? t(lang, 'claimAdminButton')
                      : isSignUp
                        ? t(lang, 'signUp')
                        : t(lang, 'signIn')}
                </button>

                {!needsAdminSetup && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => switchMode(isSignUp ? 'login' : 'signup')}
                      className="min-h-[44px] px-3 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      {isSignUp ? t(lang, 'alreadyHaveAccount') : t(lang, 'noAccountYet')}
                    </button>
                  </div>
                )}
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
