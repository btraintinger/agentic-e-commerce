/** Structured product, category, and cart view types and runtime guards. */

import type {
  CatalogOffer,
  CatalogProduct,
  CatalogVariant,
} from "@/catalog/types";

export interface CategoryView {
  name: string;
  description: string;
}

export interface OfferView {
  id: string;
  vendor: string;
  price: number;
  shippingCost: number;
  freeShippingThreshold?: number;
  deliveryDays: { min: number; max: number };
  stock: CatalogOffer["stock"];
}

export interface VariantView {
  name: string;
  attributes: CatalogVariant["attributes"];
  offers: OfferView[];
}

export interface ProductView {
  product: number;
  name: string;
  brand?: string;
  description: string;
  tags: string[];
  attributes: CatalogProduct["attributes"];
  variants: VariantView[];
}

/** The cart as cart.validate quotes it: final prices, shipping, delivery and problems. */
export interface CartView {
  valid: boolean;
  shipments: {
    vendor: string;
    items: {
      product: number;
      name: string;
      variant: string;
      price: number;
      quantity: number;
      total: number;
    }[];
    subtotal: number;
    shippingCost: number;
    /** What is still missing to free shipping. */
    freeShippingMissing?: number;
    packageTax?: number;
    deliveryDays: { min: number; max: number };
  }[];
  /** The shipping already includes the package tax of the shipments. */
  totals: { items: number; shippingAndPackageTax: number; grand: number };
  deliveryDays?: { min: number; max: number };
  packageCount: number;
  issues: string[];
}

/** Result of a cart mutation tool: a short action description plus the quoted cart. */
export interface CartChangeView extends CartView {
  action: string;
}

export interface ShopError {
  error: string;
}

export type Resolved<T> = { value: T } | ShopError;

export const isShopError = (value: unknown): value is ShopError =>
  typeof value === "object" &&
  value !== null &&
  "error" in value &&
  typeof value.error === "string";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOfferView = (value: unknown): value is OfferView =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.vendor === "string" &&
  typeof value.price === "number" &&
  typeof value.shippingCost === "number" &&
  isRecord(value.deliveryDays) &&
  typeof value.deliveryDays.min === "number" &&
  typeof value.deliveryDays.max === "number" &&
  (value.stock === "NO" || value.stock === "LITTLE" || value.stock === "ALOT");

const isVariantView = (value: unknown): value is VariantView =>
  isRecord(value) &&
  typeof value.name === "string" &&
  isRecord(value.attributes) &&
  Array.isArray(value.offers) &&
  value.offers.every(isOfferView);

export const isProductView = (value: unknown): value is ProductView =>
  isRecord(value) &&
  typeof value.product === "number" &&
  typeof value.name === "string" &&
  typeof value.description === "string" &&
  Array.isArray(value.tags) &&
  value.tags.every((tag) => typeof tag === "string") &&
  isRecord(value.attributes) &&
  Array.isArray(value.variants) &&
  value.variants.every(isVariantView);
