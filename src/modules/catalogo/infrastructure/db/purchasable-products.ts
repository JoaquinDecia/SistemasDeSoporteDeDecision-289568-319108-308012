import { and, eq, gt, ilike, lte, or } from "drizzle-orm";
import type { ProductFilters } from "@/modules/catalogo/application/search-products";
import { productAvailability } from "@/modules/ventas/infrastructure/db/schema";
import { escapeLike } from "./catalog-text";
import { brands, categories, prices, products } from "./schema";

export function purchasableProducts(filters: Omit<ProductFilters, "text">) {
  return and(
    eq(products.active, true),
    filters.productId === undefined ? undefined : eq(products.id, filters.productId),
    gt(productAvailability.availableQty, 0),
    filters.maxPrice === undefined ? undefined : lte(prices.currentPrice, String(filters.maxPrice)),
    filters.category ? or(eq(categories.id, filters.category), ilike(categories.name, escapeLike(filters.category))) : undefined,
    filters.brand ? or(eq(brands.id, filters.brand), ilike(brands.name, escapeLike(filters.brand))) : undefined,
  );
}
