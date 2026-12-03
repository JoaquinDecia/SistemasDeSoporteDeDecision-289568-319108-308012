import { and, ilike, or } from "drizzle-orm";
import { categories, products } from "./schema";

export function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, "\\$&");
}

export function catalogText(text?: string) {
  const words = text?.trim().split(/\s+/).filter(Boolean) ?? [];
  return and(...words.map((word) => {
    const pattern = "%" + escapeLike(word) + "%";
    return or(ilike(products.name, pattern), ilike(categories.name, pattern),
      ilike(products.shortDescription, pattern), ilike(products.sku, pattern));
  }));
}
