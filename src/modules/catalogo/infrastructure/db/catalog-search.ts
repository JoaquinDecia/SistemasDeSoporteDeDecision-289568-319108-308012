import { and, asc, eq, gt, ilike, lte, or } from "drizzle-orm";
import type { CatalogSearch, ProductFilters } from "@/modules/catalogo/application/search-products";
import { productAvailability } from "@/modules/ventas/infrastructure/db/schema";
import type { Database } from "@/shared/infrastructure/db/client";
import { categories, prices, products } from "./schema";

export class PostgresCatalogSearch implements CatalogSearch {
  constructor(private readonly db: Database) {}

  search(filters: ProductFilters) {
    const words = filters.text?.trim().split(/\s+/).filter(Boolean) ?? [];
    const textFilters = words.map((word) => {
      const pattern = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
      return or(
        ilike(products.name, pattern),
        ilike(categories.name, pattern),
        ilike(products.shortDescription, pattern),
        ilike(products.sku, pattern),
      );
    });
    return this.db.select({
      id: products.id,
      name: products.name,
      currentPrice: prices.currentPrice,
      currency: prices.currency,
      available: productAvailability.availableQty,
    }).from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(prices, eq(products.id, prices.productId))
      .innerJoin(productAvailability, eq(products.id, productAvailability.productId))
      .where(and(
        eq(products.active, true),
        gt(productAvailability.availableQty, 0),
        filters.maxPrice === undefined ? undefined : lte(prices.currentPrice, String(filters.maxPrice)),
        ...textFilters,
      ))
      .orderBy(asc(prices.currentPrice), asc(products.id))
      .limit(8);
  }
}
