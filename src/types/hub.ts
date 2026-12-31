import { AppRole, Division } from './shift';

export type ModuleKey =
  | 'jadwal'
  | 'stok_bar'
  | 'stok_kitchen'
  | 'koreksi_approval'
  | 'gudang_belanja'
  | 'kelola_akses'
  | 'menu_rekap';

export type RolePermissionMatrix = Record<AppRole, Record<ModuleKey, boolean>>;

export type InventoryScope = 'warehouse' | 'bar' | 'kitchen';

export type StockLevel = 'central' | 'prep' | 'use';

export type PeriodStatus = 'open' | 'closed';

export interface InventoryPeriod {
  id: string;
  division: Division;
  name: string;
  startDate: string; // YYYY-MM-DD (WIB)
  endDate?: string;  // YYYY-MM-DD when closed
  status: PeriodStatus;
  closedBy?: string;
  closedAt?: string;
}

export interface InventoryItem {
  id: string;
  code: string; // e.g. B0001, K0001, BAR-CEN-01
  name: string;
  scope: InventoryScope;
  stockLevel: StockLevel | null; // null when scope === 'warehouse'
  category: string; // Bar, Kitchen, Syrup, Powder, Dairy, Prep, etc.
  unit: string; // pack, botol, kaleng, pcs, gr, ml, karton, pres, sak, pail
  unitPrice: number;
  containerName?: string;
  containerTareWeight?: number; // gram/ml berat botol/wadah untuk level 'use'
  minStock: number; // batas minimum per barang
  warehouseItemId?: string; // pemetaan barang gudang -> Central Bar/Kitchen
  ownerDivision?: Division | null; // penanda divisi untuk barang gudang (null = belum ditentukan Admin)
  isActive: boolean;
}

export type InventoryTxType = 'opening' | 'in' | 'out' | 'waste' | 'correction';

export type ApprovalStatus = 'approved' | 'pending' | 'rejected';

export interface InventoryTransaction {
  id: string;
  periodId: string;
  division: Division;
  itemId: string;
  txType: InventoryTxType;
  /** Positive magnitude for opening/in/out/waste; signed (+/-) for correction */
  quantity: number;
  /** Berat kotor (isi + wadah) khusus input fisik/keluar level 'use' */
  grossWeight?: number;
  /** Berat wadah/botol yang dipakai saat pencatatan */
  tareWeight?: number;
  reason?: string;
  allowNegativeConfirmed?: boolean;
  sourceTransferId?: string;
  recordedAt: string; // ISO string
  recordedDate: string; // YYYY-MM-DD (WIB)
  recordedTime: string; // HH:mm (WIB)
  recordedBy: string; // Staff shortName / fullName
  recordedById: string;
  approvalStatus: ApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
}

export interface StockOpnameCount {
  id: string;
  periodId: string;
  division: Division;
  itemId: string;
  grossWeight?: number; // berat kotor timbangan (untuk Use)
  tareWeight?: number;  // berat botol
  physicalQty: number;  // sisa bersih fisik
  systemQtySnapshot: number;
  varianceQty: number;  // physicalQty - systemQtySnapshot
  countedBy: string;
  countedById: string;
  countedAt: string;
  countedDate: string;
  notes?: string;
}

export type TransferStatus = 'menunggu_diterima' | 'diterima' | 'ditolak';

export interface WarehouseTransaction {
  id: string;
  warehouseItemId: string;
  txType: 'in' | 'out' | 'correction';
  quantity: number; // signed for correction, positive for in/out
  destinationLabel?: string; // e.g. 'Central Bar', 'Central Kitchen'
  targetDivision?: Division;
  targetItemId?: string;
  reason?: string;
  recordedAt: string;
  recordedDate: string;
  recordedTime: string;
  recordedBy: string;
  recordedById: string;
}

export interface WarehouseTransfer {
  id: string;
  warehouseTxId: string;
  warehouseItemId: string;
  targetItemId: string;
  targetDivision: Division;
  quantity: number;
  unit: string;
  issuedBy: string;
  issuedAt: string;
  issuedDate: string;
  status: TransferStatus;
  receivedBy?: string;
  receivedAt?: string;
  notes?: string;
}

export type ShoppingStatus = 'perlu_dibeli' | 'dipesan' | 'diterima';

export interface ShoppingListItem {
  id: string;
  warehouseItemId: string;
  division?: Division | null;
  itemName: string;
  itemCode: string;
  category: string;
  unit: string;
  suggestedQty: number;
  orderedQty: number;
  status: ShoppingStatus;
  requestedBy: string;
  updatedBy: string;
  updatedAt: string;
  notes?: string;
}

export interface StockSummaryRow {
  item: InventoryItem;
  openingBalance: number;
  inQty: number;
  outQty: number;
  wasteQty: number;
  correctionQty: number;
  systemStock: number;
  latestPhysicalQty: number | null;
  latestCountAt: string | null;
  varianceQty: number | null; // physical - system
  stockValue: number;
  isLowStock: boolean;
}

export interface WarehouseSummaryRow {
  item: InventoryItem;
  inQty: number;
  outQty: number;
  correctionQty: number;
  currentStock: number;
  isLowStock: boolean;
  pendingInboundToCentral: number;
}

export type ExcelInventoryIssueType =
  | 'duplicate_item'
  | 'unit_mismatch'
  | 'code_mismatch'
  | 'cell_error'
  | 'negative_stock'
  | 'anomalous_date'
  | 'header_mismatch'
  | 'empty_slot';

export interface ExcelInventoryIssue {
  id: string;
  sheetName: string;
  rowNumber: number;
  itemName: string;
  type: ExcelInventoryIssueType;
  rawValue: string;
  message: string;
}

export interface ParsedStockOpnamePreview {
  division: Division;
  fileName: string;
  periodLabel: string;
  items: Array<{
    name: string;
    stockLevel: StockLevel;
    category: string;
    unit: string;
    unitPrice: number;
    tareWeight: number;
    openingBalance: number;
    excelIn: number;
    excelOut: number;
    excelWaste: number;
    excelEnding: number;
    computedEnding: number;
  }>;
  transactions: Array<{
    itemName: string;
    stockLevel: StockLevel;
    txType: InventoryTxType;
    quantity: number;
    grossWeight?: number;
    tareWeight?: number;
    recordedDate: string;
    recordedBy: string;
    reason?: string;
  }>;
  issues: ExcelInventoryIssue[];
}

export interface ParsedPurchaseStorePreview {
  fileName: string;
  items: Array<{
    code: string;
    name: string;
    category: string;
    unit: string;
    excelIn: number;
    excelOut: number;
    excelBalance: number;
    computedBalance: number;
  }>;
  transactions: Array<{
    itemCode: string;
    itemName: string;
    txType: 'in' | 'out';
    quantity: number;
    unit: string;
    category: string;
    recordedDate: string;
    recordedBy: string;
  }>;
  issues: ExcelInventoryIssue[];
}


export interface KitchenMenuItem {
  id: string;
  sku: string;
  name: string;
  category: 'FOOD';
  isActive: boolean;
}

export interface MajooSalesEntry {
  id: string;
  division: 'kitchen';
  saleDate: string; // YYYY-MM-DD
  sku: string;
  menuName: string;
  qtySold: number;
  isSample: boolean;
  sourceFile?: string;
  uploadedBy: string;
  createdAt: string;
}

export interface MajooColumnMapping {
  dateCol: string;
  skuCol: string;
  nameCol: string;
  qtyCol: string;
}
