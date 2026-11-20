import { describe, expect, it } from "vitest";
import { DomainError } from "@/shared/domain/domain-error";

describe("DomainError", () => {
  it("conserva el código y el mensaje", () => {
    const error = new DomainError("STOCK_INSUFICIENTE", "No hay stock suficiente");

    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("STOCK_INSUFICIENTE");
    expect(error.message).toBe("No hay stock suficiente");
    expect(error.name).toBe("DomainError");
  });
});
