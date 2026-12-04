import type { CatalogProduct, ProductFilters } from "./search-products";

export type BrowseFilters = ProductFilters;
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

export interface CatalogBrowse {
  list(filters: BrowseFilters): Promise<CatalogProduct[]>;
  options(): Promise<CatalogOptions>;
  detail(id: string): Promise<CatalogDetail | null>;
  exact(reference: string): Promise<(CatalogProduct & { active: boolean }) | null>;
  alternatives(id: string, maxPrice?: number): Promise<CatalogProduct[]>;
}
