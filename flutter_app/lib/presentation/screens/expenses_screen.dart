import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/app_localizations.dart';
import '../providers/app_providers.dart';

class ExpensesScreen extends ConsumerStatefulWidget {
  const ExpensesScreen({super.key});

  @override
  ConsumerState<ExpensesScreen> createState() => _ExpensesScreenState();
}

class _ExpensesScreenState extends ConsumerState<ExpensesScreen> {
  final _amountCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  String _category = 'rent';
  List<Map<String, dynamic>> _expenses = [];
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    setState(() => _loading = true);
    try {
      final rows = await ref
          .read(repositoryProvider)
          .getExpenses(businessId: businessId);
      if (mounted) setState(() => _expenses = rows);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _add() async {
    final businessId = ref.read(currentProfileProvider)!.businessId!;
    final amt = double.tryParse(_amountCtrl.text) ?? 0;
    if (amt <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(AppStrings(ref.read(settingsProvider).languageCode)
                .tr('invalid_expense_amount'))),
      );
      return;
    }

    setState(() => _saving = true);
    try {
      await ref.read(repositoryProvider).addExpense(
            businessId: businessId,
            category: _category,
            description: _descCtrl.text.trim(),
            amount: amt,
            expenseDate: DateFormat('yyyy-MM-dd').format(DateTime.now()),
          );
      _amountCtrl.clear();
      _descCtrl.clear();
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _editExpense(Map<String, dynamic> expense) async {
    final id = expense['id']?.toString();
    if (id == null) return;
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final amountCtrl =
        TextEditingController(text: expense['amount']?.toString() ?? '');
    final descriptionCtrl =
        TextEditingController(text: expense['description']?.toString() ?? '');
    var category = expense['category']?.toString() ?? 'other';
    var expenseDate =
        DateTime.tryParse(expense['expense_date']?.toString() ?? '') ??
            DateTime.now();

    try {
      final saved = await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setModalState) => SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                  20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(s.tr('edit_expense'),
                      style: Theme.of(ctx).textTheme.titleLarge),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: category,
                    items: [
                      'rent',
                      'transport',
                      'electricity',
                      'salaries',
                      'other'
                    ]
                        .map((value) => DropdownMenuItem(
                            value: value, child: Text(s.tr(value))))
                        .toList(),
                    onChanged: (value) {
                      if (value != null) {
                        setModalState(() => category = value);
                      }
                    },
                    decoration: InputDecoration(labelText: s.tr('category')),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: descriptionCtrl,
                    decoration: InputDecoration(labelText: s.tr('description')),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: amountCtrl,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(labelText: 'Amount (\$)'),
                  ),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(s.tr('date')),
                    subtitle:
                        Text(DateFormat('yyyy-MM-dd').format(expenseDate)),
                    trailing: const Icon(Icons.calendar_month),
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: expenseDate,
                        firstDate: DateTime(2000),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setModalState(() => expenseDate = picked);
                      }
                    },
                  ),
                  FilledButton(
                    onPressed: () async {
                      final amount = double.tryParse(amountCtrl.text.trim());
                      if (amount == null || amount <= 0) {
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          SnackBar(
                              content: Text(s.tr('invalid_expense_amount'))),
                        );
                        return;
                      }
                      Navigator.pop(ctx, true);
                    },
                    child: Text(s.tr('save')),
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      if (saved != true || !mounted) return;
      final amount = double.parse(amountCtrl.text.trim());
      setState(() => _saving = true);
      await ref.read(repositoryProvider).editExpense(
            expenseId: id,
            category: category,
            description: descriptionCtrl.text.trim(),
            amount: amount,
            expenseDate: DateFormat('yyyy-MM-dd').format(expenseDate),
          );
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      amountCtrl.dispose();
      descriptionCtrl.dispose();
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _voidExpense(Map<String, dynamic> expense) async {
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('void_expense')),
        content: Text(s.tr('void_expense_confirmation')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(s.tr('cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(s.tr('void_expense')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ref
          .read(repositoryProvider)
          .voidExpense(expenseId: expense['id'].toString());
      await _load();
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
    final usd = NumberFormat.currency(symbol: '\$');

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
              Text(s.tr('expenses'),
                  style:
                      const TextStyle(color: Color(0xFFD1FAE5), fontSize: 12)),
              const SizedBox(height: 4),
              Text(s.tr('record_expense'),
                  style: const TextStyle(
                      color: Colors.white,
                      fontSize: 22,
                      fontWeight: FontWeight.bold)),
            ],
          ),
        ),
        const SizedBox(height: 14),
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
                DropdownButtonFormField<String>(
                  initialValue: _category,
                  items: [
                    'rent',
                    'transport',
                    'electricity',
                    'salaries',
                    'other'
                  ]
                      .map((c) =>
                          DropdownMenuItem(value: c, child: Text(s.tr(c))))
                      .toList(),
                  onChanged: (v) => setState(() => _category = v ?? 'rent'),
                  decoration: InputDecoration(
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _amountCtrl,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                    labelText: 'Amount (\$)',
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _descCtrl,
                  decoration: InputDecoration(
                    labelText: 'Description',
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: _saving ? null : _add,
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                    backgroundColor: const Color(0xFF059669),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                  child: _saving
                      ? const SizedBox.square(
                          dimension: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Text(s.tr('save')),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        if (_loading)
          const Center(child: CircularProgressIndicator())
        else
          ..._expenses.map(
            (e) {
              final isConfirmed = (e['status'] ?? 'confirmed') == 'confirmed';
              return Card(
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                  side: BorderSide(
                      color: Theme.of(context)
                          .dividerColor
                          .withValues(alpha: 0.4)),
                ),
                child: ListTile(
                  title: Text(
                    '${s.tr(e['category'].toString())}${isConfirmed ? '' : ' · ${s.tr('voided')}'}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle:
                      Text('${e['expense_date']} · ${e['description'] ?? ''}'),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        usd.format((e['amount'] as num).toDouble()),
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: isConfirmed ? Colors.amber : Colors.grey,
                        ),
                      ),
                      if (isConfirmed)
                        PopupMenuButton<String>(
                          enabled: !_saving,
                          onSelected: (action) {
                            if (action == 'edit') _editExpense(e);
                            if (action == 'void') _voidExpense(e);
                          },
                          itemBuilder: (ctx) => [
                            PopupMenuItem(
                              value: 'edit',
                              child: Text(s.tr('edit_expense')),
                            ),
                            PopupMenuItem(
                              value: 'void',
                              child: Text(s.tr('void_expense')),
                            ),
                          ],
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
      ],
    );
  }
}
