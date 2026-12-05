import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/app_localizations.dart';
import '../../domain/entities/models.dart';
import '../providers/app_providers.dart';

class PurchasesScreen extends ConsumerStatefulWidget {
  const PurchasesScreen({super.key});

  @override
  ConsumerState<PurchasesScreen> createState() => _PurchasesScreenState();
}

class _PurchasesScreenState extends ConsumerState<PurchasesScreen> {
  final _supplierCtrl = TextEditingController();
  final _qtyCtrl = TextEditingController(text: '1');
  final _costCtrl = TextEditingController();
  List<Product> _products = [];
  List<PaymentMethodOption> _paymentMethods = [];
  List<Map<String, dynamic>> _suppliers = [];
  List<Map<String, dynamic>> _purchases = [];
  Product? _selectedProduct;
  String _paymentStatus = 'paid';
  String _paymentMethod = 'Kaash (Cash)';
  bool _submitting = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _supplierCtrl.dispose();
    _qtyCtrl.dispose();
    _costCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    setState(() => _loading = true);
    try {
      final repo = ref.read(repositoryProvider);
      final productsFuture = repo.getProducts(
        businessId: businessId,
        pageSize: 500,
        includeImages: false,
      );
      final paymentMethodsFuture =
          repo.getPaymentMethods(businessId: businessId);
      final suppliersFuture = repo.getSuppliers(businessId: businessId);
      final purchasesFuture = repo.getPurchases(businessId: businessId);
      final rows = await productsFuture;
      final pms = await paymentMethodsFuture;
      final suppliers = await suppliersFuture;
      final purchases = await purchasesFuture;
      if (mounted) {
        setState(() {
          _products = rows;
          _selectedProduct = rows.isNotEmpty ? rows.first : null;
          if (_selectedProduct != null) {
            _costCtrl.text = _selectedProduct!.purchasePrice.toString();
          }
          _paymentMethods = pms;
          if (pms.isNotEmpty && !pms.any((m) => m.name == _paymentMethod)) {
            _paymentMethod = pms.first.name;
          }
          _suppliers = suppliers;
          _purchases = purchases;
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submit() async {
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    if (_selectedProduct == null || _supplierCtrl.text.trim().isEmpty) return;
    final qty = double.tryParse(_qtyCtrl.text) ?? 0;
    final cost = double.tryParse(_costCtrl.text) ?? 0;
    if (qty <= 0) return;

    setState(() => _submitting = true);
    try {
      await ref.read(repositoryProvider).recordPurchase(
        supplierName: _supplierCtrl.text.trim(),
        purchaseDate: DateFormat('yyyy-MM-dd').format(DateTime.now()),
        paymentStatus: _paymentStatus,
        paymentMethod: _paymentMethod,
        items: [
          {
            'product_id': _selectedProduct!.id,
            'quantity': qty,
            'unit_purchase_price': cost,
          }
        ],
      );
      _supplierCtrl.clear();
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(s.tr('purchase_saved'))),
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

  Future<void> _manageSuppliers(AppStrings s) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: SizedBox(
            height: MediaQuery.of(ctx).size.height * 0.72,
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          s.tr('manage_suppliers'),
                          style: Theme.of(ctx).textTheme.titleLarge,
                        ),
                      ),
                      IconButton(
                        onPressed: () async {
                          await _showSupplierForm(s);
                          final rows = await ref
                              .read(repositoryProvider)
                              .getSuppliers(businessId: businessId);
                          if (ctx.mounted) {
                            setState(() => _suppliers = rows);
                            setModalState(() {});
                          }
                        },
                        icon: const Icon(Icons.add),
                        tooltip: s.tr('add_supplier'),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: _suppliers.isEmpty
                      ? Center(child: Text(s.tr('no_suppliers')))
                      : ListView.separated(
                          itemCount: _suppliers.length,
                          separatorBuilder: (_, __) => const Divider(height: 1),
                          itemBuilder: (ctx, index) {
                            final supplier = _suppliers[index];
                            return ListTile(
                              leading: const CircleAvatar(
                                child: Icon(Icons.storefront_outlined),
                              ),
                              title: Text(supplier['name']?.toString() ?? ''),
                              subtitle: Text(
                                supplier['phone']?.toString().isNotEmpty == true
                                    ? supplier['phone'].toString()
                                    : supplier['email']?.toString() ?? '',
                              ),
                              trailing: PopupMenuButton<String>(
                                onSelected: (action) async {
                                  if (action == 'edit') {
                                    await _showSupplierForm(s, supplier);
                                  } else {
                                    await _deleteSupplier(s, supplier);
                                  }
                                  final rows = await ref
                                      .read(repositoryProvider)
                                      .getSuppliers(businessId: businessId);
                                  if (ctx.mounted) {
                                    setState(() => _suppliers = rows);
                                    setModalState(() {});
                                  }
                                },
                                itemBuilder: (ctx) => [
                                  PopupMenuItem(
                                    value: 'edit',
                                    child: Text(s.tr('edit_supplier')),
                                  ),
                                  PopupMenuItem(
                                    value: 'delete',
                                    child: Text(s.tr('delete_supplier')),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showSupplierForm(AppStrings s,
      [Map<String, dynamic>? existing]) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    final name = TextEditingController(text: existing?['name']?.toString());
    final phone = TextEditingController(text: existing?['phone']?.toString());
    final email = TextEditingController(text: existing?['email']?.toString());
    final address =
        TextEditingController(text: existing?['address']?.toString());
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(
              20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                existing == null ? s.tr('add_supplier') : s.tr('edit_supplier'),
                style: Theme.of(ctx).textTheme.titleLarge,
              ),
              const SizedBox(height: 12),
              TextField(
                controller: name,
                decoration: InputDecoration(labelText: s.tr('supplier')),
              ),
              TextField(
                controller: phone,
                keyboardType: TextInputType.phone,
                decoration: InputDecoration(labelText: s.tr('phone')),
              ),
              TextField(
                controller: email,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(labelText: s.tr('email')),
              ),
              TextField(
                controller: address,
                decoration: InputDecoration(labelText: s.tr('address')),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () async {
                  if (name.text.trim().isEmpty) return;
                  try {
                    await ref.read(repositoryProvider).saveSupplier(
                          id: existing?['id']?.toString(),
                          businessId: businessId,
                          name: name.text,
                          phone: phone.text,
                          email: email.text,
                          address: address.text,
                        );
                    if (ctx.mounted) Navigator.pop(ctx, true);
                  } catch (e) {
                    if (ctx.mounted) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        SnackBar(content: Text(e.toString())),
                      );
                    }
                  }
                },
                child: Text(s.tr('save')),
              ),
            ],
          ),
        ),
      ),
    );
    name.dispose();
    phone.dispose();
    email.dispose();
    address.dispose();
    if (saved == true && mounted) {
      final rows = await ref
          .read(repositoryProvider)
          .getSuppliers(businessId: businessId);
      setState(() => _suppliers = rows);
    }
  }

  Future<void> _deleteSupplier(
      AppStrings s, Map<String, dynamic> supplier) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('delete_supplier')),
        content: Text(s.tr('delete_supplier_confirmation')),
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
    await ref.read(repositoryProvider).deleteSupplier(
          id: supplier['id'].toString(),
          businessId: businessId,
        );
  }

  Future<void> _editPurchase(
      AppStrings s, Map<String, dynamic> purchase) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    final id = purchase['id'].toString();
    try {
      final items = await ref
          .read(repositoryProvider)
          .getPurchaseItems(purchaseId: id, businessId: businessId);
      if (items.isEmpty) throw Exception('Purchase has no item details.');
      if (!mounted) return;
      final supplierCtrl =
          TextEditingController(text: purchase['supplier_name']?.toString());
      final notesCtrl =
          TextEditingController(text: purchase['notes']?.toString());
      final drafts = items
          .map((item) => <String, dynamic>{
                'product_id': item['product_id']?.toString(),
                'quantity': (item['quantity'] as num).toDouble(),
                'unit_purchase_price':
                    (item['unit_purchase_price'] as num).toDouble(),
              })
          .toList();
      var date = DateTime.tryParse(purchase['purchase_date'].toString()) ??
          DateTime.now();
      var paymentStatus = purchase['payment_status']?.toString() ?? 'paid';
      var paymentMethod =
          purchase['payment_method']?.toString() ?? 'Kaash (Cash)';
      final saved = await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setModalState) => SafeArea(
            child: SizedBox(
              height: MediaQuery.of(ctx).size.height * 0.88,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            s.tr('edit_purchase'),
                            style: Theme.of(ctx).textTheme.titleLarge,
                          ),
                        ),
                        IconButton(
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: ctx,
                              initialDate: date,
                              firstDate: DateTime(2000),
                              lastDate:
                                  DateTime.now().add(const Duration(days: 365)),
                            );
                            if (picked != null) {
                              setModalState(() => date = picked);
                            }
                          },
                          icon: const Icon(Icons.calendar_month),
                        ),
                        Text(DateFormat('yyyy-MM-dd').format(date)),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      children: [
                        TextField(
                          controller: supplierCtrl,
                          decoration:
                              InputDecoration(labelText: s.tr('supplier')),
                        ),
                        const SizedBox(height: 12),
                        ...drafts.asMap().entries.map((entry) {
                          final index = entry.key;
                          final line = entry.value;
                          final productId = line['product_id'] as String?;
                          final selectedId = _products
                                  .any((product) => product.id == productId)
                              ? productId
                              : (_products.isNotEmpty
                                  ? _products.first.id
                                  : null);
                          return Card(
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Column(
                                children: [
                                  DropdownButtonFormField<String>(
                                    initialValue: selectedId,
                                    items: _products
                                        .map((product) => DropdownMenuItem(
                                              value: product.id,
                                              child: Text(product.name),
                                            ))
                                        .toList(),
                                    onChanged: (value) => setModalState(
                                        () => line['product_id'] = value),
                                    decoration: InputDecoration(
                                        labelText: s.tr('product')),
                                  ),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: TextFormField(
                                          initialValue:
                                              line['quantity'].toString(),
                                          keyboardType: const TextInputType
                                              .numberWithOptions(decimal: true),
                                          decoration: InputDecoration(
                                              labelText: s.tr('quantity')),
                                          onChanged: (value) =>
                                              line['quantity'] =
                                                  double.tryParse(value) ?? 0,
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: TextFormField(
                                          initialValue:
                                              line['unit_purchase_price']
                                                  .toString(),
                                          keyboardType: const TextInputType
                                              .numberWithOptions(decimal: true),
                                          decoration: InputDecoration(
                                              labelText: s.tr('unit_cost')),
                                          onChanged: (value) =>
                                              line['unit_purchase_price'] =
                                                  double.tryParse(value) ?? 0,
                                        ),
                                      ),
                                      IconButton(
                                        onPressed: drafts.length <= 1
                                            ? null
                                            : () => setModalState(
                                                () => drafts.removeAt(index)),
                                        icon: const Icon(Icons.delete_outline),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        }),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton.icon(
                            onPressed: _products.isEmpty
                                ? null
                                : () => setModalState(() {
                                      drafts.add({
                                        'product_id': _products.first.id,
                                        'quantity': 1.0,
                                        'unit_purchase_price': 0.0,
                                      });
                                    }),
                            icon: const Icon(Icons.add),
                            label: Text(s.tr('add_item')),
                          ),
                        ),
                        DropdownButtonFormField<String>(
                          initialValue: paymentStatus,
                          items: const [
                            DropdownMenuItem(
                                value: 'paid', child: Text('Paid')),
                            DropdownMenuItem(
                                value: 'pending', child: Text('Pending')),
                            DropdownMenuItem(
                                value: 'partial', child: Text('Partial')),
                          ],
                          onChanged: (value) => setModalState(
                              () => paymentStatus = value ?? 'paid'),
                          decoration: InputDecoration(
                              labelText: s.tr('payment_status')),
                        ),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: _paymentMethods
                                  .any((method) => method.name == paymentMethod)
                              ? paymentMethod
                              : (_paymentMethods.isNotEmpty
                                  ? _paymentMethods.first.name
                                  : 'Kaash (Cash)'),
                          items: _paymentMethods
                              .map((method) => DropdownMenuItem(
                                    value: method.name,
                                    child: Text(method.name),
                                  ))
                              .toList(),
                          onChanged: (value) => setModalState(
                              () => paymentMethod = value ?? 'Kaash (Cash)'),
                          decoration: InputDecoration(
                              labelText: s.tr('payment_method')),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: notesCtrl,
                          decoration: InputDecoration(labelText: s.tr('notes')),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: FilledButton(
                      onPressed: () {
                        if (supplierCtrl.text.trim().isEmpty ||
                            drafts.any((line) =>
                                line['product_id'] == null ||
                                (line['quantity'] as double) <= 0 ||
                                (line['unit_purchase_price'] as double) < 0)) {
                          ScaffoldMessenger.of(ctx).showSnackBar(
                            SnackBar(content: Text(s.tr('invalid_purchase'))),
                          );
                          return;
                        }
                        Navigator.pop(ctx, true);
                      },
                      child: Text(s.tr('save')),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
      if (saved == true && mounted) {
        await ref.read(repositoryProvider).editPurchase(
              purchaseId: id,
              supplierName: supplierCtrl.text.trim(),
              purchaseDate: DateFormat('yyyy-MM-dd').format(date),
              paymentStatus: paymentStatus,
              paymentMethod: paymentMethod,
              notes: notesCtrl.text.trim(),
              items: drafts,
            );
        await _loadData();
        if (mounted) {
          ScaffoldMessenger.of(context)
              .showSnackBar(SnackBar(content: Text(s.tr('purchase_updated'))));
        }
      }
      supplierCtrl.dispose();
      notesCtrl.dispose();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  Future<void> _voidPurchase(
      AppStrings s, Map<String, dynamic> purchase) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('void_purchase')),
        content: Text(s.tr('void_purchase_confirmation')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(s.tr('cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(s.tr('void_purchase')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ref
          .read(repositoryProvider)
          .voidPurchase(purchaseId: purchase['id'].toString());
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(s.tr('purchase_voided'))));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(settingsProvider).languageCode);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF047857), Color(0xFF065F46), Color(0xFF0F172A)],
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                s.tr('purchases'),
                style: const TextStyle(color: Color(0xFFD1FAE5), fontSize: 12),
              ),
              const SizedBox(height: 4),
              Text(
                s.tr('record_purchase'),
                style: const TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.bold),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Align(
          alignment: Alignment.centerRight,
          child: OutlinedButton.icon(
            onPressed: () => _manageSuppliers(s),
            icon: const Icon(Icons.storefront_outlined),
            label: Text(s.tr('manage_suppliers')),
          ),
        ),
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: BorderSide(
                color: Theme.of(context).dividerColor.withValues(alpha: 0.4)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: _supplierCtrl,
                  decoration: InputDecoration(
                    labelText: 'Supplier Name',
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<Product>(
                  initialValue: _selectedProduct,
                  items: _products
                      .map((p) => DropdownMenuItem(
                          value: p,
                          child: Text('${p.name} (Stock: ${p.quantity})')))
                      .toList(),
                  onChanged: (p) {
                    setState(() {
                      _selectedProduct = p;
                      if (p != null) {
                        _costCtrl.text = p.purchasePrice.toString();
                      }
                    });
                  },
                  decoration: InputDecoration(
                    labelText: 'Product',
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _qtyCtrl,
                        keyboardType: const TextInputType.numberWithOptions(
                            decimal: true),
                        decoration: InputDecoration(
                          labelText: 'Quantity',
                          border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14)),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextField(
                        controller: _costCtrl,
                        keyboardType: const TextInputType.numberWithOptions(
                            decimal: true),
                        decoration: InputDecoration(
                          labelText: 'Unit Cost (\$)',
                          border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(14)),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _paymentStatus,
                  items: const [
                    DropdownMenuItem(value: 'paid', child: Text('Paid')),
                    DropdownMenuItem(value: 'pending', child: Text('Pending')),
                    DropdownMenuItem(value: 'partial', child: Text('Partial')),
                  ],
                  onChanged: (v) =>
                      setState(() => _paymentStatus = v ?? 'paid'),
                  decoration: InputDecoration(
                    labelText: 'Payment Status',
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _paymentMethod,
                  items: _paymentMethods
                      .map((m) =>
                          DropdownMenuItem(value: m.name, child: Text(m.name)))
                      .toList(),
                  onChanged: (v) =>
                      setState(() => _paymentMethod = v ?? 'Kaash (Cash)'),
                  decoration: InputDecoration(
                    labelText: s.tr('payment_method'),
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _submitting ? null : _submit,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                    backgroundColor: const Color(0xFF059669),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                  child: Text(s.tr('save')),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 20),
        Row(
          children: [
            Expanded(
              child: Text(
                s.tr('purchase_history'),
                style: Theme.of(context)
                    .textTheme
                    .titleMedium
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
            ),
            IconButton(
              onPressed: _loading ? null : _loadData,
              icon: const Icon(Icons.refresh),
              tooltip: s.tr('retry'),
            ),
          ],
        ),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_purchases.isEmpty)
          Padding(
            padding: const EdgeInsets.all(20),
            child: Center(child: Text(s.tr('no_purchases'))),
          )
        else
          ..._purchases.map((purchase) {
            final confirmed =
                (purchase['status'] ?? 'confirmed') == 'confirmed';
            final amount = (purchase['total_amount'] as num?)?.toDouble() ?? 0;
            return Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(
                  color: Theme.of(context).dividerColor.withValues(alpha: 0.4),
                ),
              ),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: confirmed
                      ? const Color(0xFF059669).withValues(alpha: 0.12)
                      : Colors.grey.withValues(alpha: 0.12),
                  child: Icon(
                    confirmed
                        ? Icons.inventory_2_outlined
                        : Icons.block_outlined,
                    color: confirmed ? const Color(0xFF059669) : Colors.grey,
                  ),
                ),
                title: Text(
                  purchase['supplier_name']?.toString() ?? '',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  '${purchase['purchase_date']} · ${purchase['payment_status']}${confirmed ? '' : ' · ${s.tr('voided')}'}',
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      NumberFormat.currency(symbol: '\$').format(amount),
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color:
                            confirmed ? const Color(0xFF059669) : Colors.grey,
                      ),
                    ),
                    if (confirmed)
                      PopupMenuButton<String>(
                        onSelected: (action) {
                          if (action == 'edit') _editPurchase(s, purchase);
                          if (action == 'void') _voidPurchase(s, purchase);
                        },
                        itemBuilder: (ctx) => [
                          PopupMenuItem(
                            value: 'edit',
                            child: Text(s.tr('edit_purchase')),
                          ),
                          PopupMenuItem(
                            value: 'void',
                            child: Text(s.tr('void_purchase')),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }
}
