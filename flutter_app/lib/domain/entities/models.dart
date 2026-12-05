class UserProfile {
  final String id;
  final String? businessId;
  final String username;
  final String fullName;
  final String phone;
  final String role; // super_admin | business_admin | staff
  final bool isActive;
  final String? businessName;

  const UserProfile({
    required this.id,
    this.businessId,
    required this.username,
    required this.fullName,
    this.phone = '',
    required this.role,
    required this.isActive,
    this.businessName,
  });

  bool get isSuperAdmin => role == 'super_admin';
}

class BusinessAccount {
  final String id;
  final String name;
  final String ownerName;
  final String phone;
  final String email;
  final String address;
  final String status; // active | suspended
  final String username;

  const BusinessAccount({
    required this.id,
    required this.name,
    required this.ownerName,
    required this.phone,
    required this.email,
    required this.address,
    required this.status,
    required this.username,
  });

  factory BusinessAccount.fromMap(Map<String, dynamic> m) => BusinessAccount(
        id: m['id'].toString(),
        name: m['name']?.toString() ?? '',
        ownerName: m['owner_name']?.toString() ?? '',
        phone: m['phone']?.toString() ?? '',
        email: m['email']?.toString() ?? '',
        address: m['address']?.toString() ?? '',
        status: m['status']?.toString() ?? 'active',
        username: m['username']?.toString() ?? '',
      );
}

class Product {
  final String id;
  final String name;
  final String sku;
  final String? categoryId;
  final String imageUrl;
  final double purchasePrice;
  final double sellingPrice;
  final double quantity;
  final double lowStockThreshold;

  const Product({
    required this.id,
    required this.name,
    required this.sku,
    this.categoryId,
    this.imageUrl = '',
    required this.purchasePrice,
    required this.sellingPrice,
    required this.quantity,
    required this.lowStockThreshold,
  });

  double get stockValue => quantity * purchasePrice;

  factory Product.fromMap(Map<String, dynamic> m) => Product(
        id: m['id'].toString(),
        name: m['name']?.toString() ?? '',
        sku: m['sku']?.toString() ?? '',
        categoryId: m['category_id']?.toString(),
        imageUrl: m['image_url']?.toString() ?? '',
        purchasePrice: (m['purchase_price'] as num?)?.toDouble() ?? 0,
        sellingPrice: (m['selling_price'] as num?)?.toDouble() ?? 0,
        quantity: (m['quantity'] as num?)?.toDouble() ?? 0,
        lowStockThreshold: (m['low_stock_threshold'] as num?)?.toDouble() ?? 5,
      );
}

class DashboardMetrics {
  final double totalSales;
  final double totalPurchases;
  final double cogs;
  final double totalExpenses;
  final double grossProfit;
  final double netProfit;
  final double remainingStockValue;

  const DashboardMetrics({
    required this.totalSales,
    required this.totalPurchases,
    required this.cogs,
    required this.totalExpenses,
    required this.grossProfit,
    required this.netProfit,
    required this.remainingStockValue,
  });
}

class PaymentMethodOption {
  final String id;
  final String name;
  final String providerType; // cash | mobile_money | bank | credit
  final bool isDefault;

  const PaymentMethodOption({
    required this.id,
    required this.name,
    required this.providerType,
    required this.isDefault,
  });

  factory PaymentMethodOption.fromMap(Map<String, dynamic> m) => PaymentMethodOption(
        id: m['id'].toString(),
        name: m['name']?.toString() ?? '',
        providerType: m['provider_type']?.toString() ?? 'mobile_money',
        isDefault: m['is_default'] == true || m['is_default'] == 1,
      );
}

