import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/l10n/app_localizations.dart';
import '../../domain/entities/models.dart';
import '../providers/app_providers.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  String _period = 'this_month';
  DateTimeRange? _customRange;
  DashboardMetrics? _metrics;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  (String, String) _bounds() {
    final now = DateTime.now();
    final fmt = DateFormat('yyyy-MM-dd');
    switch (_period) {
      case 'today':
        final d = fmt.format(now);
        return (d, d);
      case 'yesterday':
        final y = fmt.format(now.subtract(const Duration(days: 1)));
        return (y, y);
      case 'this_week':
        final start = now.subtract(Duration(days: now.weekday - 1));
        return (fmt.format(start), fmt.format(now));
      case 'custom':
        if (_customRange != null) {
          return (fmt.format(_customRange!.start), fmt.format(_customRange!.end));
        }
        return (fmt.format(DateTime(now.year, now.month, 1)), fmt.format(now));
      default:
        return (fmt.format(DateTime(now.year, now.month, 1)), fmt.format(now));
    }
  }

  Future<void> _load() async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    setState(() => _loading = true);
    final (start, end) = _bounds();
    final res = await ref.read(repositoryProvider).getDashboardMetrics(
          businessId: businessId,
          startDate: start,
          endDate: end,
        );
    if (mounted) {
      setState(() {
        _metrics = res;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(ref.watch(settingsProvider).languageCode);
    final usd = NumberFormat.currency(symbol: '\$');
    final m = _metrics;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: ['today', 'yesterday', 'this_week', 'this_month', 'custom'].map((p) {
                final selected = _period == p;
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(s.tr(p)),
                    selected: selected,
                    selectedColor: const Color(0xFF059669).withValues(alpha: 0.16),
                    onSelected: (_) async {
                      if (p == 'custom') {
                        final range = await showDateRangePicker(
                          context: context,
                          firstDate: DateTime(2020),
                          lastDate: DateTime.now().add(const Duration(days: 1)),
                        );
                        if (range == null) return;
                        _customRange = range;
                      }
                      setState(() => _period = p);
                      await _load();
                    },
                  ),
                );
              }).toList(),
            ),
          ),
          const SizedBox(height: 16),
          if (_loading || m == null)
            const Center(child: Padding(padding: EdgeInsets.all(40), child: CircularProgressIndicator()))
          else ...[
            // Net Profit & Financial Overview Hero Card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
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
                    s.tr('net_profit'),
                    style: const TextStyle(color: Color(0xFFD1FAE5), fontSize: 12, fontWeight: FontWeight.w500),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    usd.format(m.netProfit),
                    style: TextStyle(
                      color: m.netProfit >= 0 ? Colors.white : const Color(0xFFFECDD3),
                      fontSize: 30,
                      fontWeight: FontWeight.bold,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                  const SizedBox(height: 16),
                  const Divider(color: Colors.white24, height: 1),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: _HeroStat(label: s.tr('total_sales'), value: usd.format(m.totalSales)),
                      ),
                      Expanded(
                        child: _HeroStat(label: s.tr('gross_profit'), value: usd.format(m.grossProfit)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            GridView.count(
              crossAxisCount: MediaQuery.of(context).size.width > 640 ? 4 : 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              childAspectRatio: 1.45,
              children: [
                _KpiCard(
                  title: s.tr('total_sales'),
                  value: usd.format(m.totalSales),
                  icon: Icons.trending_up,
                  accent: const Color(0xFF059669),
                ),
                _KpiCard(
                  title: s.tr('total_purchases'),
                  value: usd.format(m.totalPurchases),
                  icon: Icons.shopping_bag_outlined,
                  accent: const Color(0xFF0284C7),
                ),
                _KpiCard(
                  title: s.tr('cogs'),
                  value: usd.format(m.cogs),
                  icon: Icons.layers_outlined,
                  accent: Colors.blueGrey,
                ),
                _KpiCard(
                  title: s.tr('total_expenses'),
                  value: usd.format(m.totalExpenses),
                  icon: Icons.account_balance_wallet_outlined,
                  accent: Colors.amber.shade700,
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _HeroStat extends StatelessWidget {
  final String label;
  final String value;
  const _HeroStat({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: Color(0xFFA7F3D0), fontSize: 11),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(
            color: Colors.white,
            fontSize: 14,
            fontWeight: FontWeight.bold,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
      ],
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String title;
  final String value;
  final IconData icon;
  final Color accent;
  const _KpiCard({
    required this.title,
    required this.value,
    required this.icon,
    required this.accent,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Theme.of(context).dividerColor.withValues(alpha: 0.4)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    title,
                    style: Theme.of(context).textTheme.bodySmall,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(icon, size: 16, color: accent),
                ),
              ],
            ),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
            ),
          ],
        ),
      ),
    );
  }
}
