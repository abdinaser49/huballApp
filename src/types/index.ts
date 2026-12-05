export type Language = 'en' | 'so';
export type ThemeMode = 'light' | 'dark';

export interface AuthUser {
  profileId: string;
  username: string;
  fullName: string;
  phone?: string;
  role: 'super_admin' | 'business_admin' | 'staff';
  businessId: string | null;
  businessName?: string;
  currency?: string;
}

export interface BusinessRecord {
  id: string;
  name: string;
  owner_name: string;
  phone: string;
  email: string;
  address: string;
  currency: string;
  status: 'active' | 'suspended';
  username: string;
  total_sales: number;
  product_count: number;
  created_at: string;
}

export interface AdminOverview {
  totalBusinesses: number;
  activeBusinesses: number;
  suspendedBusinesses: number;
  totalNetworkSales: number;
  totalNetworkPurchases: number;
  totalProducts: number;
}

export interface Category {
  id: string;
  name: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
}

export interface Product {
  id: string;
  category_id: string | null;
  category_name: string | null;
  name: string;
  sku: string;
  image_url?: string;
  purchase_price: number;
  selling_price: number;
  quantity: number;
  low_stock_threshold: number;
  stock_value: number;
}

export type PaymentProviderType = 'cash' | 'mobile_money' | 'bank' | 'credit';

export interface PaymentMethodOption {
  id: string;
  name: string;
  provider_type: PaymentProviderType;
  is_default: number;
  created_at?: string;
}

export interface PurchaseRecord {
  id: string;
  supplier_name: string;
  purchase_date: string;
  total_amount: number;
  payment_status: 'paid' | 'pending' | 'partial';
  payment_method?: string;
  notes: string;
  items_summary: string;
  created_at: string;
}

export interface SalePaymentRecord {
  id?: string;
  payment_method: string;
  amount: number;
}

export interface SaleRecord {
  id: string;
  invoice_number: string;
  sale_date: string;
  customer_name: string;
  payment_method: string;
  payments?: SalePaymentRecord[];
  total_amount: number;
  total_cogs: number;
  gross_profit: number;
  notes: string;
  items_summary: string;
  created_at: string;
}

export interface SaleItemRecord {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_selling_price: number;
  unit_cost_price: number;
  total_price: number;
  total_cost: number;
  gross_profit: number;
}

export type ExpenseCategory = 'rent' | 'transport' | 'electricity' | 'salaries' | 'other';

export interface ExpenseRecord {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expense_date: string;
  created_at: string;
}

export interface DashboardResponse {
  range: { startDate: string; endDate: string; period: string };
  kpis: {
    totalSales: number;
    totalPurchases: number;
    cogs: number;
    totalExpenses: number;
    grossProfit: number;
    netProfit: number;
    remainingStockValue: number;
    salesCount: number;
    purchasesCount: number;
    expensesCount: number;
    totalProducts: number;
    lowStockCount: number;
  };
  dailySeries: Array<{ date: string; sales: number; cogs: number; grossProfit: number }>;
  lowStockProducts: Array<{
    id: string;
    name: string;
    sku: string;
    quantity: number;
    low_stock_threshold: number;
    purchase_price: number;
    selling_price: number;
  }>;
  recentSales: SaleRecord[];
  expenseBreakdown: Array<{ category: ExpenseCategory; total: number }>;
}

export interface ReportResponse {
  reportType: string;
  period: string;
  range: { startDate: string; endDate: string };
  summary: {
    revenue: number;
    cogs: number;
    grossProfit: number;
    totalPurchases: number;
    totalExpenses: number;
    netProfit: number;
    inventoryValue: number;
  };
  salesRows: Array<{
    invoice_number: string;
    sale_date: string;
    customer_name: string;
    payment_method: string;
    total_amount: number;
    total_cogs: number;
    gross_profit: number;
  }>;
  purchaseRows: Array<{
    purchase_date: string;
    supplier_name: string;
    payment_status: string;
    total_amount: number;
    notes: string;
  }>;
  expenseRows: Array<{
    expense_date: string;
    category: ExpenseCategory;
    description: string;
    amount: number;
  }>;
  inventoryRows: Array<{
    name: string;
    sku: string;
    category_name: string;
    quantity: number;
    purchase_price: number;
    selling_price: number;
    stock_value: number;
  }>;
}

export interface DeliverableFile {
  id: string;
  path: string;
  title: string;
  category: 'sql' | 'flutter' | 'docs';
  language: string;
  content: string;
}
