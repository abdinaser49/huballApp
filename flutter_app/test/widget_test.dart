import 'package:flutter_test/flutter_test.dart';
import 'package:hubaal_sales/core/l10n/app_localizations.dart';
import 'package:hubaal_sales/domain/entities/models.dart';

void main() {
  test('AppStrings provides English and Somali titles', () {
    expect(const AppStrings('en').tr('app_title'), 'HUBAAL SALES');
    expect(const AppStrings('so').tr('app_title'), 'HUBAAL SALES');
  });

  test('Product.fromMap parses imageUrl and stockValue', () {
    final p = Product.fromMap({
      'id': 'p1',
      'name': 'Rice 25kg',
      'sku': 'RC-1',
      'image_url': 'https://example.com/rice.jpg',
      'purchase_price': 20,
      'selling_price': 25,
      'quantity': 4,
      'low_stock_threshold': 5,
    });
    expect(p.imageUrl, 'https://example.com/rice.jpg');
    expect(p.stockValue, 80);
  });
}
