import 'package:supabase_flutter/supabase_flutter.dart';
import '../../domain/entities/models.dart';

class BusinessReportData {
  const BusinessReportData({
    required this.sales,
    required this.soldItems,
    required this.stock,
    required this.purchases,
    required this.expenses,
  });

  final List<Map<String, dynamic>> sales;
  final List<Map<String, dynamic>> soldItems;
  final List<Map<String, dynamic>> stock;
  final List<Map<String, dynamic>> purchases;
  final List<Map<String, dynamic>> expenses;
}

class AccountingRepository {
  final SupabaseClient _client;
  AccountingRepository(this._client);

  String normalizePhone(String raw) {
    var cleaned = raw.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (cleaned.isEmpty) return '';
    if (cleaned.startsWith('00')) {
      cleaned = '+${cleaned.substring(2)}';
    } else if (RegExp(r'^0[679]\d{7,8}$').hasMatch(cleaned)) {
      cleaned = '+252${cleaned.substring(1)}';
    } else if (RegExp(r'^[679]\d{7,8}$').hasMatch(cleaned)) {
      cleaned = '+252$cleaned';
    } else if (RegExp(r'^252\d{7,9}$').hasMatch(cleaned)) {
      cleaned = '+$cleaned';
    } else if (RegExp(r'^\d{8,15}$').hasMatch(cleaned)) {
      cleaned = '+$cleaned';
    }
    return RegExp(r'^\+[1-9]\d{6,14}$').hasMatch(cleaned) ? cleaned : '';
  }

  Future<UserProfile?> getCurrentProfile() async {
    final user = _client.auth.currentUser;
    if (user == null) return null;

    final row = await _client
        .from('profiles')
        .select(
            'id, business_id, username, full_name, phone, role, is_active, businesses(name, status)')
        .eq('id', user.id)
        .maybeSingle();

    if (row == null || row['is_active'] != true) return null;
    final biz = row['businesses'] as Map<String, dynamic>?;
    if (row['role'] != 'super_admin' &&
        (biz == null || biz['status'] != 'active')) {
      await _client.auth.signOut();
      throw Exception('Business account is suspended.');
    }

    return UserProfile(
      id: row['id'].toString(),
      businessId: row['business_id']?.toString(),
      username: row['username']?.toString() ?? '',
      fullName: row['full_name']?.toString() ?? '',
      phone: row['phone']?.toString() ?? '',
      role: row['role']?.toString() ?? 'business_admin',
      isActive: row['is_active'] == true,
      businessName: biz?['name']?.toString(),
    );
  }

  Future<UserProfile> updateProfile({
    required String fullName,
    required String phone,
    String? businessName,
    String currentPassword = '',
    String newPassword = '',
  }) async {
    final trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      throw Exception('Full name must be at least 2 characters.');
    }

    final trimmedPhone = phone.trim();
    final normalized = normalizePhone(trimmedPhone);
    final finalPhone = normalized.isNotEmpty ? normalized : trimmedPhone;

    final user = _client.auth.currentUser;
    if (user == null) {
      throw Exception('Authentication required.');
    }

    if (newPassword.isNotEmpty) {
      if (newPassword.length < 6) {
        throw Exception('New password must be at least 6 characters.');
      }
      if (currentPassword.isNotEmpty) {
        final email = user.email;
        final authPhone = user.phone;
        if (email != null && email.isNotEmpty) {
          await _client.auth.signInWithPassword(
            email: email,
            password: currentPassword,
          );
        } else if (authPhone != null && authPhone.isNotEmpty) {
          await _client.auth.signInWithPassword(
            phone: authPhone,
            password: currentPassword,
          );
        }
      }
      await _client.auth.updateUser(UserAttributes(password: newPassword));
    }

    final trimmedBiz = businessName?.trim() ?? '';
    await _client.rpc('update_my_profile', params: {
      'p_full_name': trimmedName,
      'p_phone': finalPhone,
      'p_business_name': trimmedBiz.isEmpty ? null : trimmedBiz,
    });

    try {
      await _client.auth.updateUser(
        UserAttributes(data: {'full_name': trimmedName, 'phone': finalPhone}),
      );
    } catch (_) {
      // Non-critical auth metadata sync
    }

    final updated = await getCurrentProfile();
    if (updated == null) {
      throw Exception('Profile updated, but could not be reloaded.');
    }
    return updated;
  }

  Future<void> resetBusinessData({required String businessId}) async {
    try {
      await _client.rpc('reset_business_data');
    } on PostgrestException catch (e) {
      if (e.code != 'PGRST202') rethrow;
      const tables = [
        'sale_payments',
        'sale_items',
        'sales',
        'purchase_items',
        'purchases',
        'expenses',
        'products',
        'suppliers',
        'categories',
      ];
      for (final table in tables) {
        await _client.from(table).delete().eq('business_id', businessId);
      }
      await _client.from('categories').upsert(
        {'business_id': businessId, 'name': 'General'},
        onConflict: 'business_id,name',
      );
    }
  }

  Future<UserProfile> signInWithIdentifier({
    required String identifier,
    required String password,
  }) async {
    final trimmed = identifier.trim();
    final phone = normalizePhone(trimmed);
    var signedIn = false;

    if (phone.isNotEmpty && !trimmed.contains('@')) {
      try {
        await _client.auth.signInWithPassword(phone: phone, password: password);
        signedIn = true;
      } catch (_) {
        // Fallback to username/email sign-in
      }
    }

    if (!signedIn) {
      final lower = trimmed.toLowerCase();
      final email = lower.contains('@') ? lower : '$lower@hubaal.local';
      await _client.auth.signInWithPassword(email: email, password: password);
    }

    final profile = await getCurrentProfile();
    if (profile == null) {
      throw Exception('Account profile not found or inactive.');
    }
    return profile;
  }

  Future<UserProfile> signUpBusiness({
    required String businessName,
    required String ownerName,
    String phone = '',
    String email = '',
    String username = '',
    required String password,
  }) async {
    final rawEmail = email.trim().toLowerCase();
    final rawUsername = username.trim().toLowerCase();
    final derivedUsername = rawUsername.isNotEmpty
        ? rawUsername
        : rawEmail.split('@').first.replaceAll(RegExp(r'[^a-z0-9_.-]'), '');
    final authEmail = rawEmail.isNotEmpty
        ? rawEmail
        : (derivedUsername.contains('@')
            ? derivedUsername
            : '$derivedUsername@hubaal.local');

    final authRes = await _client.auth.signUp(
      email: authEmail,
      password: password,
      data: {
        'username': derivedUsername.isEmpty ? 'user' : derivedUsername,
        'full_name': ownerName.trim(),
      },
    );

    if (authRes.user == null) {
      throw Exception('Failed to create authentication account.');
    }

    if (authRes.session == null) {
      await _client.auth
          .signInWithPassword(email: authEmail, password: password);
    }

    final normalizedPhone = normalizePhone(phone);
    await _client.rpc('register_business', params: {
      'p_business_name': businessName.trim(),
      'p_owner_name': ownerName.trim(),
      'p_phone': normalizedPhone.isNotEmpty ? normalizedPhone : phone.trim(),
      'p_username': derivedUsername.isEmpty ? 'user' : derivedUsername,
      'p_email': rawEmail,
    });

    final profile = await getCurrentProfile();
    if (profile == null) {
      throw Exception('Business profile created, but could not be loaded.');
    }
    return profile;
  }

  Future<void> signInWithGoogle() async {
    await _client.auth.signInWithOAuth(OAuthProvider.google);
  }

  Future<UserProfile> completeOAuthBusinessSetup({
    required String businessName,
    required String ownerName,
    String phone = '',
  }) async {
    final user = _client.auth.currentUser;
    if (user == null) {
      throw Exception('Google session expired. Please sign in again.');
    }
    final email = (user.email ?? '').toLowerCase();
    final derived =
        email.split('@').first.replaceAll(RegExp(r'[^a-z0-9_.-]'), '');
    final normalizedPhone = normalizePhone(phone);

    await _client.rpc('register_business', params: {
      'p_business_name': businessName.trim(),
      'p_owner_name': ownerName.trim(),
      'p_phone': normalizedPhone.isNotEmpty ? normalizedPhone : phone.trim(),
      'p_username': derived.isEmpty ? 'user' : derived,
      'p_email': email,
    });

    final profile = await getCurrentProfile();
    if (profile == null) {
      throw Exception('Business profile created, but could not be loaded.');
    }
    return profile;
  }

  Future<DashboardMetrics> getDashboardMetrics({
    required String businessId,
    required String startDate,
    required String endDate,
  }) async {
    final rows = await Future.wait<dynamic>([
      _client
          .from('sales')
          .select('total_amount, total_cogs')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .gte('sale_date', startDate)
          .lte('sale_date', endDate),
      _client
          .from('purchases')
          .select('total_amount')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .gte('purchase_date', startDate)
          .lte('purchase_date', endDate),
      _client
          .from('expenses')
          .select('amount')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .gte('expense_date', startDate)
          .lte('expense_date', endDate),
      _client
          .from('products')
          .select('quantity, purchase_price')
          .eq('business_id', businessId),
    ]);
    final salesRows = rows[0];
    final purchaseRows = rows[1];
    final expenseRows = rows[2];
    final productRows = rows[3];

    double totalSales = 0,
        cogs = 0,
        totalPurchases = 0,
        totalExpenses = 0,
        stockVal = 0;
    for (final r in salesRows as List) {
      totalSales += (r['total_amount'] as num).toDouble();
      cogs += (r['total_cogs'] as num).toDouble();
    }
    for (final r in purchaseRows as List) {
      totalPurchases += (r['total_amount'] as num).toDouble();
    }
    for (final r in expenseRows as List) {
      totalExpenses += (r['amount'] as num).toDouble();
    }
    for (final r in productRows as List) {
      stockVal += (r['quantity'] as num).toDouble() *
          (r['purchase_price'] as num).toDouble();
    }

    final grossProfit = totalSales - cogs;
    final netProfit = grossProfit - totalExpenses;

    return DashboardMetrics(
      totalSales: totalSales,
      totalPurchases: totalPurchases,
      cogs: cogs,
      totalExpenses: totalExpenses,
      grossProfit: grossProfit,
      netProfit: netProfit,
      remainingStockValue: stockVal,
    );
  }

  Future<List<Product>> getProducts({
    required String businessId,
    String search = '',
    int page = 0,
    int pageSize = 25,
    bool includeImages = true,
  }) async {
    Future<List<Product>> runQuery(String columns) async {
      var q = _client
          .from('products')
          .select(columns)
          .eq('business_id', businessId);
      if (search.trim().isNotEmpty) {
        q = q.ilike('name', '%${search.trim()}%');
      }
      final from = page * pageSize;
      final rows = await q.order('name').range(from, from + pageSize - 1);
      return (rows as List)
          .map((e) => Product.fromMap(e as Map<String, dynamic>))
          .toList();
    }

    const baseColumns =
        'id, name, sku, category_id, purchase_price, selling_price, quantity, low_stock_threshold';
    try {
      return await runQuery(
        includeImages
            ? 'id, name, sku, category_id, image_url, purchase_price, selling_price, quantity, low_stock_threshold'
            : baseColumns,
      );
    } on PostgrestException catch (e) {
      if (includeImages && e.message.contains('image_url')) {
        return await runQuery(baseColumns);
      }
      rethrow;
    }
  }

  Future<void> saveProduct({
    String? id,
    required String businessId,
    required String name,
    required String sku,
    String imageUrl = '',
    required double purchasePrice,
    required double sellingPrice,
    required double quantity,
  }) async {
    final trimmedImage = imageUrl.trim();
    if (id == null) {
      final payload = <String, dynamic>{
        'business_id': businessId,
        'name': name,
        'sku': sku,
        'purchase_price': purchasePrice,
        'selling_price': sellingPrice,
        'quantity': quantity,
      };
      if (trimmedImage.isNotEmpty) {
        payload['image_url'] = trimmedImage;
      }
      await _client.from('products').insert(payload);
    } else {
      final payload = <String, dynamic>{
        'name': name,
        'sku': sku,
        'purchase_price': purchasePrice,
        'selling_price': sellingPrice,
        'quantity': quantity,
      };
      if (trimmedImage.isNotEmpty) {
        payload['image_url'] = trimmedImage;
      }
      try {
        await _client
            .from('products')
            .update({...payload, 'image_url': trimmedImage})
            .eq('id', id)
            .eq('business_id', businessId);
      } on PostgrestException catch (e) {
        if (trimmedImage.isEmpty && e.message.contains('image_url')) {
          await _client
              .from('products')
              .update(payload)
              .eq('id', id)
              .eq('business_id', businessId);
        } else {
          rethrow;
        }
      }
    }
  }

  Future<void> deleteProduct(
      {required String id, required String businessId}) async {
    await _client
        .from('products')
        .delete()
        .eq('id', id)
        .eq('business_id', businessId);
  }

  Future<List<PaymentMethodOption>> getPaymentMethods(
      {required String businessId}) async {
    final rows = await _client
        .from('payment_methods')
        .select('id, name, provider_type, is_default')
        .eq('business_id', businessId)
        .order('is_default', ascending: false)
        .order('created_at', ascending: true);

    final list = (rows as List)
        .map((e) => PaymentMethodOption.fromMap(e as Map<String, dynamic>))
        .toList();
    if (list.isEmpty) {
      await _client.rpc('seed_somali_payment_methods',
          params: {'p_business_id': businessId});
      final seeded = await _client
          .from('payment_methods')
          .select('id, name, provider_type, is_default')
          .eq('business_id', businessId)
          .order('is_default', ascending: false);
      return (seeded as List)
          .map((e) => PaymentMethodOption.fromMap(e as Map<String, dynamic>))
          .toList();
    }
    return list;
  }

  Future<PaymentMethodOption> addPaymentMethod({
    required String businessId,
    required String name,
    required String providerType,
  }) async {
    final row = await _client
        .from('payment_methods')
        .insert({
          'business_id': businessId,
          'name': name.trim(),
          'provider_type': providerType,
          'is_default': false,
        })
        .select('id, name, provider_type, is_default')
        .single();
    return PaymentMethodOption.fromMap(row);
  }

  Future<void> deletePaymentMethod(
      {required String id, required String businessId}) async {
    await _client
        .from('payment_methods')
        .delete()
        .eq('id', id)
        .eq('business_id', businessId);
  }

  Future<void> updatePaymentMethod({
    required String id,
    required String businessId,
    required String name,
    required String providerType,
  }) async {
    await _client
        .from('payment_methods')
        .update({'name': name.trim(), 'provider_type': providerType})
        .eq('id', id)
        .eq('business_id', businessId);
  }

  Future<List<Map<String, dynamic>>> getSuppliers(
      {required String businessId}) async {
    final rows = await _client
        .from('suppliers')
        .select('id, name, phone, email, address')
        .eq('business_id', businessId)
        .order('name');
    return List<Map<String, dynamic>>.from(rows as List);
  }

  Future<void> saveSupplier({
    String? id,
    required String businessId,
    required String name,
    required String phone,
    required String email,
    required String address,
  }) async {
    final payload = {
      'name': name.trim(),
      'phone': phone.trim(),
      'email': email.trim(),
      'address': address.trim(),
    };
    if (id == null) {
      await _client.from('suppliers').insert({
        ...payload,
        'business_id': businessId,
      });
    } else {
      await _client
          .from('suppliers')
          .update(payload)
          .eq('id', id)
          .eq('business_id', businessId);
    }
  }

  Future<void> deleteSupplier({
    required String id,
    required String businessId,
  }) async {
    await _client
        .from('suppliers')
        .delete()
        .eq('id', id)
        .eq('business_id', businessId);
  }

  Future<void> recordPurchase({
    required String supplierName,
    required String purchaseDate,
    required String paymentStatus,
    required List<Map<String, dynamic>> items,
    String paymentMethod = 'Kaash (Cash)',
    String notes = '',
  }) async {
    await _client.rpc('record_purchase', params: {
      'p_supplier_name': supplierName,
      'p_purchase_date': purchaseDate,
      'p_payment_status': paymentStatus,
      'p_notes': notes,
      'p_items': items,
      'p_payment_method': paymentMethod,
    });
  }

  Future<List<Map<String, dynamic>>> getPurchases({
    required String businessId,
    int page = 0,
  }) async {
    final rows = await _client
        .from('purchases')
        .select(
            'id, supplier_name, purchase_date, payment_status, payment_method, total_amount, notes, status')
        .eq('business_id', businessId)
        .order('purchase_date', ascending: false)
        .order('created_at', ascending: false)
        .range(page * 25, page * 25 + 24);
    return List<Map<String, dynamic>>.from(rows as List);
  }

  Future<List<Map<String, dynamic>>> getPurchaseItems({
    required String purchaseId,
    required String businessId,
  }) async {
    final rows = await _client
        .from('purchase_items')
        .select('product_id, product_name, quantity, unit_purchase_price')
        .eq('purchase_id', purchaseId)
        .eq('business_id', businessId)
        .order('created_at');
    return List<Map<String, dynamic>>.from(rows as List);
  }

  Future<void> editPurchase({
    required String purchaseId,
    required String supplierName,
    required String purchaseDate,
    required String paymentStatus,
    required String paymentMethod,
    required String notes,
    required List<Map<String, dynamic>> items,
  }) async {
    await _client.rpc('edit_purchase', params: {
      'p_purchase_id': purchaseId,
      'p_supplier_name': supplierName,
      'p_purchase_date': purchaseDate,
      'p_payment_status': paymentStatus,
      'p_payment_method': paymentMethod,
      'p_notes': notes,
      'p_items': items,
    });
  }

  Future<void> voidPurchase({required String purchaseId}) async {
    await _client.rpc('void_purchase', params: {'p_purchase_id': purchaseId});
  }

  Future<bool> _rpcWithPhoneFallback({
    required String withPhoneRpc,
    required String baseRpc,
    required Map<String, dynamic> baseParams,
    required String customerPhone,
  }) async {
    final paramsWithPhone = {
      ...baseParams,
      'p_customer_phone': customerPhone,
    };
    try {
      await _client.rpc(withPhoneRpc, params: paramsWithPhone);
      return true;
    } on PostgrestException catch (e) {
      if (e.code != 'PGRST202') rethrow;
      try {
        await _client.rpc(baseRpc, params: baseParams);
        return false;
      } on PostgrestException catch (fallbackError) {
        if (fallbackError.code != 'PGRST203' &&
            fallbackError.code != 'PGRST202') {
          rethrow;
        }
        // Handle databases where an overloaded *_with_phone signature still lives under baseRpc.
        await _client.rpc(baseRpc, params: paramsWithPhone);
        return true;
      }
    }
  }

  Future<bool> recordSale({
    required String saleDate,
    required String customerName,
    required String customerPhone,
    required String paymentMethod,
    required List<Map<String, dynamic>> items,
    String notes = '',
  }) {
    return _rpcWithPhoneFallback(
      withPhoneRpc: 'record_sale_with_phone',
      baseRpc: 'record_sale',
      customerPhone: customerPhone,
      baseParams: {
        'p_sale_date': saleDate,
        'p_customer_name': customerName,
        'p_payment_method': paymentMethod,
        'p_notes': notes,
        'p_items': items,
      },
    );
  }

  Future<List<Map<String, dynamic>>> getSales(
      {required String businessId, int page = 0}) async {
    Future<List<Map<String, dynamic>>> query(String columns) async {
      final rows = await _client
          .from('sales')
          .select(columns)
          .eq('business_id', businessId)
          .order('sale_date', ascending: false)
          .order('created_at', ascending: false)
          .range(page * 25, page * 25 + 24);
      return List<Map<String, dynamic>>.from(rows as List);
    }

    try {
      return await query(
          'id, invoice_number, sale_date, customer_name, customer_phone, payment_method, total_amount, total_cogs, gross_profit, notes, status');
    } on PostgrestException catch (e) {
      if (!e.message.toLowerCase().contains('customer_phone')) rethrow;
      final rows = await query(
          'id, invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit, notes, status');
      return rows
          .map((row) => {...row, 'customer_phone': ''})
          .toList(growable: false);
    }
  }

  Future<List<Map<String, dynamic>>> getSaleItems({
    required String saleId,
    required String businessId,
  }) async {
    final rows = await _client
        .from('sale_items')
        .select(
            'product_id, product_name, quantity, unit_selling_price, unit_cost_price')
        .eq('sale_id', saleId)
        .eq('business_id', businessId)
        .order('created_at');
    return List<Map<String, dynamic>>.from(rows as List);
  }

  Future<bool> editSale({
    required String saleId,
    required String saleDate,
    required String customerName,
    required String customerPhone,
    required String paymentMethod,
    required String notes,
    required List<Map<String, dynamic>> items,
  }) {
    return _rpcWithPhoneFallback(
      withPhoneRpc: 'edit_sale_with_phone',
      baseRpc: 'edit_sale',
      customerPhone: customerPhone,
      baseParams: {
        'p_sale_id': saleId,
        'p_sale_date': saleDate,
        'p_customer_name': customerName,
        'p_payment_method': paymentMethod,
        'p_notes': notes,
        'p_items': items,
      },
    );
  }

  Future<void> voidSale({required String saleId}) async {
    await _client.rpc('void_sale', params: {'p_sale_id': saleId});
  }

  Future<List<Map<String, dynamic>>> getExpenses(
      {required String businessId, int page = 0}) async {
    final rows = await _client
        .from('expenses')
        .select('*')
        .eq('business_id', businessId)
        .order('expense_date', ascending: false)
        .order('created_at', ascending: false)
        .range(page * 25, page * 25 + 24);
    return List<Map<String, dynamic>>.from(rows as List);
  }

  Future<BusinessReportData> getFullBusinessReport(
      {required String businessId}) async {
    const pageSize = 500;

    Future<List<Map<String, dynamic>>> fetchAll(
      Future<dynamic> Function(int from, int to) loadPage,
    ) async {
      final result = <Map<String, dynamic>>[];
      var from = 0;
      while (true) {
        final rows = List<Map<String, dynamic>>.from(
            await loadPage(from, from + pageSize - 1) as List);
        result.addAll(rows);
        if (rows.length < pageSize) return result;
        from += pageSize;
      }
    }

    final results = await Future.wait<List<Map<String, dynamic>>>([
      fetchAll((from, to) => _client
          .from('sales')
          .select(
              'invoice_number, sale_date, customer_name, payment_method, total_amount, total_cogs, gross_profit')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .order('sale_date')
          .order('created_at')
          .range(from, to)),
      fetchAll((from, to) => _client
          .from('sale_items')
          .select(
            'product_name, quantity, unit_selling_price, unit_cost_price, total_price, total_cost, gross_profit, sales!inner(invoice_number, sale_date, customer_name, payment_method, status)',
          )
          .eq('business_id', businessId)
          .eq('sales.status', 'confirmed')
          .order('created_at')
          .range(from, to)),
      fetchAll((from, to) => _client
          .from('products')
          .select(
              'name, sku, quantity, purchase_price, selling_price, low_stock_threshold')
          .eq('business_id', businessId)
          .order('name')
          .range(from, to)),
      fetchAll((from, to) => _client
          .from('purchases')
          .select(
              'supplier_name, purchase_date, payment_status, payment_method, total_amount, notes')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .order('purchase_date')
          .order('created_at')
          .range(from, to)),
      fetchAll((from, to) => _client
          .from('expenses')
          .select('category, description, amount, expense_date')
          .eq('business_id', businessId)
          .eq('status', 'confirmed')
          .order('expense_date')
          .order('created_at')
          .range(from, to)),
    ]);

    return BusinessReportData(
      sales: results[0],
      soldItems: results[1],
      stock: results[2],
      purchases: results[3],
      expenses: results[4],
    );
  }

  Future<void> addExpense({
    required String businessId,
    required String category,
    required String description,
    required double amount,
    required String expenseDate,
  }) async {
    await _client.from('expenses').insert({
      'business_id': businessId,
      'category': category,
      'description': description,
      'amount': amount,
      'expense_date': expenseDate,
    });
  }

  Future<void> editExpense({
    required String expenseId,
    required String category,
    required String description,
    required double amount,
    required String expenseDate,
  }) async {
    await _client.rpc('edit_expense', params: {
      'p_expense_id': expenseId,
      'p_category': category,
      'p_description': description,
      'p_amount': amount,
      'p_expense_date': expenseDate,
    });
  }

  Future<void> voidExpense({required String expenseId}) async {
    await _client.rpc('void_expense', params: {'p_expense_id': expenseId});
  }

  // Super Admin Edge Function wrapper (keeps Service Role key strictly server-side)
  Future<void> adminManageBusiness(Map<String, dynamic> body) async {
    final res =
        await _client.functions.invoke('admin-manage-business', body: body);
    if (res.status >= 400) {
      throw Exception(res.data?['error'] ?? 'Admin operation failed');
    }
  }

  Future<List<BusinessAccount>> getBusinesses() async {
    final rows = await _client
        .from('businesses')
        .select('*, profiles(username)')
        .order('created_at', ascending: false);

    return (rows as List).map((raw) {
      final m = Map<String, dynamic>.from(raw as Map);
      final profiles = m['profiles'] as List?;
      m['username'] = (profiles != null && profiles.isNotEmpty)
          ? profiles.first['username']
          : '';
      return BusinessAccount.fromMap(m);
    }).toList();
  }
}
