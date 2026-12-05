import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../data/repositories/accounting_repository.dart';
import '../../domain/entities/models.dart';

class AppSettingsState {
  final ThemeMode themeMode;
  final String languageCode; // 'en' or 'so'
  const AppSettingsState({this.themeMode = ThemeMode.light, this.languageCode = 'en'});

  AppSettingsState copyWith({ThemeMode? themeMode, String? languageCode}) => AppSettingsState(
        themeMode: themeMode ?? this.themeMode,
        languageCode: languageCode ?? this.languageCode,
      );
}

class SettingsNotifier extends StateNotifier<AppSettingsState> {
  SettingsNotifier() : super(const AppSettingsState());

  void toggleTheme() {
    state = state.copyWith(
      themeMode: state.themeMode == ThemeMode.light ? ThemeMode.dark : ThemeMode.light,
    );
  }

  void toggleLanguage() {
    state = state.copyWith(languageCode: state.languageCode == 'en' ? 'so' : 'en');
  }
}

final settingsProvider = StateNotifierProvider<SettingsNotifier, AppSettingsState>(
  (ref) => SettingsNotifier(),
);

final supabaseProvider = Provider<SupabaseClient>((ref) => Supabase.instance.client);

final repositoryProvider = Provider<AccountingRepository>(
  (ref) => AccountingRepository(ref.watch(supabaseProvider)),
);

final currentProfileProvider = StateProvider<UserProfile?>((ref) => null);
