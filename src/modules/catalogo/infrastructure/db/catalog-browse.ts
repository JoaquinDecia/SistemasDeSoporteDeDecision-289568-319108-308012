import { and, asc, eq, ilike, lte, or } from "drizzle-orm";
import type { BrowseFilters, CatalogBrowse } from "@/modules/catalogo/application/browse-catalog";
import { productAvailability } from "@/modules/ventas/infrastructure/db/schema";
import type { Database } from "@/shared/infrastructure/db/client";
import { brands, categories, prices, productSpecs, products } from "./schema";

const selection = {
  id: products.id, name: products.name, currentPrice: prices.currentPrice,
  currency: prices.currency, available: productAvailability.availableQty,
};

export class PostgresCatalogBrowse implements CatalogBrowse {
  constructor(private readonly db: Database) {}

  list(filters: BrowseFilters) {
    const words = filters.text?.trim().split(/\s+/).filter(Boolean) ?? [];
    const textFilters = words.map((word) => {
      const pattern = "%" + word.replace(/[\\%_]/g, "\\$&") + "%";
      return or(ilike(products.name, pattern), ilike(products.sku, pattern),
        ilike(products.shortDescription, pattern), ilike(categories.name, pattern));
    });
    return this.db.select(selection).from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(prices, eq(prices.productId, products.id))
      .innerJoin(productAvailability, eq(productAvailability.productId, products.id))
      .where(and(eq(products.active, true),
        filters.category ? eq(products.categoryId, filters.category) : undefined,
        filters.brand ? eq(products.brandId, filters.brand) : undefined,
        filters.maxPrice === undefined ? undefined : lte(prices.currentPrice, String(filters.maxPrice)),
        ...textFilters))
      .orderBy(asc(prices.currentPrice), asc(products.id));
  }

  async options() {
    const [categoryOptions, brandOptions] = await Promise.all([
      this.db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.name)),
      this.db.select({ id: brands.id, name: brands.name }).from(brands).orderBy(asc(brands.name)),
    ]);
    return { categories: categoryOptions, brands: brandOptions };
  }

  async detail(id: string) {
    const [product] = await this.db.select({
      ...selection, description: products.description, brand: brands.name, category: categories.name,
    }).from(products)
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(prices, eq(prices.productId, products.id))
      .innerJoin(productAvailability, eq(productAvailability.productId, products.id))
      .where(and(eq(products.active, true), eq(products.id, id)));
    if (!product) return null;
    const specs = await this.db.select({
      name: productSpecs.attributeName, text: productSpecs.valueText,
      number: productSpecs.valueNumber, unit: productSpecs.unit,
    }).from(productSpecs).where(eq(productSpecs.productId, id))
      .orderBy(asc(productSpecs.attributeGroup), asc(productSpecs.attributeName));
    return { ...product, specs };
  }
}
