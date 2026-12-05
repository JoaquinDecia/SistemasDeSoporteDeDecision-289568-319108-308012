import { DomainError } from "@/shared/domain/domain-error";
import { calculateTotals, requireAvailability, requireQuantity } from "./checkout";

export type CartLine = Readonly<{
  productId: string;
  name: string;
  unitPrice: string;
  quantity: number;
}>;

type ProductToAdd = Omit<CartLine, "quantity">;

export class ShoppingCart {
  private readonly lines: Map<string, CartLine>;

  constructor(items: readonly CartLine[]) {
    this.lines = new Map(items.map((item) => [item.productId, item]));
  }

  get items(): readonly CartLine[] {
    return Array.from(this.lines.values());
  }

  get total(): string {
    return calculateTotals(this.items).total;
  }

  add(product: ProductToAdd, quantity: number, available: number): number {
    requireQuantity(quantity);
    const nextQuantity = (this.lines.get(product.productId)?.quantity ?? 0) + quantity;
    this.writeLine(product, nextQuantity, available);
    return nextQuantity;
  }

  setQuantity(productId: string, quantity: number, available: number): void {
    const product = this.lines.get(productId);
    if (!product) throw new DomainError("PRODUCTO_FUERA_DEL_CARRITO", "El producto no está en el carrito.");
    this.writeLine(product, quantity, available);
  }

  remove(productId: string): void {
    this.lines.delete(productId);
  }

  private writeLine(product: ProductToAdd, quantity: number, available: number): void {
    requireQuantity(quantity);
    requireAvailability(quantity, available);
    this.lines.set(product.productId, { ...product, quantity });
  }
}
