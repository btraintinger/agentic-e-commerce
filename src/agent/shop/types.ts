import type {
  CartChangeView,
  CartView,
  CategoryView,
  ProductView,
  ShopError,
} from "../views/types";

export interface SearchInput {
  query: string;
  minPriceEur?: number | null;
  maxPriceEur?: number | null;
}

export interface AddToCartInput {
  product: number;
  variant?: string | null;
  vendor?: string | null;
  /** How many items to add; defaults to 1. */
  quantity?: number;
}

export interface RemoveFromCartInput {
  product: number;
  variant?: string | null;
  vendor?: string | null;
  /** How many items to remove; omitted removes the entire line. */
  quantity?: number | null;
}

export interface CategoriesResult {
  categories: CategoryView[];
}

export type CategoriesOutput = CategoriesResult | ShopError;

export interface SearchResult {
  products: ProductView[];
  message?: string;
}

export type SearchOutput = SearchResult | ShopError;

export type CartResult = CartView | ShopError;

export type CartChangeResult = CartChangeView | ShopError;

export interface CompareInput {
  /** The numbers of the products to compare. */
  products: number[];
}

export interface CompareResult {
  products: ProductView[];
}

export type CompareOutput = CompareResult | ShopError;
