import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import { createStore } from "zustand/vanilla";
import type { CartControls, CartItem } from "./types";

export interface CartState {
  items: CartItem[];
  /** Adds a positive integer quantity to the offer, or inserts the item. */
  add: (offerId: string, quantity: number) => void;
  remove: (offerId: string) => void;
  /** Sets the quantity of an offer; below 1 removes it, absent inserts it. */
  setQuantity: (offerId: string, quantity: number) => void;
  clear: () => void;
}

interface CartStoreOptions {
  /** Where the cart is kept; the local storage of the browser by default. */
  storage?: StateStorage;
  name?: string;
}

export const cartStorageName = "webshop.cart";

const noStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

/** The local storage, or none when the browser blocks it or there is no window. */
function browserStorage(): StateStorage {
  try {
    return window.localStorage;
  } catch {
    return noStorage;
  }
}

const sameOffer = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function isItem(value: unknown): value is CartItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Partial<Record<keyof CartItem, unknown>>;
  return (
    typeof item.offerId === "string" &&
    Number.isInteger(item.quantity) &&
    (item.quantity as number) >= 1
  );
}

/** Merges duplicate offer ids (case-insensitively), preserving first seen casing. */
function mergeItems(raw: unknown[]): CartItem[] {
  const byOffer = new Map<string, CartItem>();
  for (const entry of raw) {
    if (!isItem(entry)) continue;
    const key = entry.offerId.toLowerCase();
    const existing = byOffer.get(key);
    if (existing) {
      byOffer.set(key, {
        ...existing,
        quantity: existing.quantity + entry.quantity,
      });
    } else {
      byOffer.set(key, { offerId: entry.offerId, quantity: entry.quantity });
    }
  }
  return [...byOffer.values()];
}

/**
 * One cart per call, never shared between requests or tests. Only offer ids
 * and quantities are persisted; `persist.rehydrate()` reads them after the
 * first render. The server quotes prices, stock and shipping.
 */
export function createCartStore({
  storage,
  name = cartStorageName,
}: CartStoreOptions = {}) {
  const json = createJSONStorage<{ items: CartItem[] }>(
    () => storage ?? browserStorage(),
  );
  return createStore<CartState>()(
    persist(
      (set) => ({
        items: [],
        add: (offerId, quantity) => {
          if (!Number.isInteger(quantity) || quantity < 1) return;
          set(({ items }) => ({
            items: items.some((item) => sameOffer(item.offerId, offerId))
              ? items.map((item) =>
                  sameOffer(item.offerId, offerId)
                    ? { ...item, quantity: item.quantity + quantity }
                    : item,
                )
              : [...items, { offerId, quantity }],
          }));
        },
        remove: (offerId) =>
          set(({ items }) => ({
            items: items.filter((item) => !sameOffer(item.offerId, offerId)),
          })),
        setQuantity: (offerId, quantity) => {
          if (quantity < 1) {
            set(({ items }) => ({
              items: items.filter((item) => !sameOffer(item.offerId, offerId)),
            }));
            return;
          }
          if (!Number.isInteger(quantity)) return;
          set(({ items }) => ({
            items: items.some((item) => sameOffer(item.offerId, offerId))
              ? items.map((item) =>
                  sameOffer(item.offerId, offerId)
                    ? { ...item, quantity }
                    : item,
                )
              : [...items, { offerId, quantity }],
          }));
        },
        clear: () => set({ items: [] }),
      }),
      {
        name,
        version: 2,
        skipHydration: true,
        storage: json && {
          ...json,
          // A full or blocked storage must not break the cart.
          setItem: (key, value) => {
            try {
              json.setItem(key, value);
            } catch {}
          },
        },
        partialize: ({ items }) => ({ items }),
        // The first version stored whole line snapshots; they are dropped.
        migrate: () => ({ items: [] }),
        merge: (stored, current) => {
          const items = (stored as { items?: unknown } | undefined)?.items;
          return Array.isArray(items)
            ? { ...current, items: mergeItems(items) }
            : current;
        },
      },
    ),
  );
}

export type CartStore = ReturnType<typeof createCartStore>;

/** The actions of a cart for code that outlives a render; they never change. */
export function cartControls(store: CartStore): CartControls {
  const { add, remove, setQuantity, clear } = store.getState();
  return {
    items: () => store.getState().items,
    add,
    remove,
    setQuantity,
    clear,
  };
}
