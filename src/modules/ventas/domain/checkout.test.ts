import { describe, expect, it } from "vitest";
import { calculateTotals, planStockDeduction } from "./checkout";

describe("confirmación de la orden", () => {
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
