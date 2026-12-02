import { describe, expect, it, vi } from "vitest";
import { AiError } from "@/shared/application/ai-models";
import { seedEmbeddings } from "./seed-embeddings";

describe("seedEmbeddings", () => {
  it("reintenta una cuota temporal y guarda los vectores por producto", async () => {
    const vector = Array.from({ length: 768 }, () => 0.125);
    const embed = vi.fn()
      .mockRejectedValueOnce(new AiError("IA_CUOTA", "Límite temporal", 1000))
      .mockResolvedValueOnce([vector]);
    const save = vi.fn(async () => {});
    const sleep = vi.fn(async () => {});

    const result = await seedEmbeddings(
      [{ id: "MN-MON-0001", text: "Flux Vision" }],
      { embed },
      save,
      sleep,
    );

    expect(result).toEqual({ generated: 1 });
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(save).toHaveBeenCalledWith([{ id: "MN-MON-0001", vector }]);
  });

  it("reporta la clave ausente y deja el catálogo disponible", async () => {
    const embed = vi.fn().mockRejectedValue(new AiError("IA_SIN_CLAVE", "Falta GEMINI_API_KEY"));
    const save = vi.fn(async () => {});
    const sleep = vi.fn(async () => {});

    const result = await seedEmbeddings([{ id: "P1", text: "Monitor" }], { embed }, save, sleep);

    expect(result).toEqual({ generated: 0, warning: "Falta GEMINI_API_KEY" });
    expect(embed).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
  });
});
