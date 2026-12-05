import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/app_localizations.dart';
import '../../domain/entities/models.dart';
import '../providers/app_providers.dart';
import '../widgets/product_thumb.dart';

class SalesScreen extends ConsumerStatefulWidget {
  const SalesScreen({super.key, required this.isActive});

  final bool isActive;

  @override
  ConsumerState<SalesScreen> createState() => _SalesScreenState();
}

class _SalesScreenState extends ConsumerState<SalesScreen> {
  int _tabIndex = 0; // 0 = Sales (POS), 1 = Sales History
  List<Product> _products = [];
  List<PaymentMethodOption> _paymentMethods = [];
  List<Map<String, dynamic>> _salesHistory = [];
  final List<_CartLine> _cart = [];
  final _searchCtrl = TextEditingController();
  final _historySearchCtrl = TextEditingController();
  final _customerCtrl = TextEditingController();
  final _customerPhoneCtrl = TextEditingController();
  final _customerNameFocus = FocusNode();
  String _paymentMethod = 'EVC Plus (Hormuud)';
  bool _splitMode = false;
  bool _customerExpanded = false;
  final List<_PaymentSplitLine> _splitLines = [];
  String _search = '';
  String _historySearch = '';
  bool _submitting = false;
  bool _loading = false;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    if (widget.isActive) _loadData();
  }

  @override
  void didUpdateWidget(covariant SalesScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!oldWidget.isActive && widget.isActive) {
      _loadData();
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _historySearchCtrl.dispose();
    _customerCtrl.dispose();
    _customerPhoneCtrl.dispose();
    _customerNameFocus.dispose();
    for (final s in _splitLines) {
      s.amountCtrl.dispose();
    }
    super.dispose();
  }

  Future<void> _loadData() async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) {
      setState(() {
        _loadError = 'Business profile is not available.';
        _loading = false;
      });
      return;
    }

    setState(() {
      _loading = true;
      _loadError = null;
    });

    try {
      final repo = ref.read(repositoryProvider);
      final productsFuture = repo.getProducts(
        businessId: businessId,
        pageSize: 200,
        includeImages: false,
      );
      final paymentMethodsFuture =
          repo.getPaymentMethods(businessId: businessId);
      final historyFuture = repo.getSales(businessId: businessId);
      final rows = await productsFuture;
      final pms = await paymentMethodsFuture;
      final history = await historyFuture;
      if (mounted) {
        setState(() {
          _products = rows.where((p) => p.quantity > 0).toList();
          _paymentMethods = pms;
          _salesHistory = history;
          if (pms.isNotEmpty && !pms.any((m) => m.name == _paymentMethod)) {
            _paymentMethod = pms.first.name;
          }
        });
      }
    } catch (e) {
      if (mounted) setState(() => _loadError = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _addToCart(Product p) {
    final idx = _cart.indexWhere((c) => c.product.id == p.id);
    if (idx >= 0) {
      if (_cart[idx].quantity + 1 > p.quantity) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
              content: Text('Only ${p.quantity} left in stock for ${p.name}')),
        );
        return;
      }
      setState(() => _cart[idx].quantity += 1);
    } else {
      setState(() => _cart.add(_CartLine(product: p, quantity: 1)));
    }
  }

  void _changeQty(_CartLine line, double delta) {
    final next = line.quantity + delta;
    if (next <= 0) {
      setState(() => _cart.remove(line));
      return;
    }
    if (next > line.product.quantity) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(
                'Only ${line.product.quantity} left in stock for ${line.product.name}')),
      );
      return;
    }
    setState(() => line.quantity = next);
  }

  Future<void> _scanProduct(AppStrings s) async {
    final code = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => _SalesBarcodeScanner(title: s.tr('scan_barcode_title')),
      ),
    );
    if (code == null || !mounted) return;
    final normalizedCode = code.trim().toLowerCase();
    final matches = _products
        .where((product) => product.sku.trim().toLowerCase() == normalizedCode)
        .toList();
    _searchCtrl.text = code;
    setState(() => _search = code);
    if (matches.isNotEmpty) {
      _addToCart(matches.first);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(s.tr('no_matching_products'))),
      );
    }
  }

  void _toggleSplitMode(double total) {
    setState(() {
      if (!_splitMode) {
        for (final s in _splitLines) {
          s.amountCtrl.dispose();
        }
        _splitLines.clear();
        final first = _paymentMethod;
        final second = _paymentMethods
            .firstWhere(
              (m) => m.name != first,
              orElse: () => PaymentMethodOption(
                  id: '1', name: first, providerType: 'cash', isDefault: true),
            )
            .name;
        final half = total > 0 ? (total / 2) : 0.0;
        final rest = total > 0 ? (total - half) : 0.0;
        _splitLines
            .add(_PaymentSplitLine(paymentMethod: first, initialAmount: half));
        _splitLines
            .add(_PaymentSplitLine(paymentMethod: second, initialAmount: rest));
        _splitMode = true;
      } else {
        _splitMode = false;
      }
    });
  }

  void _addSplitLine(double remaining) {
    setState(() {
      final used = _splitLines.map((e) => e.paymentMethod).toSet();
      final nextPm = _paymentMethods
          .firstWhere(
            (m) => !used.contains(m.name),
            orElse: () => PaymentMethodOption(
                id: '1',
                name: _paymentMethod,
                providerType: 'cash',
                isDefault: true),
          )
          .name;
      _splitLines.add(_PaymentSplitLine(
          paymentMethod: nextPm, initialAmount: remaining > 0 ? remaining : 0));
    });
  }

  Future<void> _completeSale() async {
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    if (_cart.isEmpty) return;
    final total = _cart.fold<double>(
        0, (sum, c) => sum + c.quantity * c.product.sellingPrice);

    String finalPaymentLabel = _paymentMethod;
    if (_splitMode) {
      final parts = <Map<String, dynamic>>[];
      double paidSum = 0;
      for (final s in _splitLines) {
        final amt = double.tryParse(s.amountCtrl.text.trim()) ?? 0;
        if (amt > 0) {
          parts.add({'payment_method': s.paymentMethod, 'amount': amt});
          paidSum += amt;
        }
      }
      if (parts.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Enter payment amounts')));
        return;
      }
      if (paidSum > total + 0.01) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Paid amount exceeds total')));
        return;
      }
      final remaining = total - paidSum;
      if (remaining > 0.01) {
        parts.add({'payment_method': 'Dayn (Credit)', 'amount': remaining});
      }
      finalPaymentLabel = parts.length == 1
          ? parts.first['payment_method'] as String
          : parts
              .map((p) =>
                  '${p['payment_method']}: \$${(p['amount'] as double).toStringAsFixed(2)}')
              .join(' + ');
    }

    final hasCustomerPhone = _customerPhoneCtrl.text.trim().isNotEmpty;
    setState(() => _submitting = true);
    try {
      final customerPhoneSaved = await ref.read(repositoryProvider).recordSale(
            saleDate: DateFormat('yyyy-MM-dd').format(DateTime.now()),
            customerName: _customerCtrl.text.trim(),
            customerPhone: _customerPhoneCtrl.text.trim(),
            paymentMethod: finalPaymentLabel,
            items: _cart
                .map((c) => {
                      'product_id': c.product.id,
                      'quantity': c.quantity,
                      'unit_selling_price': c.product.sellingPrice,
                    })
                .toList(),
          );
      setState(() {
        _cart.clear();
        _customerCtrl.clear();
        _customerPhoneCtrl.clear();
        _customerExpanded = false;
        _splitMode = false;
        for (final s in _splitLines) {
          s.amountCtrl.dispose();
        }
        _splitLines.clear();
      });
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(customerPhoneSaved || !hasCustomerPhone
                ? s.tr('sale_recorded_successfully')
                : s.tr('sale_phone_migration_required')),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _voidSale(Map<String, dynamic> sale) async {
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(s.tr('void_sale')),
        content: Text(
            '${s.tr('void_sale_confirmation')} ${sale['invoice_number'] ?? ''}?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(s.tr('cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(s.tr('void_sale')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _submitting = true);
    try {
      await ref
          .read(repositoryProvider)
          .voidSale(saleId: sale['id'].toString());
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(s.tr('sale_voided'))),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _editSale(Map<String, dynamic> sale) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;

    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final saleId = sale['id'].toString();
    final customerController =
        TextEditingController(text: sale['customer_name']?.toString() ?? '');
    final phoneController =
        TextEditingController(text: sale['customer_phone']?.toString() ?? '');
    final notesController =
        TextEditingController(text: sale['notes']?.toString() ?? '');
    final lines = <_EditableSaleLine>[];
    DateTime saleDate =
        DateTime.tryParse(sale['sale_date']?.toString() ?? '') ??
            DateTime.now();
    var paymentMethod = sale['payment_method']?.toString() ?? '';

    setState(() => _submitting = true);
    try {
      final repo = ref.read(repositoryProvider);
      final itemRowsFuture =
          repo.getSaleItems(saleId: saleId, businessId: businessId);
      final productsFuture = repo.getProducts(
        businessId: businessId,
        pageSize: 500,
        includeImages: false,
      );
      final itemRows = await itemRowsFuture;
      final products = await productsFuture;
      lines.addAll(itemRows.map(_EditableSaleLine.fromMap));
      if (!mounted) return;

      final paymentMethods = <String>{
        paymentMethod,
        ..._paymentMethods.map((method) => method.name),
      }.where((method) => method.isNotEmpty).toList();
      String? formError;

      final shouldSave = await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        builder: (sheetContext) => StatefulBuilder(
          builder: (sheetContext, setSheetState) => SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                16,
                20,
                16,
                MediaQuery.of(sheetContext).viewInsets.bottom + 16,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${s.tr('edit_sale')} · ${sale['invoice_number'] ?? ''}',
                      style: Theme.of(sheetContext).textTheme.titleLarge,
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: customerController,
                      decoration: InputDecoration(labelText: s.tr('customer')),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: phoneController,
                      keyboardType: TextInputType.phone,
                      decoration:
                          InputDecoration(labelText: s.tr('phone_number')),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: notesController,
                      decoration: InputDecoration(labelText: s.tr('notes')),
                    ),
                    const SizedBox(height: 8),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(s.tr('date')),
                      subtitle: Text(DateFormat('yyyy-MM-dd').format(saleDate)),
                      trailing: const Icon(Icons.calendar_month),
                      onTap: () async {
                        final picked = await showDatePicker(
                          context: sheetContext,
                          initialDate: saleDate,
                          firstDate: DateTime(2000),
                          lastDate:
                              DateTime.now().add(const Duration(days: 365)),
                        );
                        if (picked != null) {
                          setSheetState(() => saleDate = picked);
                        }
                      },
                    ),
                    DropdownButtonFormField<String>(
                      initialValue: paymentMethods.contains(paymentMethod)
                          ? paymentMethod
                          : null,
                      items: paymentMethods
                          .map((method) => DropdownMenuItem(
                              value: method, child: Text(method)))
                          .toList(),
                      onChanged: (value) {
                        if (value != null) {
                          setSheetState(() => paymentMethod = value);
                        }
                      },
                      decoration:
                          InputDecoration(labelText: s.tr('payment_method')),
                    ),
                    const SizedBox(height: 12),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Text(s.tr('sold_items'),
                          style: Theme.of(sheetContext).textTheme.titleMedium),
                    ),
                    const SizedBox(height: 6),
                    ...lines.asMap().entries.map((entry) {
                      final index = entry.key;
                      final line = entry.value;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            Expanded(
                              flex: 3,
                              child: Text(line.productName,
                                  maxLines: 2, overflow: TextOverflow.ellipsis),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: line.quantityController,
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                        decimal: true),
                                decoration: InputDecoration(
                                  labelText: s.tr('quantity'),
                                  isDense: true,
                                  border: const OutlineInputBorder(),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              flex: 2,
                              child: TextField(
                                controller: line.priceController,
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                        decimal: true),
                                decoration: InputDecoration(
                                  labelText: s.tr('unit_selling_price'),
                                  prefixText: '\$',
                                  isDense: true,
                                  border: const OutlineInputBorder(),
                                ),
                              ),
                            ),
                            IconButton(
                              tooltip: s.tr('remove_item'),
                              onPressed: () =>
                                  setSheetState(() => lines.removeAt(index)),
                              icon: const Icon(Icons.delete_outline,
                                  color: Colors.red),
                            ),
                          ],
                        ),
                      );
                    }),
                    TextButton.icon(
                      onPressed: () async {
                        final alreadyAdded =
                            lines.map((line) => line.productId).toSet();
                        final available = products
                            .where((product) =>
                                product.quantity > 0 &&
                                !alreadyAdded.contains(product.id))
                            .toList();
                        if (available.isEmpty) {
                          setSheetState(
                              () => formError = s.tr('no_stock_products'));
                          return;
                        }
                        final chosen = await showDialog<Product>(
                          context: sheetContext,
                          builder: (dialogContext) => SimpleDialog(
                            title: Text(s.tr('add_product')),
                            children: available
                                .map(
                                  (product) => SimpleDialogOption(
                                    onPressed: () =>
                                        Navigator.pop(dialogContext, product),
                                    child: Text(
                                      '${product.name} · ${product.quantity} · \$${product.sellingPrice.toStringAsFixed(2)}',
                                    ),
                                  ),
                                )
                                .toList(),
                          ),
                        );
                        if (chosen != null) {
                          setSheetState(() {
                            formError = null;
                            lines.add(_EditableSaleLine.fromProduct(chosen));
                          });
                        }
                      },
                      icon: const Icon(Icons.add),
                      label: Text(s.tr('add_product')),
                    ),
                    if (formError != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Text(formError!,
                            style: const TextStyle(color: Colors.red)),
                      ),
                    const SizedBox(height: 8),
                    FilledButton(
                      onPressed: () {
                        if (lines.isEmpty) {
                          setSheetState(
                              () => formError = s.tr('sale_needs_item'));
                          return;
                        }
                        for (final line in lines) {
                          final quantity = double.tryParse(
                              line.quantityController.text.trim());
                          final price =
                              double.tryParse(line.priceController.text.trim());
                          if (quantity == null ||
                              quantity <= 0 ||
                              price == null ||
                              price < 0) {
                            setSheetState(
                                () => formError = s.tr('invalid_sale_item'));
                            return;
                          }
                        }
                        Navigator.pop(sheetContext, true);
                      },
                      child: Text(s.tr('save')),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );

      if (shouldSave != true) return;
      final payload = lines
          .map(
            (line) => {
              'product_id': line.productId,
              'quantity': double.parse(line.quantityController.text.trim()),
              'unit_selling_price':
                  double.parse(line.priceController.text.trim()),
            },
          )
          .toList();
      final customerPhoneSaved = await repo.editSale(
        saleId: saleId,
        saleDate: DateFormat('yyyy-MM-dd').format(saleDate),
        customerName: customerController.text.trim(),
        customerPhone: phoneController.text.trim(),
        paymentMethod: paymentMethod,
        notes: notesController.text.trim(),
        items: payload,
      );
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
                customerPhoneSaved || phoneController.text.trim().isEmpty
                    ? s.tr('sale_updated')
                    : s.tr('sale_phone_migration_required')),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      customerController.dispose();
      phoneController.dispose();
      notesController.dispose();
      for (final line in lines) {
        line.dispose();
      }
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(settingsProvider).languageCode);
    final usd = NumberFormat.currency(symbol: '\$');
    final total = _cart.fold<double>(
        0, (sum, c) => sum + c.quantity * c.product.sellingPrice);
    final cogs = _cart.fold<double>(
        0, (sum, c) => sum + c.quantity * c.product.purchasePrice);
    final splitPaidSum = _splitLines.fold<double>(
        0, (sum, l) => sum + (double.tryParse(l.amountCtrl.text.trim()) ?? 0));
    final splitRemaining = total - splitPaidSum;

    final filteredProducts = _products.where((p) {
      if (_search.trim().isEmpty) return true;
      final q = _search.trim().toLowerCase();
      return p.name.toLowerCase().contains(q) ||
          p.sku.toLowerCase().contains(q);
    }).toList();

    final filteredHistory = _salesHistory.where((row) {
      if (_historySearch.trim().isEmpty) return true;
      final q = _historySearch.trim().toLowerCase();
      final inv = (row['invoice_number'] ?? '').toString().toLowerCase();
      final cust = (row['customer_name'] ?? '').toString().toLowerCase();
      final pm = (row['payment_method'] ?? '').toString().toLowerCase();
      return inv.contains(q) || cust.contains(q) || pm.contains(q);
    }).toList();

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: SegmentedButton<int>(
            segments: [
              ButtonSegment<int>(
                  value: 0,
                  icon: const Icon(Icons.shopping_bag_outlined),
                  label: Text(s.tr('new_sale'))),
              ButtonSegment<int>(
                  value: 1,
                  icon: const Icon(Icons.history),
                  label: Text(s.tr('sales_history'))),
            ],
            selected: {_tabIndex},
            onSelectionChanged: (sel) => setState(() => _tabIndex = sel.first),
          ),
        ),
        if (_tabIndex == 0)
          Expanded(
            child: Column(
              children: [
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 18, vertical: 16),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [
                              Color(0xFF047857),
                              Color(0xFF065F46),
                              Color(0xFF0F172A),
                            ],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                          borderRadius: BorderRadius.circular(24),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 52,
                              height: 52,
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.16),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(
                                Icons.shopping_cart_outlined,
                                color: Colors.white,
                                size: 28,
                              ),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    s.tr('new_sale_title'),
                                    style: Theme.of(context)
                                        .textTheme
                                        .headlineSmall
                                        ?.copyWith(
                                          fontWeight: FontWeight.w800,
                                          color: Colors.white,
                                        ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    s.tr('new_sale_subtitle'),
                                    style: const TextStyle(
                                      color: Color(0xFFD1FAE5),
                                      fontSize: 13,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                      Card(
                        elevation: 0,
                        color: Theme.of(context).cardColor,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(24),
                          side: BorderSide(
                            color:
                                const Color(0xFF059669).withValues(alpha: 0.14),
                          ),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            children: [
                              Container(
                                width: 52,
                                height: 52,
                                decoration: BoxDecoration(
                                  color: const Color(0xFF059669)
                                      .withValues(alpha: 0.12),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.person_rounded,
                                  color: Color(0xFF047857),
                                  size: 30,
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      s.tr('customer_details'),
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                        color: Color(0xFF0F172A),
                                      ),
                                    ),
                                    const SizedBox(height: 3),
                                    Text(
                                      s.tr('optional_add_customer'),
                                      style: const TextStyle(
                                        color: Color(0xFF64748B),
                                        fontSize: 12,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              FilledButton.icon(
                                onPressed: () {
                                  setState(() {
                                    _customerExpanded = !_customerExpanded;
                                  });
                                  if (_customerExpanded) {
                                    FocusScope.of(context)
                                        .requestFocus(_customerNameFocus);
                                  }
                                },
                                icon: const Icon(
                                  Icons.person_add_alt_1,
                                  size: 18,
                                ),
                                label: Text(
                                  s.tr(_customerExpanded ? 'hide' : 'add'),
                                ),
                                style: FilledButton.styleFrom(
                                  backgroundColor: const Color(0xFF059669),
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 16, vertical: 14),
                                  shape: const StadiumBorder(),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (_customerExpanded) ...[
                        const SizedBox(height: 10),
                        TextField(
                          controller: _customerCtrl,
                          focusNode: _customerNameFocus,
                          textCapitalization: TextCapitalization.words,
                          decoration: InputDecoration(
                            labelText: s.tr('full_name'),
                            prefixIcon: const Icon(Icons.person_outline),
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _customerPhoneCtrl,
                          keyboardType: TextInputType.phone,
                          decoration: InputDecoration(
                            labelText: s.tr('phone_number'),
                            prefixIcon: const Icon(Icons.phone_outlined),
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14),
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      TextField(
                        controller: _searchCtrl,
                        onChanged: (v) => setState(() => _search = v),
                        decoration: InputDecoration(
                          hintText: s.tr('search_product_scan'),
                          prefixIcon: const Icon(Icons.search),
                          suffixIcon: Padding(
                            padding: const EdgeInsets.all(5),
                            child: IconButton.filledTonal(
                              tooltip: s.tr('scan_barcode_title'),
                              onPressed: () => _scanProduct(s),
                              icon: const Icon(
                                Icons.document_scanner_outlined,
                                color: Color(0xFF047857),
                              ),
                              style: IconButton.styleFrom(
                                backgroundColor: const Color(0xFFD1FAE5),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(18),
                                ),
                              ),
                            ),
                          ),
                          filled: true,
                          fillColor: Theme.of(context).cardColor,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(24),
                            borderSide: BorderSide(
                                color: const Color(0xFF059669)
                                    .withValues(alpha: 0.10)),
                          ),
                          enabledBorder: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(24),
                            borderSide: BorderSide(
                                color: const Color(0xFF059669)
                                    .withValues(alpha: 0.10)),
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (_loading)
                        const Padding(
                          padding: EdgeInsets.all(28),
                          child: Center(child: CircularProgressIndicator()),
                        )
                      else if (_loadError != null)
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              children: [
                                Text(_loadError!, textAlign: TextAlign.center),
                                const SizedBox(height: 8),
                                TextButton.icon(
                                  onPressed: _loadData,
                                  icon: const Icon(Icons.refresh),
                                  label: Text(s.tr('retry')),
                                ),
                              ],
                            ),
                          ),
                        )
                      else if (_products.isEmpty)
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(18),
                            child: Column(
                              children: [
                                const Icon(Icons.inventory_2_outlined,
                                    size: 36),
                                const SizedBox(height: 8),
                                Text(
                                  s.tr('no_stock_products'),
                                  textAlign: TextAlign.center,
                                ),
                                const SizedBox(height: 8),
                                TextButton.icon(
                                  onPressed: _loadData,
                                  icon: const Icon(Icons.refresh),
                                  label: Text(s.tr('retry')),
                                ),
                              ],
                            ),
                          ),
                        )
                      else if (filteredProducts.isEmpty)
                        Padding(
                          padding: const EdgeInsets.all(24),
                          child:
                              Center(child: Text(s.tr('no_matching_products'))),
                        )
                      else
                        ...filteredProducts.map(
                          (product) => Card(
                            elevation: 0,
                            margin: const EdgeInsets.only(bottom: 8),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                              side: BorderSide(
                                color: Theme.of(context)
                                    .dividerColor
                                    .withValues(alpha: 0.45),
                              ),
                            ),
                            child: ListTile(
                              onTap: () => _addToCart(product),
                              leading: ProductThumb(
                                imageUrl: product.imageUrl,
                                size: 44,
                                borderRadius: 12,
                              ),
                              title: Text(
                                product.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w600),
                              ),
                              subtitle: Text(
                                '${product.sku.isEmpty ? '' : '${product.sku} · '}${s.tr('stock')}: ${product.quantity}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              trailing: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    usd.format(product.sellingPrice),
                                    style: const TextStyle(
                                      color: Color(0xFF047857),
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  const SizedBox(width: 4),
                                  IconButton.filledTonal(
                                    tooltip: s.tr('add_to_cart'),
                                    onPressed: () => _addToCart(product),
                                    icon: const Icon(Icons.add),
                                    style: IconButton.styleFrom(
                                      foregroundColor: const Color(0xFF047857),
                                      backgroundColor: const Color(0xFFD1FAE5),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      if (_cart.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              s.tr('payment_method'),
                              style: Theme.of(context)
                                  .textTheme
                                  .labelLarge
                                  ?.copyWith(fontWeight: FontWeight.w600),
                            ),
                            TextButton.icon(
                              onPressed: () => _toggleSplitMode(total),
                              icon: const Icon(Icons.call_split, size: 16),
                              label:
                                  Text(_splitMode ? 'Single' : 'Split Payment'),
                            ),
                          ],
                        ),
                        if (!_splitMode)
                          DropdownButtonFormField<String>(
                            initialValue: _paymentMethods
                                    .any((m) => m.name == _paymentMethod)
                                ? _paymentMethod
                                : null,
                            items: _paymentMethods
                                .map((pm) => DropdownMenuItem(
                                    value: pm.name, child: Text(pm.name)))
                                .toList(),
                            onChanged: (v) {
                              if (v != null) setState(() => _paymentMethod = v);
                            },
                            decoration: InputDecoration(
                              border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(14)),
                            ),
                          )
                        else ...[
                          ..._splitLines.asMap().entries.map((entry) {
                            final idx = entry.key;
                            final sl = entry.value;
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Row(
                                children: [
                                  Expanded(
                                    flex: 3,
                                    child: DropdownButtonFormField<String>(
                                      initialValue: _paymentMethods.any(
                                              (m) => m.name == sl.paymentMethod)
                                          ? sl.paymentMethod
                                          : null,
                                      items: _paymentMethods
                                          .map((pm) => DropdownMenuItem(
                                              value: pm.name,
                                              child: Text(pm.name,
                                                  overflow:
                                                      TextOverflow.ellipsis)))
                                          .toList(),
                                      onChanged: (v) {
                                        if (v != null) {
                                          setState(() => sl.paymentMethod = v);
                                        }
                                      },
                                      decoration: InputDecoration(
                                        isDense: true,
                                        border: OutlineInputBorder(
                                            borderRadius:
                                                BorderRadius.circular(12)),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    flex: 2,
                                    child: TextField(
                                      controller: sl.amountCtrl,
                                      keyboardType:
                                          const TextInputType.numberWithOptions(
                                              decimal: true),
                                      onChanged: (_) => setState(() {}),
                                      decoration: InputDecoration(
                                        prefixText: '\$',
                                        isDense: true,
                                        border: OutlineInputBorder(
                                            borderRadius:
                                                BorderRadius.circular(12)),
                                      ),
                                    ),
                                  ),
                                  if (_splitLines.length > 1)
                                    IconButton(
                                      icon: const Icon(Icons.close, size: 18),
                                      onPressed: () => setState(() {
                                        sl.amountCtrl.dispose();
                                        _splitLines.removeAt(idx);
                                      }),
                                    ),
                                ],
                              ),
                            );
                          }),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              TextButton.icon(
                                onPressed: () => _addSplitLine(splitRemaining),
                                icon: const Icon(Icons.add, size: 16),
                                label: const Text('Add Company'),
                              ),
                              Text(
                                'Paid: ${usd.format(splitPaidSum)} · Rem: ${usd.format(splitRemaining > 0 ? splitRemaining : 0)}',
                                style: const TextStyle(
                                    fontSize: 12,
                                    fontFeatures: [
                                      FontFeature.tabularFigures()
                                    ]),
                              ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 14),
                        ..._cart.map(
                          (c) => Card(
                            elevation: 0,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                              side: BorderSide(
                                  color: Theme.of(context)
                                      .dividerColor
                                      .withValues(alpha: 0.4)),
                            ),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 14, vertical: 10),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(c.product.name,
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w600)),
                                        Text(
                                          '${usd.format(c.product.sellingPrice)} × ${c.quantity} = ${usd.format(c.quantity * c.product.sellingPrice)}',
                                          style: Theme.of(context)
                                              .textTheme
                                              .bodySmall,
                                        ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    icon:
                                        const Icon(Icons.remove_circle_outline),
                                    onPressed: () => _changeQty(c, -1),
                                  ),
                                  Text('${c.quantity.toInt()}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.bold)),
                                  IconButton(
                                    icon: const Icon(Icons.add_circle_outline,
                                        color: Color(0xFF4F22DF)),
                                    onPressed: () => _changeQty(c, 1),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                if (_cart.isNotEmpty)
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Theme.of(context).cardColor,
                      border: Border(
                          top: BorderSide(
                              color: Theme.of(context).dividerColor)),
                    ),
                    child: Column(
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('Profit: ${usd.format(total - cogs)}',
                                style: const TextStyle(
                                    color: Color(0xFF4F22DF),
                                    fontWeight: FontWeight.bold)),
                            Text(usd.format(total),
                                style: const TextStyle(
                                    fontSize: 18, fontWeight: FontWeight.bold)),
                          ],
                        ),
                        const SizedBox(height: 12),
                        FilledButton(
                          onPressed: _submitting ? null : _completeSale,
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(48),
                            backgroundColor: const Color(0xFF4F22DF),
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14)),
                          ),
                          child: Text(s.tr('record_sale')),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          )
        else
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                TextField(
                  controller: _historySearchCtrl,
                  onChanged: (v) => setState(() => _historySearch = v),
                  decoration: InputDecoration(
                    hintText: s.tr('sales_history'),
                    prefixIcon: const Icon(Icons.search),
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 12),
                if (filteredHistory.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 40),
                    child: Center(child: Text(s.tr('no_sales_yet'))),
                  )
                else
                  ...filteredHistory.map((row) {
                    final amount =
                        (row['total_amount'] as num?)?.toDouble() ?? 0;
                    final profit =
                        (row['gross_profit'] as num?)?.toDouble() ?? 0;
                    final isConfirmed =
                        (row['status'] ?? 'confirmed') == 'confirmed';
                    return Card(
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(
                            color: Theme.of(context)
                                .dividerColor
                                .withValues(alpha: 0.4)),
                      ),
                      child: ListTile(
                        title: Text(
                          '${row['invoice_number'] ?? ''} · ${row['sale_date'] ?? ''}${isConfirmed ? '' : ' · ${s.tr('voided')}'}',
                          style: const TextStyle(
                              fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                        subtitle: Text(
                          '${row['payment_method'] ?? ''}${(row['customer_name'] ?? '').toString().isNotEmpty ? ' · ${row['customer_name']}' : ''}${(row['customer_phone'] ?? '').toString().isNotEmpty ? ' · ${row['customer_phone']}' : ''}',
                          style: const TextStyle(fontSize: 12),
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  usd.format(amount),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontFeatures: [
                                        FontFeature.tabularFigures()
                                      ]),
                                ),
                                Text(
                                  '+${usd.format(profit)}',
                                  style: TextStyle(
                                    color: isConfirmed
                                        ? const Color(0xFF4F22DF)
                                        : Colors.grey,
                                    fontSize: 11,
                                    fontFeatures: const [
                                      FontFeature.tabularFigures()
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            if (isConfirmed)
                              PopupMenuButton<String>(
                                enabled: !_submitting,
                                onSelected: (action) {
                                  if (action == 'edit') {
                                    _editSale(row);
                                  } else if (action == 'void') {
                                    _voidSale(row);
                                  }
                                },
                                itemBuilder: (context) => [
                                  PopupMenuItem(
                                    value: 'edit',
                                    child: ListTile(
                                      dense: true,
                                      contentPadding: EdgeInsets.zero,
                                      leading: const Icon(Icons.edit_outlined),
                                      title: Text(s.tr('edit_sale')),
                                    ),
                                  ),
                                  PopupMenuItem(
                                    value: 'void',
                                    child: ListTile(
                                      dense: true,
                                      contentPadding: EdgeInsets.zero,
                                      leading: const Icon(
                                        Icons.remove_circle_outline,
                                        color: Colors.red,
                                      ),
                                      title: Text(s.tr('void_sale')),
                                    ),
                                  ),
                                ],
                              ),
                          ],
                        ),
                      ),
                    );
                  }),
              ],
            ),
          ),
      ],
    );
  }
}

class _CartLine {
  final Product product;
  double quantity;
  _CartLine({required this.product, required this.quantity});
}

class _PaymentSplitLine {
  String paymentMethod;
  final TextEditingController amountCtrl;
  _PaymentSplitLine({required this.paymentMethod, double initialAmount = 0})
      : amountCtrl = TextEditingController(
          text: initialAmount > 0 ? initialAmount.toStringAsFixed(2) : '',
        );
}

class _EditableSaleLine {
  final String productId;
  final String productName;
  final TextEditingController quantityController;
  final TextEditingController priceController;

  _EditableSaleLine({
    required this.productId,
    required this.productName,
    required double quantity,
    required double price,
  })  : quantityController = TextEditingController(text: quantity.toString()),
        priceController = TextEditingController(text: price.toStringAsFixed(2));

  factory _EditableSaleLine.fromMap(Map<String, dynamic> row) =>
      _EditableSaleLine(
        productId: row['product_id'].toString(),
        productName: row['product_name']?.toString() ?? '',
        quantity: (row['quantity'] as num?)?.toDouble() ?? 0,
        price: (row['unit_selling_price'] as num?)?.toDouble() ?? 0,
      );

  factory _EditableSaleLine.fromProduct(Product product) => _EditableSaleLine(
        productId: product.id,
        productName: product.name,
        quantity: 1,
        price: product.sellingPrice,
      );

  void dispose() {
    quantityController.dispose();
    priceController.dispose();
  }
}

class _SalesBarcodeScanner extends StatefulWidget {
  const _SalesBarcodeScanner({required this.title});

  final String title;

  @override
  State<_SalesBarcodeScanner> createState() => _SalesBarcodeScannerState();
}

class _SalesBarcodeScannerState extends State<_SalesBarcodeScanner> {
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
