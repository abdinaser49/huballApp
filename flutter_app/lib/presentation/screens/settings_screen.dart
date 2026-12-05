import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/app_localizations.dart';
import '../../domain/entities/models.dart';
import '../providers/app_providers.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  List<PaymentMethodOption> _paymentMethods = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadProviders();
  }

  Future<void> _loadProviders() async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    setState(() => _loading = true);
    try {
      final list = await ref
          .read(repositoryProvider)
          .getPaymentMethods(businessId: businessId);
      if (mounted) setState(() => _paymentMethods = list);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _showPaymentMethodDialog(AppStrings s,
      [PaymentMethodOption? existing]) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null) return;
    final nameCtrl = TextEditingController(text: existing?.name ?? '');
    String providerType = existing?.providerType ?? 'mobile_money';

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                existing == null
                    ? s.tr('add_payment_provider')
                    : s.tr('edit_payment_provider'),
                style: Theme.of(ctx)
                    .textTheme
                    .titleMedium
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: nameCtrl,
                decoration: InputDecoration(
                  labelText: s.tr('provider_name'),
                  hintText: 'e.g. Waafi, SomPay, MyBank',
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: providerType,
                items: const [
                  DropdownMenuItem(
                      value: 'mobile_money', child: Text('Mobile Money')),
                  DropdownMenuItem(value: 'bank', child: Text('Bank Transfer')),
                  DropdownMenuItem(value: 'cash', child: Text('Cash')),
                  DropdownMenuItem(
                      value: 'credit', child: Text('Credit (Dayn)')),
                ],
                onChanged: (v) =>
                    setModalState(() => providerType = v ?? 'mobile_money'),
                decoration: InputDecoration(
                  labelText: s.tr('provider_type'),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () async {
                  if (nameCtrl.text.trim().length < 2) return;
                  try {
                    if (existing == null) {
                      await ref.read(repositoryProvider).addPaymentMethod(
                            businessId: businessId,
                            name: nameCtrl.text.trim(),
                            providerType: providerType,
                          );
                    } else {
                      await ref.read(repositoryProvider).updatePaymentMethod(
                            id: existing.id,
                            businessId: businessId,
                            name: nameCtrl.text.trim(),
                            providerType: providerType,
                          );
                    }
                    if (ctx.mounted) Navigator.pop(ctx, true);
                  } catch (e) {
                    if (ctx.mounted) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        SnackBar(content: Text(e.toString())),
                      );
                    }
                  }
                },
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
    );

    nameCtrl.dispose();
    if (saved == true && mounted) await _loadProviders();
  }

  Future<void> _deleteProvider(PaymentMethodOption pm) async {
    final businessId = ref.read(currentProfileProvider)?.businessId;
    if (businessId == null || _paymentMethods.length <= 1) return;
    final s = AppStrings(ref.read(settingsProvider).languageCode);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.tr('delete_payment_provider')),
        content: Text(s.tr('delete_payment_provider_confirmation')),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(s.tr('cancel'))),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(s.tr('delete'))),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ref
          .read(repositoryProvider)
          .deletePaymentMethod(id: pm.id, businessId: businessId);
      await _loadProviders();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  IconData _providerIcon(String type) {
    switch (type) {
      case 'mobile_money':
        return Icons.smartphone_outlined;
      case 'bank':
        return Icons.account_balance_outlined;
      case 'credit':
        return Icons.credit_card_outlined;
      default:
        return Icons.payments_outlined;
    }
  }

  Future<void> _showEditProfileSheet(
      AppStrings s, UserProfile profile) async {
    final nameCtrl = TextEditingController(text: profile.fullName);
    final phoneCtrl = TextEditingController(text: profile.phone);
    final bizCtrl = TextEditingController(text: profile.businessName ?? '');
    final currentPwCtrl = TextEditingController();
    final newPwCtrl = TextEditingController();
    final confirmPwCtrl = TextEditingController();
    bool showPasswords = false;
    bool saving = false;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(
              20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                s.tr('edit_profile'),
                style: Theme.of(ctx)
                    .textTheme
                    .titleMedium
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 14),
              if (profile.role == 'business_admin') ...[
                TextField(
                  controller: bizCtrl,
                  decoration: InputDecoration(
                    labelText: s.tr('business_name'),
                    prefixIcon: const Icon(Icons.storefront_outlined),
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              TextField(
                controller: nameCtrl,
                decoration: InputDecoration(
                  labelText: s.tr('full_name'),
                  prefixIcon: const Icon(Icons.person_outline),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: phoneCtrl,
                keyboardType: TextInputType.phone,
                decoration: InputDecoration(
                  labelText: s.tr('phone_number'),
                  hintText: '+252...',
                  prefixIcon: const Icon(Icons.phone_outlined),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    s.tr('change_password_optional'),
                    style: Theme.of(ctx)
                        .textTheme
                        .labelLarge
                        ?.copyWith(fontWeight: FontWeight.w600),
                  ),
                  IconButton(
                    onPressed: () =>
                        setModalState(() => showPasswords = !showPasswords),
                    icon: Icon(
                      showPasswords
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined,
                      size: 20,
                    ),
                  ),
                ],
              ),
              Text(
                s.tr('leave_blank_keep_password'),
                style: Theme.of(ctx).textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              TextField(
                controller: currentPwCtrl,
                obscureText: !showPasswords,
                decoration: InputDecoration(
                  labelText: s.tr('current_password'),
                  prefixIcon: const Icon(Icons.lock_outline),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: newPwCtrl,
                obscureText: !showPasswords,
                decoration: InputDecoration(
                  labelText: s.tr('new_password'),
                  prefixIcon: const Icon(Icons.key_outlined),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: confirmPwCtrl,
                obscureText: !showPasswords,
                decoration: InputDecoration(
                  labelText: s.tr('confirm_new_password'),
                  prefixIcon: const Icon(Icons.key_outlined),
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: saving
                    ? null
                    : () async {
                        if (nameCtrl.text.trim().length < 2) {
                          ScaffoldMessenger.of(ctx).showSnackBar(
                            SnackBar(content: Text(s.tr('invalid_full_name'))),
                          );
                          return;
                        }
                        if (newPwCtrl.text.isNotEmpty ||
                            confirmPwCtrl.text.isNotEmpty) {
                          if (newPwCtrl.text.length < 6) {
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              SnackBar(content: Text(s.tr('invalid_password'))),
                            );
                            return;
                          }
                          if (newPwCtrl.text != confirmPwCtrl.text) {
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              SnackBar(
                                  content: Text(s.tr('passwords_mismatch'))),
                            );
                            return;
                          }
                        }

                        setModalState(() => saving = true);
                        try {
                          final updated =
                              await ref.read(repositoryProvider).updateProfile(
                                    fullName: nameCtrl.text,
                                    phone: phoneCtrl.text,
                                    businessName:
                                        profile.role == 'business_admin'
                                            ? bizCtrl.text
                                            : null,
                                    currentPassword: currentPwCtrl.text,
                                    newPassword: newPwCtrl.text,
                                  );
                          ref.read(currentProfileProvider.notifier).state =
                              updated;
                          if (ctx.mounted) Navigator.pop(ctx);
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(s.tr('profile_updated'))),
                            );
                          }
                        } catch (e) {
                          if (ctx.mounted) {
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              SnackBar(content: Text(e.toString())),
                            );
                          }
                        } finally {
                          if (ctx.mounted) {
                            setModalState(() => saving = false);
                          }
                        }
                      },
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                  backgroundColor: const Color(0xFF059669),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14)),
                ),
                child: saving
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white),
                      )
                    : Text(s.tr('save')),
              ),
            ],
          ),
        ),
      ),
    );

    nameCtrl.dispose();
    phoneCtrl.dispose();
    bizCtrl.dispose();
    currentPwCtrl.dispose();
    newPwCtrl.dispose();
    confirmPwCtrl.dispose();
  }

  Future<void> _confirmResetAllData(
      AppStrings s, UserProfile profile) async {
    final businessId = profile.businessId;
    if (businessId == null) return;
    final confirmCtrl = TextEditingController();
    bool resetting = false;

    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(s.tr('reset_confirm_title')),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(s.tr('reset_confirm_body')),
              const SizedBox(height: 12),
              TextField(
                controller: confirmCtrl,
                onChanged: (_) => setDialogState(() {}),
                decoration: InputDecoration(
                  hintText: 'RESET',
                  border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: resetting ? null : () => Navigator.pop(ctx),
              child: Text(s.tr('cancel')),
            ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: Colors.redAccent),
              onPressed: resetting ||
                      confirmCtrl.text.trim().toUpperCase() != 'RESET'
                  ? null
                  : () async {
                      setDialogState(() => resetting = true);
                      try {
                        await ref
                            .read(repositoryProvider)
                            .resetBusinessData(businessId: businessId);
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          await _loadProviders();
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                  content: Text(s.tr('reset_data_success'))),
                            );
                          }
                        }
                      } catch (e) {
                        if (ctx.mounted) {
                          ScaffoldMessenger.of(ctx).showSnackBar(
                            SnackBar(content: Text(e.toString())),
                          );
                        }
                      } finally {
                        if (ctx.mounted) {
                          setDialogState(() => resetting = false);
                        }
                      }
                    },
              child: Text(s.tr('reset_all_data')),
            ),
          ],
        ),
      ),
    );

    confirmCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    final profile = ref.watch(currentProfileProvider);
    final s = AppStrings(settings.languageCode);

    return Scaffold(
      appBar: AppBar(title: Text(s.tr('settings'))),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                s.tr('payment_providers'),
                style: Theme.of(context)
                    .textTheme
                    .titleSmall
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              TextButton.icon(
                onPressed: () => _showPaymentMethodDialog(s),
                icon: const Icon(Icons.add, size: 18),
                label: Text(s.tr('add_payment_provider')),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: BorderSide(
                  color: Theme.of(context).dividerColor.withValues(alpha: 0.4)),
            ),
            child: _loading
                ? const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(child: CircularProgressIndicator()),
                  )
                : Column(
                    children: _paymentMethods.map((pm) {
                      return ListTile(
                        leading: Icon(_providerIcon(pm.providerType),
                            color: const Color(0xFF059669)),
                        title: Text(pm.name,
                            style:
                                const TextStyle(fontWeight: FontWeight.w600)),
                        trailing: PopupMenuButton<String>(
                          onSelected: (action) {
                            if (action == 'edit') {
                              _showPaymentMethodDialog(s, pm);
                            } else if (action == 'delete') {
                              _deleteProvider(pm);
                            }
                          },
                          itemBuilder: (ctx) => [
                            PopupMenuItem(
                              value: 'edit',
                              child: Text(s.tr('edit_payment_provider')),
                            ),
                            if (_paymentMethods.length > 1)
                              PopupMenuItem(
                                value: 'delete',
                                child: Text(s.tr('delete_payment_provider')),
                              ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
          const SizedBox(height: 20),
          Text(
            s.tr('appearance'),
            style: Theme.of(context)
                .textTheme
                .titleSmall
                ?.copyWith(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: BorderSide(
                  color: Theme.of(context).dividerColor.withValues(alpha: 0.4)),
            ),
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.language),
                  title: const Text('Language / Luuqadda'),
                  trailing: TextButton(
                    onPressed: () =>
                        ref.read(settingsProvider.notifier).toggleLanguage(),
                    child: Text(settings.languageCode == 'en'
                        ? 'English'
                        : 'Af-Soomaali'),
                  ),
                ),
                ListTile(
                  leading: Icon(settings.themeMode == ThemeMode.light
                      ? Icons.light_mode
                      : Icons.dark_mode),
                  title: const Text('Theme'),
                  trailing: Switch(
                    value: settings.themeMode == ThemeMode.dark,
                    onChanged: (_) =>
                        ref.read(settingsProvider.notifier).toggleTheme(),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          if (profile != null)
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(
                    color:
                        Theme.of(context).dividerColor.withValues(alpha: 0.4)),
              ),
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.storefront_outlined),
                    title: Text(profile.businessName ?? profile.fullName),
                    subtitle: Text(
                      profile.phone.isNotEmpty
                          ? '${profile.fullName} · ${profile.phone}'
                          : '@${profile.username}',
                    ),
                    trailing: TextButton.icon(
                      onPressed: () => _showEditProfileSheet(s, profile),
                      icon: const Icon(Icons.edit_outlined, size: 18),
                      label: Text(s.tr('edit_profile')),
                    ),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.logout, color: Colors.redAccent),
                    title: Text(
                      s.tr('sign_out'),
                      style: const TextStyle(color: Colors.redAccent),
                    ),
                    onTap: () async {
                      await ref.read(supabaseProvider).auth.signOut();
                      ref.read(currentProfileProvider.notifier).state = null;
                      if (context.mounted) Navigator.pop(context);
                    },
                  ),
                ],
              ),
            ),
          if (profile != null && profile.role == 'business_admin') ...[
            const SizedBox(height: 20),
            Text(
              s.tr('danger_zone'),
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.bold, color: Colors.redAccent),
            ),
            const SizedBox(height: 8),
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(color: Colors.redAccent.withValues(alpha: 0.4)),
              ),
              child: ListTile(
                leading:
                    const Icon(Icons.restart_alt, color: Colors.redAccent),
                title: Text(
                  s.tr('reset_all_data'),
                  style: const TextStyle(
                      fontWeight: FontWeight.w600, color: Colors.redAccent),
                ),
                subtitle: Text(s.tr('reset_all_data_hint')),
                onTap: () => _confirmResetAllData(s, profile),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
