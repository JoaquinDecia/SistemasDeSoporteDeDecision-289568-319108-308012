import { describe, expect, it } from "vitest";
import { calculateTotals, Order, planStockDeduction } from "./checkout";

describe("confirmación de la orden", () => {
  it("emite la confirmación con las unidades asignadas de cada producto y depósito", () => {
    const order = new Order("carrito-1", [{ productId: "monitor", unitPrice: "15.00", quantity: 2 }], [
      { productId: "monitor", warehouseId: "centro", onHand: 4, reserved: 3 },
      { productId: "monitor", warehouseId: "este", onHand: 3, reserved: 2 },
    ]);

    expect(order.confirm("orden-1")).toEqual({
      type: "OrdenConfirmada", orderId: "orden-1", cartId: "carrito-1",
      deductions: [
        { productId: "monitor", warehouseId: "centro", quantity: 1 },
        { productId: "monitor", warehouseId: "este", quantity: 1 },
      ],
    });
  });

  it("rechaza la orden si el stock de otro producto no cubre el faltante", () => {
    expect(() => new Order("carrito-2", [{ productId: "monitor", unitPrice: "15.00", quantity: 2 }], [
      { productId: "monitor", warehouseId: "centro", onHand: 4, reserved: 3 },
      { productId: "cable", warehouseId: "este", onHand: 9, reserved: 0 },
    ])).toThrow("No hay stock suficiente");
  });

  it("cobra y asigna stock por separado para cada línea de una orden", () => {
    const order = new Order("carrito-3", [
      { productId: "monitor", unitPrice: "15.99", quantity: 2 },
      { productId: "cable", unitPrice: "0.15", quantity: 3 },
    ], [
      { productId: "monitor", warehouseId: "centro", onHand: 3, reserved: 1 },
      { productId: "monitor", warehouseId: "este", onHand: 8, reserved: 0 },
      { productId: "cable", warehouseId: "centro", onHand: 1, reserved: 1 },
      { productId: "cable", warehouseId: "este", onHand: 5, reserved: 2 },
    ]);

    expect(order.subtotals).toEqual(["31.98", "0.45"]);
    expect(order.total).toBe("32.43");
    expect(order.confirm("orden-3").deductions).toEqual([
      { productId: "monitor", warehouseId: "centro", quantity: 2 },
      { productId: "cable", warehouseId: "este", quantity: 3 },
    ]);
  });

  it.each([
    { situation: "no existe inventario", stock: [] },
    { situation: "todas las unidades están reservadas", stock: [{ warehouseId: "centro", onHand: 4, reserved: 4 }] },
  ])("rechaza descontar una unidad cuando $situation", ({ stock }) => {
    expect(() => planStockDeduction(stock, 1)).toThrow("No hay stock suficiente");
  });

  it("descuenta en orden de depósito y respeta las reservas existentes", () => {
    expect(planStockDeduction([
      { warehouseId: "centro", onHand: 4, reserved: 3 },
      { warehouseId: "este", onHand: 8, reserved: 2 },
    ], 3)).toEqual([
      { warehouseId: "centro", quantity: 1 },
      { warehouseId: "este", quantity: 2 },
    ]);
  });

  it("rechaza una orden que supera el stock disponible", () => {
    expect(() => planStockDeduction([
      { warehouseId: "centro", onHand: 4, reserved: 3 },
    ], 2)).toThrow("No hay stock suficiente");
  });

  it("calcula subtotales y total en centavos exactos", () => {
    expect(calculateTotals([
      { unitPrice: "19.99", quantity: 3 },
      { unitPrice: "0.10", quantity: 2 },
    ])).toEqual({ subtotals: ["59.97", "0.20"], total: "60.17" });
  });
});
