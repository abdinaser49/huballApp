import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Language, ReportResponse } from '../types';
import { formatUSD, t } from '../i18n/translations';

type ReportKind = 'profit_loss' | 'sales' | 'purchases' | 'expenses' | 'inventory';

function getReportTitle(lang: Language, type: ReportKind): string {
  switch (type) {
    case 'sales':
      return t(lang, 'salesReport');
    case 'purchases':
      return t(lang, 'purchaseReport');
    case 'expenses':
      return t(lang, 'expenseReport');
    case 'inventory':
      return t(lang, 'inventoryReport');
    default:
      return t(lang, 'profitLossReport');
  }
}

export function exportReportPdf(
  report: ReportResponse,
  reportKind: ReportKind,
  businessName: string,
  lang: Language
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const title = getReportTitle(lang, reportKind);

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('HUBAAL SALES', 40, 44);

  doc.setFontSize(12);
  doc.setTextColor(71, 85, 105);
  doc.text(`${businessName} — ${title}`, 40, 64);

  doc.setFontSize(9);
  doc.text(
    `${report.range.startDate}  →  ${report.range.endDate}  |  USD ($)`,
    40,
    80
  );

  let head: string[][] = [];
  let body: (string | number)[][] = [];

  if (reportKind === 'profit_loss') {
    head = [['Financial Line Item', 'Amount (USD)']];
    body = [
      [t(lang, 'totalSales'), formatUSD(report.summary.revenue)],
      [t(lang, 'cogs'), formatUSD(report.summary.cogs)],
      [t(lang, 'grossProfit'), formatUSD(report.summary.grossProfit)],
      [t(lang, 'totalExpenses'), formatUSD(report.summary.totalExpenses)],
      [t(lang, 'netProfit'), formatUSD(report.summary.netProfit)],
      [t(lang, 'totalPurchases'), formatUSD(report.summary.totalPurchases)],
      [t(lang, 'remainingStockValue'), formatUSD(report.summary.inventoryValue)],
    ];
  } else if (reportKind === 'sales') {
    head = [[t(lang, 'invoice'), t(lang, 'date'), t(lang, 'customerName'), t(lang, 'revenue'), 'COGS', t(lang, 'grossProfit')]];
    body = report.salesRows.map((r) => [
      r.invoice_number,
      r.sale_date,
      r.customer_name || '-',
      formatUSD(r.total_amount),
      formatUSD(r.total_cogs),
      formatUSD(r.gross_profit),
    ]);
  } else if (reportKind === 'purchases') {
    head = [[t(lang, 'date'), t(lang, 'supplierName'), t(lang, 'paymentStatus'), t(lang, 'amount'), t(lang, 'notes')]];
    body = report.purchaseRows.map((r) => [
      r.purchase_date,
      r.supplier_name,
      r.payment_status,
      formatUSD(r.total_amount),
      r.notes || '-',
    ]);
  } else if (reportKind === 'expenses') {
    head = [[t(lang, 'date'), t(lang, 'category'), t(lang, 'description'), t(lang, 'amount')]];
    body = report.expenseRows.map((r) => [
      r.expense_date,
      t(lang, r.category),
      r.description || '-',
      formatUSD(r.amount),
    ]);
  } else {
    head = [[t(lang, 'productName'), 'SKU', t(lang, 'category'), t(lang, 'quantity'), t(lang, 'purchasePrice'), t(lang, 'sellingPrice'), t(lang, 'stockValue')]];
    body = report.inventoryRows.map((r) => [
      r.name,
      r.sku || '-',
      r.category_name,
      r.quantity,
      formatUSD(r.purchase_price),
      formatUSD(r.selling_price),
      formatUSD(r.stock_value),
    ]);
  }

  autoTable(doc, {
    startY: 98,
    head,
    body,
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 6 },
  });

  doc.save(`hubaal-sales-${reportKind}-${report.range.startDate}.pdf`);
}

export function exportReportExcel(
  report: ReportResponse,
  reportKind: ReportKind,
  businessName: string,
  lang: Language
) {
  let rows: Record<string, string | number>[] = [];

  if (reportKind === 'profit_loss') {
    rows = [
      { Item: t(lang, 'totalSales'), Amount_USD: report.summary.revenue },
      { Item: t(lang, 'cogs'), Amount_USD: report.summary.cogs },
      { Item: t(lang, 'grossProfit'), Amount_USD: report.summary.grossProfit },
      { Item: t(lang, 'totalExpenses'), Amount_USD: report.summary.totalExpenses },
      { Item: t(lang, 'netProfit'), Amount_USD: report.summary.netProfit },
      { Item: t(lang, 'totalPurchases'), Amount_USD: report.summary.totalPurchases },
      { Item: t(lang, 'remainingStockValue'), Amount_USD: report.summary.inventoryValue },
    ];
  } else if (reportKind === 'sales') {
    rows = report.salesRows.map((r) => ({
      Invoice: r.invoice_number,
      Date: r.sale_date,
      Customer: r.customer_name || '-',
      Payment_Method: r.payment_method,
      Revenue_USD: r.total_amount,
      COGS_USD: r.total_cogs,
      Gross_Profit_USD: r.gross_profit,
    }));
  } else if (reportKind === 'purchases') {
    rows = report.purchaseRows.map((r) => ({
      Date: r.purchase_date,
      Supplier: r.supplier_name,
      Payment_Status: r.payment_status,
      Total_Cost_USD: r.total_amount,
      Notes: r.notes || '',
    }));
  } else if (reportKind === 'expenses') {
    rows = report.expenseRows.map((r) => ({
      Date: r.expense_date,
      Category: t(lang, r.category),
      Description: r.description || '',
      Amount_USD: r.amount,
    }));
  } else {
    rows = report.inventoryRows.map((r) => ({
      Product: r.name,
      SKU: r.sku || '',
      Category: r.category_name,
      Quantity: r.quantity,
      Weighted_Cost_USD: r.purchase_price,
      Selling_Price_USD: r.selling_price,
      Inventory_Value_USD: r.stock_value,
    }));
  }

  const worksheet = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: `${businessName} - No rows` }]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, reportKind.toUpperCase());
  XLSX.writeFile(workbook, `hubaal-sales-${reportKind}-${report.range.startDate}.xlsx`);
}
