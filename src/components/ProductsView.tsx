import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FolderPlus,
  ImagePlus,
  Package,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { compressProductImage } from '../lib/imageUtils';
import { formatUSD, t } from '../i18n/translations';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ProductThumb } from './ProductThumb';
import type { Category, Language, Product } from '../types';

interface ProductsViewProps {
  lang: Language;
}

export const ProductsView: React.FC<ProductsViewProps> = ({ lang }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showProductModal, setShowProductModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [imageUrl, setImageUrl] = useState('');
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageError, setImageError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [scannerTarget, setScannerTarget] = useState<'form' | 'search' | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      const res = await apiFetch<{ categories: Category[] }>('/api/business/categories');
      setCategories(res.categories);
    } catch {
      // ignore
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        products: Product[];
        pagination: { total: number; totalPages: number };
      }>(
        `/api/business/products?search=${encodeURIComponent(search)}&categoryId=${encodeURIComponent(
          categoryFilter
        )}&page=${page}&limit=25`
      );
      setProducts(res.products);
      setTotalCount(res.pagination.total);
      setTotalPages(res.pagination.totalPages);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, page]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const stats = useMemo(() => {
    const stockValue = products.reduce((sum, p) => sum + p.stock_value, 0);
    const lowStock = products.filter((p) => p.quantity <= p.low_stock_threshold).length;
    return { stockValue, lowStock };
  }, [products]);

  function openAdd() {
    setEditing(null);
    setName('');
    setSku('');
    setCategoryId(categories[0]?.id ?? '');
    setPurchasePrice('');
    setSellingPrice('');
    setQuantity('0');
    setLowStockThreshold('5');
    setImageUrl('');
    setImageError('');
    setShowProductModal(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setName(p.name);
    setSku(p.sku);
    setCategoryId(p.category_id ?? '');
    setPurchasePrice(String(p.purchase_price));
    setSellingPrice(String(p.selling_price));
    setQuantity(String(p.quantity));
    setLowStockThreshold(String(p.low_stock_threshold));
    setImageUrl(p.image_url ?? '');
    setImageError('');
    setShowProductModal(true);
  }

  async function handleImageFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageProcessing(true);
    setImageError('');
    try {
      const compressed = await compressProductImage(file);
      setImageUrl(compressed);
    } catch (err: unknown) {
      setImageError(err instanceof Error ? err.message : 'Failed to process image');
    } finally {
      setImageProcessing(false);
    }
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name,
        sku,
        categoryId: categoryId || null,
        imageUrl,
        purchasePrice: Number(purchasePrice),
        sellingPrice: Number(sellingPrice),
        quantity: Number(quantity),
        lowStockThreshold: Number(lowStockThreshold),
      };
      if (editing) {
        await apiFetch(`/api/business/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/business/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowProductModal(false);
      await loadProducts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save product');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(p: Product) {
    setError('');
    try {
      await apiFetch(`/api/business/products/${p.id}`, { method: 'DELETE' });
      await loadProducts();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete product');
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await apiFetch('/api/business/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      setNewCatName('');
      await loadCategories();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add category');
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Modern App Products Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 shadow-sm border border-emerald-600/30">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-emerald-100/85">
              {t(lang, 'products')} · {totalCount} {lang === 'so' ? 'shay' : 'items'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
              <span className="font-display text-3xl font-bold tracking-tight font-mono-num">
                {loading ? '—' : formatUSD(stats.stockValue)}
              </span>
              {stats.lowStock > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {stats.lowStock} {t(lang, 'lowStock').toLowerCase()}
                  </span>
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-emerald-100/75">
              {lang === 'so'
                ? 'Maamul alaabta, qiimaha iibsiga iyo iibinta, iyo iskaanka SKU / barcode.'
                : 'Manage inventory catalog, weighted average costs, pricing, and camera SKU scans.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCatModal(true)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-colors whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>{t(lang, 'categories')}</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 text-sm font-bold shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'addProduct')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Search + Camera Scan + Scrollable Category Filter Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-stretch gap-2 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t(lang, 'searchProducts')}
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerTarget('search')}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold shrink-0"
            title={t(lang, 'scanBarcodeTitle')}
          >
            <ScanBarcode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">{t(lang, 'scanSku')}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setPage(1);
            }}
            className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === 'all'
                ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {t(lang, 'allStatuses')}
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCategoryFilter(c.id);
                setPage(1);
              }}
              className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === c.id
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-xs border border-slate-200/70 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Product Feed (Mobile) + Table (Desktop) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
          ) : products.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
          ) : (
            products.map((p) => {
              const isLow = p.quantity <= p.low_stock_threshold;
              return (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3 min-h-[72px]">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <ProductThumb imageUrl={p.image_url} name={p.name} isLow={isLow} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{p.category_name || 'General'}</span>
                        {p.sku && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{p.sku}</span>
                          </>
                        )}
                        <span>·</span>
                        <span className="font-mono-num text-emerald-600 dark:text-emerald-400 font-medium">
                          {formatUSD(p.purchase_price)} → {formatUSD(p.selling_price)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="text-right mr-1">
                      <div
                        className={`text-sm font-bold font-mono-num ${
                          isLow ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {p.quantity}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500">{formatUSD(p.stock_value)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      aria-label={t(lang, 'edit')}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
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
                <th className="py-3.5 px-5">{t(lang, 'productName')}</th>
                <th className="py-3.5 px-4">{t(lang, 'category')}</th>
                <th className="py-3.5 px-4 text-right">{t(lang, 'purchasePrice')}</th>
                <th className="py-3.5 px-4 text-right">{t(lang, 'sellingPrice')}</th>
                <th className="py-3.5 px-4 text-right">{t(lang, 'quantity')}</th>
                <th className="py-3.5 px-4 text-right">{t(lang, 'stockValue')}</th>
                <th className="py-3.5 px-5 text-right">{t(lang, 'actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    {t(lang, 'loading')}
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    {t(lang, 'noData')}
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isLow = p.quantity <= p.low_stock_threshold;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <ProductThumb imageUrl={p.image_url} name={p.name} isLow={isLow} size="sm" />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                            {p.sku && (
                              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{p.sku}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400">
                        {p.category_name || 'General'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-slate-700 dark:text-slate-300">
                        {formatUSD(p.purchase_price)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatUSD(p.selling_price)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono-num font-bold ${
                          isLow ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {p.quantity}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-medium text-slate-700 dark:text-slate-300">
                        {formatUSD(p.stock_value)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={t(lang, 'edit')}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                            title={t(lang, 'delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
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

      {/* Add / Edit Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {editing ? t(lang, 'editProduct') : t(lang, 'addProduct')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              {/* Product Image Picker */}
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
                <div className="flex items-start gap-3.5">
                  <ProductThumb
                    imageUrl={imageUrl}
                    name={name || t(lang, 'productImage')}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {t(lang, 'productImage')}
                    </div>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileChange}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={imageProcessing}
                        onClick={() => imageInputRef.current?.click()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>
                          {imageProcessing
                            ? t(lang, 'loading')
                            : imageUrl
                              ? t(lang, 'changeImage')
                              : t(lang, 'uploadImage')}
                        </span>
                      </button>
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setImageUrl('');
                            setImageError('');
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t(lang, 'removeImage')}</span>
                        </button>
                      )}
                    </div>
                    {imageUrl.startsWith('data:') ? (
                      <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        {t(lang, 'uploadedImageReady')}
                      </div>
                    ) : (
                      <input
                        type="url"
                        value={imageUrl}
                        onChange={(e) => {
                          setImageError('');
                          setImageUrl(e.target.value);
                        }}
                        placeholder={t(lang, 'imageUrlOptional')}
                        className="w-full min-h-[36px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    )}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t(lang, 'imageHint')}
                    </div>
                    {imageError && (
                      <div className="text-[11px] font-medium text-red-600 dark:text-red-400">
                        {imageError}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'productName')}
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'sku')}
                  </label>
                  <div className="flex items-stretch gap-2">
                    <input
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="EAN / UPC / SKU"
                      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerTarget('form')}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0 whitespace-nowrap"
                      title={t(lang, 'scanBarcodeTitle')}
                      aria-label={t(lang, 'scanBarcodeTitle')}
                    >
                      <ScanBarcode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>{t(lang, 'scanSku')}</span>
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'category')}
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">General</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'lowStockAlert')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'purchasePrice')}
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'sellingPrice')}
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t(lang, 'quantity')}
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || imageProcessing}
                  className="min-h-[44px] px-6 py-2 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60"
                >
                  {submitting ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Categories Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <FolderPlus className="w-5 h-5" />
                </div>
                <h3 className="font-display text-lg font-bold">{t(lang, 'categories')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={t(lang, 'newCategory')}
                className="flex-1 min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
              >
                {t(lang, 'addCategory')}
              </button>
            </form>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
              {categories.map((c) => (
                <div key={c.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{c.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/business/categories/${c.id}`, { method: 'DELETE' });
                      await loadCategories();
                    }}
                    className="text-xs font-semibold text-red-600 hover:underline min-h-[32px] px-2"
                  >
                    {t(lang, 'delete')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {scannerTarget && (
        <BarcodeScannerModal
          lang={lang}
          onDetected={(code) => {
            if (scannerTarget === 'form') {
              setSku(code);
            } else {
              setSearch(code);
              setPage(1);
            }
            setScannerTarget(null);
          }}
          onClose={() => setScannerTarget(null)}
        />
      )}
    </div>
  );
};
