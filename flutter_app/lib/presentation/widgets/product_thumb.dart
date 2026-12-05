import 'dart:typed_data';
import 'package:flutter/material.dart';

class ProductThumb extends StatelessWidget {
  final String imageUrl;
  final double size;
  final double borderRadius;

  const ProductThumb({
    super.key,
    required this.imageUrl,
    this.size = 44,
    this.borderRadius = 12,
  });

  Uint8List? _decodeDataUri(String url) {
    if (!url.startsWith('data:image/')) return null;
    try {
      return UriData.parse(url).contentAsBytes();
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final trimmed = imageUrl.trim();
    Widget fallback() => Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            color: const Color(0xFF059669).withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(borderRadius),
          ),
          child: Icon(
            Icons.inventory_2_outlined,
            size: size * 0.48,
            color: const Color(0xFF059669),
          ),
        );

    if (trimmed.isEmpty) return fallback();

    final bytes = _decodeDataUri(trimmed);
    if (bytes != null) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(borderRadius),
        child: Image.memory(
          bytes,
          width: size,
          height: size,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => fallback(),
        ),
      );
    }

    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(borderRadius),
        child: Image.network(
          trimmed,
          width: size,
          height: size,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => fallback(),
        ),
      );
    }

    return fallback();
  }
}
