# HUBAAL SALES — Flutter Android & iOS Project

Complete Clean Architecture Flutter application backed by Supabase PostgreSQL.

## 1. Supabase Setup
1. Create a new Supabase project.
2. If the project has no application tables yet, run `supabase/all_in_one_setup.sql` in the Supabase SQL Editor. It creates the schema, security policies, and CRUD RPCs.
3. If the project already has the schema, run the applicable migrations: `04_register_business_rpc_fix.sql`, `05_sales_history_controls.sql`, and `06_purchase_expense_controls.sql`. Confirm the SQL Editor is connected to the same Supabase project used by the app.
4. Deploy the Edge Function in `supabase/functions/admin-manage-business/index.ts`:
   ```bash
   supabase functions deploy admin-manage-business
   ```
5. Disable public email signups in **Authentication -> Providers -> Email** so only the Super Admin can create business accounts.

## 2. Build & Run Locally
```bash
flutter create . --platforms=android,ios
flutter pub get
flutter run \
  --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=YOUR_ANON_KEY
```

## 3. Build Android APK (Release)
```bash
flutter build apk --release \
  --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=YOUR_ANON_KEY
```
APK output: `build/app/outputs/flutter-apk/app-release.apk`

## 4. Build iOS IPA (macOS + Xcode)
```bash
flutter build ipa --release \
  --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=YOUR_ANON_KEY
```
