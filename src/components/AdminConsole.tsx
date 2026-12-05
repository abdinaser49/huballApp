import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Database,
  Copy,
  Download,
  Check,
  X,
  Building2,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  ExternalLink,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import { SUPABASE_PROJECT_REF } from '../lib/supabaseClient';
import { formatUSD, t } from '../i18n/translations';
import type { AdminOverview, BusinessRecord, DeliverableFile, Language } from '../types';

interface AdminConsoleProps {
  lang: Language;
  activeTab: 'businesses' | 'deliverables';
}

export const AdminConsole: React.FC<AdminConsoleProps> = ({ lang, activeTab }) => {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableFile[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>('supabase-all-in-one');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');

  // Create / Edit modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBiz, setEditingBiz] = useState<BusinessRecord | null>(null);
  const [resetPwdBiz, setResetPwdBiz] = useState<BusinessRecord | null>(null);

  const [formName, setFormName] = useState('');
  const [formOwner, setFormOwner] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, bizRes] = await Promise.all([
        apiFetch<AdminOverview>('/api/admin/overview'),
        apiFetch<{ businesses: BusinessRecord[] }>(
          `/api/admin/businesses?search=${encodeURIComponent(search)}&status=${statusFilter}`
        ),
      ]);
      setOverview(ov);
      setBusinesses(bizRes.businesses);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab === 'deliverables' && deliverables.length === 0) {
      apiFetch<{ files: DeliverableFile[] }>('/api/admin/deliverables')
        .then((res) => {
          setDeliverables(res.files);
          if (res.files[0]) setSelectedFileId(res.files[0].id);
        })
        .catch(() => {});
    }
  }, [activeTab, deliverables.length]);

  function openCreate() {
    setEditingBiz(null);
    setFormName('');
    setFormOwner('');
    setFormPhone('');
    setFormEmail('');
    setFormAddress('');
    setFormUsername('');
    setFormPassword('');
    setShowCreateModal(true);
  }

  function openEdit(b: BusinessRecord) {
    setEditingBiz(b);
    setFormName(b.name);
    setFormOwner(b.owner_name);
    setFormPhone(b.phone);
    setFormEmail(b.email);
    setFormAddress(b.address);
    setShowCreateModal(true);
  }

  async function handleSaveBusiness(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (editingBiz) {
        await apiFetch(`/api/admin/businesses/${editingBiz.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: formName,
            ownerName: formOwner,
            phone: formPhone,
            email: formEmail,
            address: formAddress,
          }),
        });
        setBannerMsg(
          lang === 'so' ? 'Xogta ganacsiga waa la cusboonaysiiyay.' : 'Business information updated.'
        );
      } else {
        await apiFetch('/api/admin/businesses', {
          method: 'POST',
          body: JSON.stringify({
            name: formName,
            ownerName: formOwner,
            phone: formPhone,
            email: formEmail,
            address: formAddress,
            username: formUsername,
            password: formPassword,
          }),
        });
        setBannerMsg(
          lang === 'so'
            ? `Ganacsi cusub (${formUsername}) waa la abuuray.`
            : `Business account "${formName}" created for username "${formUsername}".`
        );
      }
      setShowCreateModal(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(b: BusinessRecord) {
    const nextStatus = b.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/admin/businesses/${b.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetPwdBiz) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/businesses/${resetPwdBiz.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setBannerMsg(
        lang === 'so'
          ? `Furaha sirta ee ${resetPwdBiz.username} waa la beddelay.`
          : `Password reset successfully for ${resetPwdBiz.username}.`
      );
      setResetPwdBiz(null);
      setNewPassword('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSeedDemo(b: BusinessRecord) {
    try {
      await apiFetch(`/api/admin/businesses/${b.id}/seed-demo`, { method: 'POST' });
      setBannerMsg(
        lang === 'so'
          ? `Xog tusaale ah ayaa lagu shubay ${b.name}.`
          : `Sample products, purchases, sales, and expenses seeded into "${b.name}".`
      );
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Seed failed');
    }
  }

  function downloadDeliverable(file: DeliverableFile) {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.path.split('/').pop() || `${file.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (activeTab === 'deliverables') {
    const activeFile = deliverables.find((f) => f.id === selectedFileId) ?? deliverables[0];
    return (
      <div className="space-y-5 sm:space-y-6">
        <section className="rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-600 to-slate-900 text-white p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <div className="text-xs font-medium text-emerald-100">Flutter + Supabase Kit</div>
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                {t(lang, 'deliverables')}
              </h2>
              <p className="text-xs text-emerald-100/90">
                All-in-One Supabase PostgreSQL SQL, Row Level Security, Atomic Accounting RPCs, and Clean Architecture Flutter source bundle.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={`https://supabase.com/dashboard/project/${SUPABASE_PROJECT_REF}/sql/new`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white/15 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Supabase SQL Editor</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  const token = getAuthToken();
                  const res = await fetch('/api/admin/flutter-zip', {
                    headers: token ? { Authorization: `Bearer ${token}` } : {},
                  });
                  if (!res.ok) return;
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'hubaal-sales-flutter.zip';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>
                  {lang === 'so' ? 'Soo Deji Mashruuca Flutter (.zip)' : 'Download Flutter (.zip)'}
                </span>
              </button>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-xs max-h-[640px] overflow-y-auto">
            {deliverables.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedFileId(file.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors ${
                  activeFile?.id === file.id
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="text-sm font-semibold">{file.title}</div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {file.path}
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            {activeFile ? (
              <>
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {activeFile.title}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                      {activeFile.path}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(activeFile.content);
                        setCopiedId(activeFile.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {copiedId === activeFile.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === activeFile.id ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadDeliverable(activeFile)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
                <pre className="p-5 text-xs font-mono overflow-x-auto max-h-[580px] bg-slate-950 text-slate-100 leading-relaxed">
                  <code>{activeFile.content}</code>
                </pre>
              </>
            ) : (
              <div className="p-8 text-sm text-slate-500">{t(lang, 'loading')}</div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-600 to-slate-900 text-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-emerald-100">HUBAAL SALES · Super Admin</div>
            <div className="text-2xl sm:text-3xl font-bold font-mono-num">
              {formatUSD(overview?.totalNetworkSales ?? 0)}
            </div>
            <div className="text-xs text-emerald-100">{t(lang, 'networkSales')}</div>
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>{t(lang, 'createBusiness')}</span>
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t(lang, 'totalBusinesses')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {overview?.totalBusinesses ?? 0}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t(lang, 'activeAccounts')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
            {overview?.activeBusinesses ?? 0}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t(lang, 'suspendedAccounts')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono-num text-amber-600 dark:text-amber-400">
            {overview?.suspendedBusinesses ?? 0}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t(lang, 'networkSales')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
            {formatUSD(overview?.totalNetworkSales ?? 0)}
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div className="px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-4">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg('')} className="hover:opacity-70">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              lang === 'so' ? 'Raadi ganacsi ama isticmaale...' : 'Search business, owner, or username...'
            }
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(['all', 'active', 'suspended'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {st === 'all' ? t(lang, 'allStatuses') : t(lang, st)}
            </button>
          ))}
        </div>
      </div>

      {/* Businesses List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {loading ? (
            <div className="py-8 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
          ) : businesses.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
          ) : (
            businesses.map((b) => (
              <div key={b.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {b.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {b.owner_name} · <span className="font-mono">{b.username}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatUSD(b.total_sales)}
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        b.status === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {b.status === 'active' ? t(lang, 'active') : t(lang, 'suspended')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  {b.product_count === 0 && (
                    <button
                      type="button"
                      onClick={() => handleSeedDemo(b)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      aria-label={t(lang, 'seedDemo')}
                    >
                      <Database className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    aria-label={t(lang, 'edit')}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetPwdBiz(b);
                      setNewPassword('');
                    }}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    aria-label={t(lang, 'resetPassword')}
                  >
                    <KeyRound className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleStatus(b)}
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 ${
                      b.status === 'active'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                    aria-label={b.status === 'active' ? t(lang, 'suspend') : t(lang, 'reactivate')}
                  >
                    {b.status === 'active' ? (
                      <PauseCircle className="w-4 h-4" />
                    ) : (
                      <PlayCircle className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900">
                <th className="py-3 px-4">{t(lang, 'businessName')}</th>
                <th className="py-3 px-4">{t(lang, 'ownerName')}</th>
                <th className="py-3 px-4">{t(lang, 'username')}</th>
                <th className="py-3 px-4">{t(lang, 'status')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'products')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'totalSales')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {t(lang, 'loading')}
                  </td>
                </tr>
              ) : businesses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                businesses.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      <div>{b.name}</div>
                      {b.phone && (
                        <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          {b.phone}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{b.owner_name}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {b.username}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          b.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {b.status === 'active' ? t(lang, 'active') : t(lang, 'suspended')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {b.product_count}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 dark:text-slate-100">
                      {formatUSD(b.total_sales)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {b.product_count === 0 && (
                          <button
                            type="button"
                            onClick={() => handleSeedDemo(b)}
                            title={t(lang, 'seedDemo')}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Database className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(b)}
                          title={t(lang, 'edit')}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwdBiz(b);
                            setNewPassword('');
                          }}
                          title={t(lang, 'resetPassword')}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(b)}
                          title={b.status === 'active' ? t(lang, 'suspend') : t(lang, 'reactivate')}
                          className={`p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                            b.status === 'active'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {b.status === 'active' ? (
                            <PauseCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Business Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingBiz ? t(lang, 'edit') : t(lang, 'createBusiness')}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveBusiness} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'businessName')}
                  </label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'ownerName')}
                  </label>
                  <input
                    required
                    value={formOwner}
                    onChange={(e) => setFormOwner(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'phone')}
                  </label>
                  <input
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'email')}
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t(lang, 'address')}
                </label>
                <input
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {!editingBiz && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t(lang, 'username')}
                    </label>
                    <input
                      required
                      value={formUsername}
                      onChange={(e) => setFormUsername(e.target.value)}
                      placeholder="e.g. baraka_store"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t(lang, 'password')}
                    </label>
                    <input
                      required
                      type="password"
                      minLength={6}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {submitting ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetPwdBiz && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'resetPassword')} — {resetPwdBiz.username}
            </h3>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t(lang, 'newPassword')}
                </label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setResetPwdBiz(null)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {t(lang, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
