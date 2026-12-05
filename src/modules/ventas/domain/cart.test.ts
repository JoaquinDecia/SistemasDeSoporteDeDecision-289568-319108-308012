import { describe, expect, it } from "vitest";
import { ShoppingCart } from "./cart";

const monitor = { productId: "monitor", name: "Monitor", unitPrice: "109.99" };
const cable = { productId: "cable", name: "Cable", unitPrice: "0.15" };

describe("carrito de compras", () => {
  it("agrega un producto y acumula unidades de ese producto en la misma línea", () => {
    const cart = new ShoppingCart([]);

    cart.add(monitor, 1, 3);
    const quantity = cart.add(monitor, 2, 3);

    expect(quantity).toBe(3);
    expect(cart.items).toEqual([{ ...monitor, quantity: 3 }]);
  });

  it("suma precios y cantidades con precisión de centavos", () => {
    const cart = new ShoppingCart([{ ...monitor, quantity: 2 }, { ...cable, quantity: 3 }]);

    expect(cart.total).toBe("220.43");
  });

  it("mantiene separados dos productos del mismo nombre con distinto identificador", () => {
    const otherMonitor = { ...monitor, productId: "monitor-2", unitPrice: "149.99" };
    const cart = new ShoppingCart([]);

    cart.add(monitor, 1, 1);
    cart.add(otherMonitor, 2, 2);

    expect(cart.items).toEqual([{ ...monitor, quantity: 1 }, { ...otherMonitor, quantity: 2 }]);
    expect(cart.total).toBe("409.97");
  });

  it("reemplaza la cantidad de un producto y actualiza el total", () => {
    const cart = new ShoppingCart([{ ...monitor, quantity: 1 }]);

    cart.setQuantity(monitor.productId, 2, 2);

    expect(cart.items).toEqual([{ ...monitor, quantity: 2 }]);
    expect(cart.total).toBe("219.98");
  });

  it("quita un producto y vuelve a cero al quitar el último", () => {
    const cart = new ShoppingCart([{ ...monitor, quantity: 1 }, { ...cable, quantity: 1 }]);

    cart.remove(monitor.productId);
    expect(cart.items).toEqual([{ ...cable, quantity: 1 }]);
    cart.remove(cable.productId);
    expect(cart.items).toEqual([]);
    expect(cart.total).toBe("0.00");
  });

  it("rechaza un agregado que en conjunto excede el stock", () => {
    const cart = new ShoppingCart([{ ...monitor, quantity: 2 }]);

    expect(() => cart.add(monitor, 1, 2)).toThrow(/stock insuficiente|no hay stock/i);
    expect(cart.items[0].quantity).toBe(2);
  });

  it("rechaza una modificación cuando bajó el stock disponible", () => {
    const cart = new ShoppingCart([{ ...monitor, quantity: 2 }]);

    expect(() => cart.setQuantity(monitor.productId, 2, 1)).toThrow(/stock insuficiente|no hay stock/i);
    expect(cart.items[0].quantity).toBe(2);
  });

  it.each([0, -1, 1.5])("rechaza cantidades inválidas (%s)", (quantity) => {
    const cart = new ShoppingCart([{ ...monitor, quantity: 1 }]);

    expect(() => cart.add(cable, quantity, 3)).toThrow(/cantidad entera/i);
    expect(() => cart.setQuantity(monitor.productId, quantity, 3)).toThrow(/cantidad entera/i);
  });

  it("rechaza cambiar la cantidad de un producto que no está en el carrito", () => {
    const cart = new ShoppingCart([]);

    expect(() => cart.setQuantity(monitor.productId, 1, 3)).toThrow(/no está en el carrito/i);
  });
});
