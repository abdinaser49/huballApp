import 'dart:convert';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../../core/l10n/app_localizations.dart';
import '../../domain/entities/models.dart';
import '../providers/app_providers.dart';
import '../widgets/product_thumb.dart';

class ProductsScreen extends ConsumerStatefulWidget {
  const ProductsScreen({super.key});

  @override
  ConsumerState<ProductsScreen> createState() => _ProductsScreenState();
}

class _ProductsScreenState extends ConsumerState<ProductsScreen> {
  final _searchCtrl = TextEditingController();
  Timer? _searchDebounce;
  List<Product> _products = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onSearchChanged(String _) {
    _searchDebounce?.cancel();
    _searchDebounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    setState(() => _loading = true);
    try {
      final rows = await ref.read(repositoryProvider).getProducts(
            businessId: businessId,
            search: _searchCtrl.text,
          );
      if (mounted) setState(() => _products = rows);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _deleteProduct(Product product) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('delete_product')),
        content: Text(s.tr('delete_product_confirmation')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(s.tr('cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(s.tr('delete')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ref.read(repositoryProvider).deleteProduct(
            id: product.id,
            businessId: businessId,
          );
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  Future<void> _showProductForm([Product? existing]) async {
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final businessId = ref.read(currentProfileProvider)!.businessId!;
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    final skuCtrl = TextEditingController(text: existing?.sku ?? '');
    final costCtrl =
        TextEditingController(text: existing?.purchasePrice.toString() ?? '');
    final sellCtrl =
        TextEditingController(text: existing?.sellingPrice.toString() ?? '');
    final qtyCtrl =
        TextEditingController(text: existing?.quantity.toString() ?? '0');
    var imageUrl = existing?.imageUrl ?? '';
    final imageUrlCtrl = TextEditingController(
      text: imageUrl.startsWith('data:') ? '' : imageUrl,
    );
    final picker = ImagePicker();

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(
              20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                existing == null ? s.tr('add_product') : s.tr('edit_product'),
                style: Theme.of(ctx)
                    .textTheme
                    .titleMedium
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                      color:
                          Theme.of(ctx).dividerColor.withValues(alpha: 0.45)),
                ),
                child: Row(
                  children: [
                    ProductThumb(
                        imageUrl: imageUrl, size: 68, borderRadius: 14),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            s.tr('product_image'),
                            style: const TextStyle(
                                fontWeight: FontWeight.w600, fontSize: 13),
                          ),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              FilledButton.tonalIcon(
                                onPressed: () async {
                                  final picked = await picker.pickImage(
                                    source: ImageSource.gallery,
                                    maxWidth: 480,
                                    maxHeight: 480,
                                    imageQuality: 78,
                                  );
                                  if (picked == null) return;
                                  final bytes = await picked.readAsBytes();
                                  final b64 = base64Encode(bytes);
                                  setModalState(() {
                                    imageUrl = 'data:image/jpeg;base64,$b64';
                                    imageUrlCtrl.clear();
                                  });
                                },
                                icon: const Icon(Icons.photo_library_outlined,
                                    size: 16),
                                label: Text(s.tr('gallery')),
                              ),
                              OutlinedButton.icon(
                                onPressed: () async {
                                  final picked = await picker.pickImage(
                                    source: ImageSource.camera,
                                    maxWidth: 480,
                                    maxHeight: 480,
                                    imageQuality: 78,
                                  );
                                  if (picked == null) return;
                                  final bytes = await picked.readAsBytes();
                                  final b64 = base64Encode(bytes);
                                  setModalState(() {
                                    imageUrl = 'data:image/jpeg;base64,$b64';
                                    imageUrlCtrl.clear();
                                  });
                                },
                                icon: const Icon(Icons.camera_alt_outlined,
                                    size: 16),
                                label: Text(s.tr('camera')),
                              ),
                              if (imageUrl.isNotEmpty)
                                TextButton.icon(
                                  onPressed: () {
                                    setModalState(() {
                                      imageUrl = '';
                                      imageUrlCtrl.clear();
                                    });
                                  },
                                  icon: const Icon(Icons.delete_outline,
                                      size: 16, color: Colors.red),
                                  label: Text(
                                    s.tr('remove_image'),
                                    style: const TextStyle(color: Colors.red),
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          if (imageUrl.startsWith('data:'))
                            Text(
                              s.tr('photo_selected'),
                              style: const TextStyle(
                                fontSize: 11,
                                color: Color(0xFF059669),
                                fontWeight: FontWeight.w600,
                              ),
                            )
                          else
                            TextField(
                              controller: imageUrlCtrl,
                              onChanged: (val) => imageUrl = val.trim(),
                              decoration: InputDecoration(
                                isDense: true,
                                hintText: s.tr('image_url_optional'),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Product Name')),
              const SizedBox(height: 10),
              TextField(
                controller: skuCtrl,
                decoration: InputDecoration(
                  labelText: 'SKU / Code',
                  suffixIcon: IconButton(
                    tooltip: s.tr('scan_barcode_title'),
                    icon: const Icon(Icons.qr_code_scanner,
                        color: Color(0xFF059669)),
                    onPressed: () async {
                      final code = await Navigator.of(ctx).push<String>(
                        MaterialPageRoute(
                          builder: (_) => _SkuScannerScreen(
                              title: s.tr('scan_barcode_title')),
                        ),
                      );
                      if (code != null && code.isNotEmpty) {
                        skuCtrl.text = code;
                      }
                    },
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: costCtrl,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                          labelText: 'Purchase Price (\$)'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: sellCtrl,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                          labelText: 'Selling Price (\$)'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: qtyCtrl,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: const InputDecoration(labelText: 'Quantity'),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () async {
                  await ref.read(repositoryProvider).saveProduct(
                        id: existing?.id,
                        businessId: businessId,
                        name: nameCtrl.text.trim(),
                        sku: skuCtrl.text.trim(),
                        imageUrl: imageUrl,
                        purchasePrice: double.tryParse(costCtrl.text) ?? 0,
                        sellingPrice: double.tryParse(sellCtrl.text) ?? 0,
                        quantity: double.tryParse(qtyCtrl.text) ?? 0,
                      );
                  if (ctx.mounted) Navigator.pop(ctx, true);
                },
                style: FilledButton.styleFrom(
                    backgroundColor: const Color(0xFF059669)),
                child: Text(s.tr('save')),
              ),
            ],
          ),
        ),
      ),
    );
    if (saved == true) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(settingsProvider).languageCode);
    final usd = NumberFormat.currency(symbol: '\$');

    return Scaffold(
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _searchCtrl,
              onChanged: _onSearchChanged,
              decoration: InputDecoration(
                hintText: s.tr('search_products'),
                prefixIcon: const Icon(Icons.search),
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView.separated(
                      padding: const EdgeInsets.all(16),
                      itemCount: _products.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final p = _products[index];
                        return Card(
                          child: ListTile(
                            onTap: () => _showProductForm(p),
                            leading: ProductThumb(
                                imageUrl: p.imageUrl,
                                size: 44,
                                borderRadius: 10),
                            title: Text(p.name,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w600)),
                            subtitle: Text(
                              '${usd.format(p.purchasePrice)} → ${usd.format(p.sellingPrice)} · Qty: ${p.quantity}',
                            ),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  usd.format(p.stockValue),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.bold),
                                ),
                                PopupMenuButton<String>(
                                  onSelected: (action) {
                                    if (action == 'edit') _showProductForm(p);
                                    if (action == 'delete') _deleteProduct(p);
                                  },
                                  itemBuilder: (ctx) => [
                                    PopupMenuItem(
                                      value: 'edit',
                                      child: Text(s.tr('edit_product')),
                                    ),
                                    PopupMenuItem(
                                      value: 'delete',
                                      child: Text(s.tr('delete_product')),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showProductForm(),
        backgroundColor: const Color(0xFF059669),
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add),
        label: Text(s.tr('add_product')),
      ),
    );
  }
}

class _SkuScannerScreen extends StatefulWidget {
  final String title;
  const _SkuScannerScreen({required this.title});

  @override
  State<_SkuScannerScreen> createState() => _SkuScannerScreenState();
}

class _SkuScannerScreenState extends State<_SkuScannerScreen> {
  final MobileScannerController _controller = MobileScannerController();
  bool _handled = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title),
        actions: [
          IconButton(
            icon: const Icon(Icons.flash_on),
            onPressed: () => _controller.toggleTorch(),
          ),
          IconButton(
            icon: const Icon(Icons.cameraswitch),
            onPressed: () => _controller.switchCamera(),
          ),
        ],
      ),
      body: MobileScanner(
        controller: _controller,
        onDetect: (capture) {
          if (_handled) return;
          for (final barcode in capture.barcodes) {
            final value = barcode.rawValue?.trim();
            if (value != null && value.isNotEmpty) {
              _handled = true;
              Navigator.of(context).pop(value);
              break;
            }
          }
        },
      ),
    );
  }
}
