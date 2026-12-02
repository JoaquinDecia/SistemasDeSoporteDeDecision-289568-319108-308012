type WarehouseStock = { warehouseId: string; onHand: number; reserved: number };
type StockDeduction = { warehouseId: string; quantity: number };
type ChargedItem = { unitPrice: string; quantity: number };

export function planStockDeduction(_stock: WarehouseStock[], _quantity: number): StockDeduction[] {
  return [];
}

export function calculateTotals(_items: ChargedItem[]): { subtotals: string[]; total: string } {
  return { subtotals: [], total: "0.00" };
}
