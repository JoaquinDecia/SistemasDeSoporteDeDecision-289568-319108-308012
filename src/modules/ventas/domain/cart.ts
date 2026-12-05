export type CartLine = {
  productId: string;
  name: string;
  unitPrice: string;
  quantity: number;
};

type ProductToAdd = Omit<CartLine, "quantity">;

export class ShoppingCart {
  constructor(public readonly items: readonly CartLine[]) {}

  get total(): string {
    return "0.00";
  }

  add(_product: ProductToAdd, _quantity: number, _available: number): number {
    return 0;
  }

  setQuantity(_productId: string, _quantity: number, _available: number): void {}

  remove(_productId: string): void {}
}
