import { DomainError } from "@/shared/domain/domain-error";

type WarehouseStock = { warehouseId: string; onHand: number; reserved: number };
type StockDeduction = { warehouseId: string; quantity: number };
type ChargedItem = { unitPrice: string; quantity: number };
type OrderLine = ChargedItem & { productId: string };
type ProductStock = WarehouseStock & { productId: string };

export type OrdenConfirmada = Readonly<{
  type: "OrdenConfirmada";
  orderId: string;
  cartId: string;
  deductions: readonly Readonly<StockDeduction & { productId: string }>[];
}>;

export class Order {
  readonly total: string;
  readonly subtotals: readonly string[];
  private readonly deductions: OrdenConfirmada["deductions"];

  constructor(
    private readonly cartId: string,
    items: readonly OrderLine[],
    stock: readonly ProductStock[],
  ) {
    this.deductions = items.flatMap(({ productId, quantity }) => {
      const warehouseStock = stock.filter((row) => row.productId === productId);
      return planStockDeduction(warehouseStock, quantity).map((deduction) => ({ ...deduction, productId }));
    });
    const { total, subtotals } = calculateTotals(items);
    this.total = total;
    this.subtotals = subtotals;
  }

  confirm(orderId: string): OrdenConfirmada {
    return { type: "OrdenConfirmada", orderId, cartId: this.cartId, deductions: this.deductions };
  }
}

export function requireQuantity(quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new DomainError("CANTIDAD_INVALIDA", "Indicá una cantidad entera mayor a cero.");
  }
}

export function requireAvailability(quantity: number, available: number) {
  if (quantity > available) {
    throw new DomainError("STOCK_INSUFICIENTE", "No hay stock suficiente para completar la compra.");
  }
}

export function planStockDeduction(stock: WarehouseStock[], quantity: number): StockDeduction[] {
  requireQuantity(quantity);
  let remaining = quantity;
  const deductions: StockDeduction[] = [];
  for (const warehouse of stock) {
    const units = Math.min(remaining, warehouse.onHand - warehouse.reserved);
    if (units > 0) deductions.push({ warehouseId: warehouse.warehouseId, quantity: units });
    remaining -= units;
    if (remaining === 0) break;
  }
  requireAvailability(remaining, 0);
  return deductions;
}

export function calculateTotals(items: readonly ChargedItem[]): { subtotals: string[]; total: string } {
  const cents = items.map(({ unitPrice, quantity }) => BigInt(unitPrice.replace(".", "")) * BigInt(quantity));
  return {
    subtotals: cents.map(formatCents),
    total: formatCents(cents.reduce((sum, value) => sum + value, BigInt(0))),
  };
}

export function formatOrderNumber(number: number) {
  return `ORD-${String(number).padStart(6, "0")}`;
}

function formatCents(cents: bigint) {
  return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
}
