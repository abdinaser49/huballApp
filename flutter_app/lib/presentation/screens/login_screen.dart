import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/l10n/app_localizations.dart';
import '../providers/app_providers.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _businessNameCtrl = TextEditingController();
  final _ownerNameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _confirmPasswordCtrl = TextEditingController();

  bool _isSignUp = false;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _businessNameCtrl.dispose();
    _ownerNameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    _confirmPasswordCtrl.dispose();
    super.dispose();
  }

  void _toggleMode(bool signUp) {
    setState(() {
      _isSignUp = signUp;
      _error = null;
      _passwordCtrl.clear();
      _confirmPasswordCtrl.clear();
    });
  }

  Future<void> _submit(AppStrings s) async {
    if (_isSignUp) {
      await _signUpWithGmail(s);
    } else {
      await _signIn();
    }
  }

  Future<void> _signIn() async {
    final identifier = _identifierCtrl.text.trim();
    final password = _passwordCtrl.text;
    if (identifier.isEmpty || password.isEmpty) return;

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final profile = await ref.read(repositoryProvider).signInWithIdentifier(
            identifier: identifier,
            password: password,
          );
      ref.read(currentProfileProvider.notifier).state = profile;
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _signUpWithGmail(AppStrings s) async {
    final businessName = _businessNameCtrl.text.trim();
    final ownerName = _ownerNameCtrl.text.trim();
    final email = _emailCtrl.text.trim().toLowerCase();
    final phone = _phoneCtrl.text.trim();
    final password = _passwordCtrl.text;
    final confirmPassword = _confirmPasswordCtrl.text;

    if (businessName.isEmpty || ownerName.isEmpty || !email.contains('@')) {
      setState(() => _error = s.tr('signup_subtitle'));
      return;
    }
    if (password.length < 6) {
      setState(() => _error = s.tr('invalid_password'));
      return;
    }
    if (password != confirmPassword) {
      setState(() => _error = s.tr('passwords_mismatch'));
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final profile = await ref.read(repositoryProvider).signUpBusiness(
            businessName: businessName,
            ownerName: ownerName,
            phone: phone,
            email: email,
            password: password,
          );
      ref.read(currentProfileProvider.notifier).state = profile;
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    final s = AppStrings(settings.languageCode);

    return Scaffold(
      appBar: AppBar(
        title: const Text('HUBAAL SALES', style: TextStyle(fontWeight: FontWeight.w700)),
        actions: [
          TextButton(
            onPressed: () => ref.read(settingsProvider.notifier).toggleLanguage(),
            child: Text(settings.languageCode == 'en' ? 'SO' : 'EN'),
          ),
          IconButton(
            onPressed: () => ref.read(settingsProvider.notifier).toggleTheme(),
            icon: Icon(settings.themeMode == ThemeMode.light ? Icons.dark_mode : Icons.light_mode),
          ),
        ],
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Column(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(18),
                            child: Image.asset(
                              'assets/icon/hubaal_sales_icon.png',
                              width: 68,
                              height: 68,
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            'Hubaal Sales',
                            style: Theme.of(context).textTheme.titleLarge?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: -0.3,
                                ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                    SegmentedButton<bool>(
                      segments: [
                        ButtonSegment<bool>(value: false, label: Text(s.tr('sign_in'))),
                        ButtonSegment<bool>(value: true, label: Text(s.tr('sign_up'))),
                      ],
                      selected: {_isSignUp},
                      onSelectionChanged: _loading
                          ? null
                          : (selection) => _toggleMode(selection.first),
                    ),
                    const SizedBox(height: 20),
                    Text(
                      _isSignUp ? s.tr('create_account') : s.tr('sign_in'),
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _isSignUp ? s.tr('signup_subtitle') : s.tr('login_subtitle'),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 20),
                    if (_error != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.red.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                      ),
                      const SizedBox(height: 16),
                    ],
                    if (_isSignUp) ...[
                      TextField(
                        controller: _businessNameCtrl,
                        decoration: InputDecoration(labelText: s.tr('business_name')),
                        textInputAction: TextInputAction.next,
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _ownerNameCtrl,
                        decoration: InputDecoration(labelText: s.tr('owner_name')),
                        textInputAction: TextInputAction.next,
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _emailCtrl,
                        keyboardType: TextInputType.emailAddress,
                        decoration: InputDecoration(labelText: s.tr('gmail_address')),
                        textInputAction: TextInputAction.next,
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _phoneCtrl,
                        keyboardType: TextInputType.phone,
                        decoration: InputDecoration(labelText: s.tr('phone')),
                        textInputAction: TextInputAction.next,
                      ),
                    ] else ...[
                      TextField(
                        controller: _identifierCtrl,
                        decoration: InputDecoration(labelText: s.tr('login_identifier')),
                        textInputAction: TextInputAction.next,
                      ),
                    ],
                    const SizedBox(height: 14),
                    TextField(
                      controller: _passwordCtrl,
                      obscureText: true,
                      decoration: InputDecoration(labelText: s.tr('password')),
                      textInputAction: _isSignUp ? TextInputAction.next : TextInputAction.done,
                      onSubmitted: _isSignUp ? null : (_) => _submit(s),
                    ),
                    if (_isSignUp) ...[
                      const SizedBox(height: 14),
                      TextField(
                        controller: _confirmPasswordCtrl,
                        obscureText: true,
                        decoration: InputDecoration(labelText: s.tr('confirm_password')),
                        onSubmitted: (_) => _submit(s),
                      ),
                    ],
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _loading ? null : () => _submit(s),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                        backgroundColor: const Color(0xFF059669),
                      ),
                      child: _loading
                          ? const SizedBox(
                              height: 20,
                              width: 20,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : Text(_isSignUp ? s.tr('sign_up') : s.tr('sign_in')),
                    ),
                    const SizedBox(height: 12),
                    TextButton(
                      onPressed: _loading ? null : () => _toggleMode(!_isSignUp),
                      child: Text(_isSignUp ? s.tr('already_have_account') : s.tr('no_account_yet')),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
