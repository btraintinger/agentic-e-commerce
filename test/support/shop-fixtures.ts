import type { StateStorage } from "zustand/middleware";
import type { CatalogCategory, CatalogProduct } from "@/catalog/types";
import { cartControls, createCartStore } from "@/cart/store";
import type { CartControls } from "@/cart/types";

export const categories: CatalogCategory[] = [
  {
    id: "c-outdoor",
    name: "Outdoor",
    description: "Weatherproof gear and clothing for outside",
  },
  {
    id: "c-books",
    name: "Books",
    description: "Textbooks and technical guides",
  },
  {
    id: "c-kitchen",
    name: "Kitchen",
    description: "Mugs, bottles, and everyday tableware",
  },
];

export const vendors = [
  { id: "v-acme", name: "Acme Outdoor", rating: 4.5 },
  { id: "v-nord", name: "Nordic Gear", rating: 4 },
  { id: "v-acme-short", name: "Acme", rating: 3 },
];

export const offer = (
  id: string,
  vendorId: string,
  price: number,
  stock: "NO" | "LITTLE" | "ALOT" = "ALOT",
) => ({
  id,
  vendorId,
  vendorName: vendors.find((v) => v.id === vendorId)?.name ?? "Unknown vendor",
  warehouseId: "w",
  price,
  currency: "EUR" as const,
  shippingCost: 490,
  freeShippingThreshold: 15000,
  stock,
  deliveryDays: { min: 2, max: 4 },
});

export const jacket: CatalogProduct = {
  id: "p-jacket",
  categoryId: "c",
  name: "Rain Jacket",
  brand: "Acme",
  description: "Waterproof jacket",
  tags: ["rain"],
  attributes: { waterproof: true },
  variants: [
    {
      id: "v-navy-m",
      sku: "a",
      name: "Navy / M",
      attributes: { color: "navy", size: "M" },
      offers: [
        offer("o-navy-m-acme", "v-acme", 12990),
        offer("o-navy-m-nord", "v-nord", 11990, "LITTLE"),
        { ...offer("o-navy-m-gone", "v-acme-short", 9990, "NO") },
      ],
    },
    {
      id: "v-navy-l",
      sku: "b",
      name: "Navy / L",
      attributes: { color: "navy", size: "L" },
      offers: [offer("o-navy-l-acme", "v-acme", 12990, "NO")],
    },
    {
      id: "v-red-m",
      sku: "c",
      name: "Red / M",
      attributes: { color: "red", size: "M" },
      offers: [
        offer("o-red-m-acme", "v-acme", 13990),
        offer("o-red-m-short", "v-acme-short", 14990),
      ],
    },
  ],
};

export const mug: CatalogProduct = {
  id: "p-mug",
  categoryId: "c",
  name: "Mug",
  description: "A white mug",
  tags: [],
  attributes: {},
  variants: [
    {
      id: "v-white",
      sku: "d",
      name: "White",
      attributes: { color: "white" },
      offers: [offer("o-mug", "v-nord", 1200)],
    },
  ],
};

export const soldOut: CatalogProduct = {
  id: "p-gone",
  categoryId: "c",
  name: "Gone",
  description: "",
  tags: [],
  attributes: {},
  variants: [
    {
      id: "v-gone",
      sku: "e",
      name: "One",
      attributes: {},
      offers: [offer("o-gone", "v-acme", 100, "NO")],
    },
  ],
};

/** Storage in memory, with the calls it saw; a test never shares it with another. */
export function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const storage: StateStorage = {
    getItem: (name) => items.get(name) ?? null,
    setItem: (name, value) => void items.set(name, value),
    removeItem: (name) => void items.delete(name),
  };
  return { storage, items };
}

/** The cart of the CartProvider, kept in memory. */
export function fakeCart(): CartControls {
  return cartControls(createCartStore({ storage: memoryStorage().storage }));
}
