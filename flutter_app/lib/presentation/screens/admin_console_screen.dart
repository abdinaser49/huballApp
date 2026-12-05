import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/app_localizations.dart';
import '../../domain/entities/models.dart';
import '../providers/app_providers.dart';

class AdminConsoleScreen extends ConsumerStatefulWidget {
  const AdminConsoleScreen({super.key});

  @override
  ConsumerState<AdminConsoleScreen> createState() => _AdminConsoleScreenState();
}

class _AdminConsoleScreenState extends ConsumerState<AdminConsoleScreen> {
  List<BusinessAccount> _businesses = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final rows = await ref.read(repositoryProvider).getBusinesses();
    if (mounted) {
      setState(() {
        _businesses = rows;
        _loading = false;
      });
    }
  }

  Future<void> _createBusinessDialog() async {
    final nameCtrl = TextEditingController();
    final ownerCtrl = TextEditingController();
    final userCtrl = TextEditingController();
    final passCtrl = TextEditingController();

    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Create Business Account',
                style: Theme.of(ctx).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
            const SizedBox(height: 12),
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Business Name')),
            const SizedBox(height: 10),
            TextField(controller: ownerCtrl, decoration: const InputDecoration(labelText: 'Owner Name')),
            const SizedBox(height: 10),
            TextField(controller: userCtrl, decoration: const InputDecoration(labelText: 'Username')),
            const SizedBox(height: 10),
            TextField(
              controller: passCtrl,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Password'),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () async {
                await ref.read(repositoryProvider).adminManageBusiness({
                  'action': 'create_business',
                  'name': nameCtrl.text.trim(),
                  'owner_name': ownerCtrl.text.trim(),
                  'username': userCtrl.text.trim().toLowerCase(),
                  'password': passCtrl.text,
                });
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFF059669)),
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
    if (created == true) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    final s = AppStrings(settings.languageCode);

    return Scaffold(
      appBar: AppBar(
        title: Text('HUBAAL SALES · ${s.tr('businesses')}'),
        actions: [
          IconButton(
            onPressed: () async {
              await ref.read(supabaseProvider).auth.signOut();
              ref.read(currentProfileProvider.notifier).state = null;
            },
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: _businesses.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (context, index) {
                  final b = _businesses[index];
                  final isSuspended = b.status == 'suspended';
                  return Card(
                    child: ListTile(
                      title: Text(b.name, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text('${b.ownerName} · @${b.username} · ${b.status.toUpperCase()}'),
                      trailing: IconButton(
                        icon: Icon(isSuspended ? Icons.play_circle_outline : Icons.pause_circle_outline),
                        onPressed: () async {
                          await ref.read(repositoryProvider).adminManageBusiness({
                            'action': 'set_status',
                            'business_id': b.id,
                            'status': isSuspended ? 'active' : 'suspended',
                          });
                          await _load();
                        },
                      ),
                    ),
                  );
                },
              ),
            ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _createBusinessDialog,
        backgroundColor: const Color(0xFF059669),
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add_business_outlined),
        label: Text(s.tr('create_business')),
      ),
    );
  }
}
