import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'core/theme/app_theme.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/admin_console_screen.dart';
import 'presentation/screens/business_shell_screen.dart';
import 'presentation/screens/login_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://cxxzqdwoeiuasmbvqlsx.supabase.co',
  );
  const supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'sb_publishable_cB1d23tsdx7hPHdi3d_yrg_C1vF0OMO',
  );

  await Supabase.initialize(
    url: supabaseUrl,
    publishableKey: supabaseAnonKey,
  );

  runApp(const ProviderScope(child: HubaalSalesApp()));
}

class HubaalSalesApp extends ConsumerStatefulWidget {
  const HubaalSalesApp({super.key});

  @override
  ConsumerState<HubaalSalesApp> createState() => _HubaalSalesAppState();
}

class _HubaalSalesAppState extends ConsumerState<HubaalSalesApp> {
  bool _restoring = true;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final session = ref.read(supabaseProvider).auth.currentSession;
      if (session != null) {
        final profile = await ref.read(repositoryProvider).getCurrentProfile();
        if (mounted && profile != null) {
          ref.read(currentProfileProvider.notifier).state = profile;
        }
      }
    } catch (_) {
      // Ignore transient errors on startup restore
    } finally {
      if (mounted) setState(() => _restoring = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    final profile = ref.watch(currentProfileProvider);

    return MaterialApp(
      title: 'Hubaal Sales',
      debugShowCheckedModeBanner: false,
      themeMode: settings.themeMode,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      locale: Locale(settings.languageCode),
      supportedLocales: const [Locale('en'), Locale('so')],
      home: _restoring
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : profile == null
              ? const LoginScreen()
              : profile.isSuperAdmin
                  ? const AdminConsoleScreen()
                  : const BusinessShellScreen(),
    );
  }
}
