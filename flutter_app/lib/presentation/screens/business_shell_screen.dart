import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/app_localizations.dart';
import '../providers/app_providers.dart';
import 'dashboard_screen.dart';
import 'products_screen.dart';
import 'sales_screen.dart';
import 'purchases_screen.dart';
import 'expenses_screen.dart';
import 'reports_screen.dart';
import 'settings_screen.dart';

class BusinessShellScreen extends ConsumerStatefulWidget {
  const BusinessShellScreen({super.key});

  @override
  ConsumerState<BusinessShellScreen> createState() =>
      _BusinessShellScreenState();
}

class _BusinessShellScreenState extends ConsumerState<BusinessShellScreen> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    final profile = ref.watch(currentProfileProvider)!;
    final s = AppStrings(settings.languageCode);

    final pages = [
      const DashboardScreen(),
      const ProductsScreen(),
      SalesScreen(isActive: _index == 2),
      const PurchasesScreen(),
      const ExpensesScreen(),
      const ReportsScreen(),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(profile.businessName ?? 'HUBAAL SALES',
            style: const TextStyle(fontWeight: FontWeight.w700)),
        actions: [
          IconButton(
            tooltip: s.tr('settings'),
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const SettingsScreen()),
              );
            },
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: IndexedStack(index: _index, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: [
          NavigationDestination(
              icon: const Icon(Icons.dashboard_outlined),
              label: s.tr('dashboard')),
          NavigationDestination(
              icon: const Icon(Icons.inventory_2_outlined),
              label: s.tr('products')),
          NavigationDestination(
              icon: const Icon(Icons.point_of_sale_outlined),
              label: s.tr('sales')),
          NavigationDestination(
              icon: const Icon(Icons.shopping_bag_outlined),
              label: s.tr('purchases')),
          NavigationDestination(
              icon: const Icon(Icons.account_balance_wallet_outlined),
              label: s.tr('expenses')),
          NavigationDestination(
              icon: const Icon(Icons.bar_chart_outlined),
              label: s.tr('reports')),
        ],
      ),
    );
  }
}
