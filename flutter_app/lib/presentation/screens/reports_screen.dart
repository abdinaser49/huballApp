import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/services/export_service.dart';
import '../providers/app_providers.dart';

class ReportsScreen extends ConsumerStatefulWidget {
  const ReportsScreen({super.key});

  @override
  ConsumerState<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends ConsumerState<ReportsScreen> {
  bool _exporting = false;

  Future<void> _exportReport({required bool asPdf}) async {
    if (_exporting) return;

    final profile = ref.read(currentProfileProvider);
    final businessId = profile?.businessId;
    if (businessId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Business profile is not available.')),
      );
      return;
    }

    setState(() => _exporting = true);
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    try {
      final data = await ref
          .read(repositoryProvider)
          .getFullBusinessReport(businessId: businessId);
      final salesTotal = data.sales
          .fold<double>(0, (sum, row) => sum + _number(row['total_amount']));
      final cogsTotal = data.sales
          .fold<double>(0, (sum, row) => sum + _number(row['total_cogs']));
      final grossProfit = salesTotal - cogsTotal;
      final expensesTotal = data.expenses
          .fold<double>(0, (sum, row) => sum + _number(row['amount']));
      final purchasesTotal = data.purchases
          .fold<double>(0, (sum, row) => sum + _number(row['total_amount']));
      final stockCostValue = data.stock.fold<double>(
        0,
        (sum, row) =>
            sum + _number(row['quantity']) * _number(row['purchase_price']),
      );
      final stockRetailValue = data.stock.fold<double>(
        0,
        (sum, row) =>
            sum + _number(row['quantity']) * _number(row['selling_price']),
      );
      final stockPotentialProfit = stockRetailValue - stockCostValue;
      final soldUnits = data.soldItems
          .fold<double>(0, (sum, row) => sum + _number(row['quantity']));

      final sections = [
        ExportSection(
          title: s.tr('report_summary'),
          sheetName: 'Summary',
          headers: [s.tr('report_metric'), s.tr('report_value_usd')],
          rows: [
            [s.tr('total_sales'), salesTotal],
            [s.tr('cogs'), cogsTotal],
            [s.tr('gross_profit'), grossProfit],
            [s.tr('total_expenses'), expensesTotal],
            [s.tr('net_profit'), grossProfit - expensesTotal],
            [s.tr('total_purchases'), purchasesTotal],
            [s.tr('stock_cost_value'), stockCostValue],
            [s.tr('stock_retail_value'), stockRetailValue],
            [s.tr('stock_potential_profit'), stockPotentialProfit],
            [s.tr('sold_units'), soldUnits],
          ],
        ),
        ExportSection(
          title: s.tr('sold_items'),
          sheetName: 'Sold Items',
          headers: [
            s.tr('invoice'),
            s.tr('date'),
            s.tr('customer'),
            s.tr('payment_method'),
            s.tr('product'),
            s.tr('quantity'),
            s.tr('unit_selling_price'),
            s.tr('unit_cost'),
            s.tr('total_sales'),
            s.tr('cogs'),
            s.tr('gross_profit'),
          ],
          rows: data.soldItems.map((row) {
            final saleValue = row['sales'];
            final sale = saleValue is Map
                ? Map<String, dynamic>.from(saleValue)
                : <String, dynamic>{};
            return <dynamic>[
              sale['invoice_number'] ?? '',
              sale['sale_date'] ?? '',
              sale['customer_name'] ?? '',
              sale['payment_method'] ?? '',
              row['product_name'] ?? '',
              _number(row['quantity']),
              _number(row['unit_selling_price']),
              _number(row['unit_cost_price']),
              _number(row['total_price']),
              _number(row['total_cost']),
              _number(row['gross_profit']),
            ];
          }).toList(),
        ),
        ExportSection(
          title: s.tr('current_stock'),
          sheetName: 'Current Stock',
          headers: [
            s.tr('product'),
            s.tr('sku'),
            s.tr('quantity'),
            s.tr('low_stock_threshold'),
            s.tr('unit_cost'),
            s.tr('unit_selling_price'),
            s.tr('stock_cost_value'),
            s.tr('stock_retail_value'),
            s.tr('stock_potential_profit'),
          ],
          rows: data.stock.map((row) {
            final quantity = _number(row['quantity']);
            final unitCost = _number(row['purchase_price']);
            final unitSelling = _number(row['selling_price']);
            return <dynamic>[
              row['name'] ?? '',
              row['sku'] ?? '',
              quantity,
              _number(row['low_stock_threshold']),
              unitCost,
              unitSelling,
              quantity * unitCost,
              quantity * unitSelling,
              quantity * (unitSelling - unitCost),
            ];
          }).toList(),
        ),
        ExportSection(
          title: s.tr('purchase_history'),
          sheetName: 'Purchases',
          headers: [
            s.tr('date'),
            s.tr('supplier'),
            s.tr('payment_status'),
            s.tr('payment_method'),
            s.tr('total_amount'),
            s.tr('notes'),
          ],
          rows: data.purchases
              .map((row) => <dynamic>[
                    row['purchase_date'] ?? '',
                    row['supplier_name'] ?? '',
                    row['payment_status'] ?? '',
                    row['payment_method'] ?? '',
                    _number(row['total_amount']),
                    row['notes'] ?? '',
                  ])
              .toList(),
        ),
        ExportSection(
          title: s.tr('expense_details'),
          sheetName: 'Expenses',
          headers: [
            s.tr('date'),
            s.tr('category'),
            s.tr('description'),
            s.tr('amount')
          ],
          rows: data.expenses
              .map((row) => <dynamic>[
                    row['expense_date'] ?? '',
                    row['category'] ?? '',
                    row['description'] ?? '',
                    _number(row['amount']),
                  ])
              .toList(),
        ),
      ];

      final periodLabel = s.tr('all_time_current_stock');
      final filename =
          asPdf ? 'hubaal-full-report.pdf' : 'hubaal-full-report.xlsx';
      if (asPdf) {
        await ExportService.exportFullReportPdf(
          filename: filename,
          title: s.tr('full_business_report'),
          businessName: profile?.businessName ?? 'HUBAAL SALES',
          periodLabel: periodLabel,
          sections: sections,
        );
      } else {
        await ExportService.exportFullReportExcel(
            filename: filename, sections: sections);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('${s.tr('report_export_failed')}: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  double _number(dynamic value) => (value as num?)?.toDouble() ?? 0;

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
                s.tr('reports'),
                style: const TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 6),
              Text(
                s.tr('report_description'),
                style: const TextStyle(color: Color(0xFFD1FAE5), fontSize: 12),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
            side: BorderSide(
                color: Theme.of(context).dividerColor.withValues(alpha: 0.4)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FilledButton.icon(
                  onPressed:
                      _exporting ? null : () => _exportReport(asPdf: true),
                  icon: _exporting
                      ? const SizedBox.square(
                          dimension: 18,
                          child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.picture_as_pdf_outlined),
                  label: Text(s.tr('export_pdf')),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed:
                      _exporting ? null : () => _exportReport(asPdf: false),
                  icon: const Icon(Icons.table_chart_outlined),
                  label: Text(s.tr('export_excel')),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                    backgroundColor: const Color(0xFF059669),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
