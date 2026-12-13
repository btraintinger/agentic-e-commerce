"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import type { StateStorage } from "zustand/middleware";
import { createNumbers, type Numbers } from "@/catalog/numbers";
import {
  cartControls,
  createCartStore,
  type CartState,
  type CartStore,
} from "@/cart/store";
import type { CartControls } from "@/cart/types";

interface CartContextValue {
  store: CartStore;
  /** Never change, for code that outlives a render. */
  controls: CartControls;
  /** Shared product number registry between chat and cart sheet. */
  numbers: Numbers;
}

const CartContext = createContext<CartContextValue | null>(null);

interface CartProviderProps {
  children: ReactNode;
  /** Where the cart is kept; the local storage of the browser by default. */
  storage?: StateStorage;
  /** The key of the cart in the storage. */
  storageName?: string;
}

export function CartProvider({
  children,
  storage,
  storageName,
}: CartProviderProps) {
  // The cart and product numbers of a visit belong to this provider, so no request or test shares them.
  const [cart] = useState<CartContextValue>(() => {
    const store = createCartStore({ storage, name: storageName });
    return {
      store,
      controls: cartControls(store),
      numbers: createNumbers(),
    };
  });

  // The server and the first render of the browser show the empty cart.
  useEffect(() => {
    void cart.store.persist.rehydrate();
  }, [cart.store]);

  return <CartContext value={cart}>{children}</CartContext>;
}

function useCartContext() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("The cart hooks must be used inside CartProvider");
  return cart;
}

/** The controls of the cart; they never change. */
export const useCartControls = () => useCartContext().controls;

/** The shared product number registry; it never changes. */
export const useProductNumbers = () => useCartContext().numbers;

/** The current `#n` number of a product, updated reactively as products are numbered or reset. */
export function useProductNumber(
  productId: string | undefined,
): number | undefined {
  const numbers = useProductNumbers();
  return useSyncExternalStore(
    numbers.subscribe,
    () => (productId ? numbers.find(productId) : undefined),
    () => undefined,
  );
}

/** What the component reads from the cart; it renders again only when that changes. */
function useCart<T>(selector: (state: CartState) => T): T {
  return useStore(useCartContext().store, selector);
}

export const useCartItems = () => useCart((state) => state.items);
export const useCartCount = () =>
  useCart((state) => state.items.reduce((sum, item) => sum + item.quantity, 0));
