import type { CatalogProduct, ProductFilters } from "./search-products";

export type BrowseFilters = Omit<ProductFilters, "productId">;
export type AlternativeFilters = Pick<BrowseFilters, "category" | "brand" | "maxPrice">;
export type CatalogOptions = {
  categories: { id: string; name: string }[];
  brands: { id: string; name: string }[];
};
export type CatalogDetail = CatalogProduct & {
  brand: string;
  category: string;
  description: string;
  recommendedFor: string[];
  specs: { name: string; text: string | null; number: number | null; unit: string | null }[];
};

export type ExactCatalogReference =
  | (CatalogProduct & { kind: "match"; active: boolean })
  | { kind: "ambiguous"; candidates: { id: string; sku: string }[] };

export interface CatalogBrowse {
  list(filters: BrowseFilters): Promise<CatalogProduct[]>;
  options(): Promise<CatalogOptions>;
  detail(id: string): Promise<CatalogDetail | null>;
  exact(reference: string): Promise<ExactCatalogReference | null>;
  alternatives(id: string, filters?: AlternativeFilters): Promise<CatalogProduct[]>;
}
