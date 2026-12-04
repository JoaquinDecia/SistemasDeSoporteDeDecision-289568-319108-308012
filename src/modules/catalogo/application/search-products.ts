export type ProductFilters = {
  text?: string;
  maxPrice?: number;
  category?: string;
  brand?: string;
};

export type CatalogProduct = {
  id: string;
  name: string;
  currentPrice: string;
  currency: string;
  available: number;
};

export interface CatalogSearch {
  search(filters: ProductFilters): Promise<CatalogProduct[]>;
}
