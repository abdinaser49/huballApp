import 'dart:io';
import 'dart:typed_data';
import 'package:excel/excel.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:share_plus/share_plus.dart';

class ExportSection {
  const ExportSection({
    required this.title,
    required this.sheetName,
    required this.headers,
    required this.rows,
  });

  final String title;
  final String sheetName;
  final List<String> headers;
  final List<List<dynamic>> rows;
}

class ExportService {
  static Future<void> exportAndSharePdf({
    required String filename,
    required String title,
    required String businessName,
    required String periodLabel,
    required List<String> headers,
    required List<List<String>> rows,
  }) async {
    final doc = pw.Document();
    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        build: (context) => [
          pw.Text('HUBAAL SALES',
              style:
                  pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 4),
          pw.Text('$businessName — $title'),
          pw.Text(periodLabel,
              style:
                  const pw.TextStyle(fontSize: 10, color: PdfColors.grey700)),
          pw.Divider(),
          pw.SizedBox(height: 8),
          pw.TableHelper.fromTextArray(
            headers: headers,
            data: rows,
            headerStyle: pw.TextStyle(
                fontWeight: pw.FontWeight.bold, color: PdfColors.white),
            headerDecoration:
                const pw.BoxDecoration(color: PdfColor.fromInt(0xFF059669)),
          ),
        ],
      ),
    );

    final bytes = await doc.save();
    await _shareBytes(bytes, filename);
  }

  static Future<void> exportAndShareExcel({
    required String filename,
    required String sheetName,
    required List<String> headers,
    required List<List<dynamic>> rows,
  }) async {
    final excel = Excel.createExcel();
    final sheet = excel[sheetName];
    excel.delete('Sheet1');
    sheet.appendRow(headers.map((h) => TextCellValue(h)).toList());
    for (final row in rows) {
      sheet.appendRow(
        row
            .map((v) => v is num
                ? DoubleCellValue(v.toDouble())
                : TextCellValue(v.toString()))
            .toList(),
      );
    }
    final bytes = Uint8List.fromList(excel.encode()!);
    await _shareBytes(bytes, filename);
  }

  static Future<void> exportFullReportPdf({
    required String filename,
    required String title,
    required String businessName,
    required String periodLabel,
    required List<ExportSection> sections,
  }) async {
    final doc = pw.Document();
    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4.landscape,
        build: (context) => [
          pw.Text('HUBAAL SALES',
              style:
                  pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 4),
          pw.Text('$businessName — $title'),
          pw.Text(periodLabel,
              style:
                  const pw.TextStyle(fontSize: 10, color: PdfColors.grey700)),
          pw.Divider(),
          for (final section in sections) ...[
            pw.SizedBox(height: 10),
            pw.Text(section.title,
                style:
                    pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 5),
            if (section.rows.isEmpty)
              pw.Text('No data')
            else
              pw.TableHelper.fromTextArray(
                headers: section.headers,
                data: section.rows
                    .map((row) => row.map(_formatCell).toList())
                    .toList(),
                headerStyle: pw.TextStyle(
                    fontSize: 8,
                    fontWeight: pw.FontWeight.bold,
                    color: PdfColors.white),
                cellStyle: const pw.TextStyle(fontSize: 7),
                headerDecoration:
                    const pw.BoxDecoration(color: PdfColor.fromInt(0xFF059669)),
              ),
          ],
        ],
      ),
    );

    await _shareBytes(await doc.save(), filename);
  }

  static Future<void> exportFullReportExcel({
    required String filename,
    required List<ExportSection> sections,
  }) async {
    final excel = Excel.createExcel();
    excel.delete('Sheet1');
    for (final section in sections) {
      final sheet = excel[section.sheetName];
      sheet.appendRow(
          section.headers.map((header) => TextCellValue(header)).toList());
      for (final row in section.rows) {
        sheet.appendRow(row.map(_toCellValue).toList());
      }
    }

    final encoded = excel.encode();
    if (encoded == null) {
      throw StateError('Failed to encode the report workbook.');
    }
    await _shareBytes(Uint8List.fromList(encoded), filename);
  }

  static CellValue _toCellValue(dynamic value) {
    if (value is num) return DoubleCellValue(value.toDouble());
    return TextCellValue(value?.toString() ?? '');
  }

  static String _formatCell(dynamic value) {
    if (value is double) return value.toStringAsFixed(2);
    if (value is num) return value.toString();
    return value?.toString() ?? '';
  }

  static Future<void> _shareBytes(Uint8List bytes, String filename) async {
    final dir = await getTemporaryDirectory();
    final file = File('${dir.path}/$filename');
    await file.writeAsBytes(bytes, flush: true);
    await Share.shareXFiles([XFile(file.path)], text: 'HUBAAL SALES Report');
  }
}
