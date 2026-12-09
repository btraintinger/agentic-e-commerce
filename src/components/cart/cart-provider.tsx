"use client";

import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { CartControls, CartLine } from "@/agent/types";

interface CartContextValue extends CartControls {
  items: CartLine[];
  /** The same controls, which never change, for code that outlives a render. */
  controls: CartControls;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);
  const latest = useRef(items);

  // Every control reads and writes the latest cart through the ref, so an
  // agent that keeps them sees the current cart.
  const controls = useMemo<CartControls>(
    () => ({
      lines: () => latest.current,
      add: (line) => {
        const exists = latest.current.some(
          (item) => item.offerId === line.offerId,
        );
        latest.current = exists
          ? latest.current.map((item) =>
              item.offerId === line.offerId
                ? { ...item, quantity: item.quantity + line.quantity }
                : item,
            )
          : [...latest.current, line];
        setItems(latest.current);
      },
      setQuantity: (offerId, quantity) => {
        latest.current = latest.current.map((item) =>
          item.offerId === offerId ? { ...item, quantity } : item,
        );
        setItems(latest.current);
      },
      clear: () => {
        latest.current = [];
        setItems(latest.current);
      },
      remove: (offerId) => {
        latest.current = latest.current.filter(
          (item) => item.offerId !== offerId,
        );
        setItems(latest.current);
      },
    }),
    [],
  );
  const value = useMemo<CartContextValue>(
    () => ({ ...controls, items, controls }),
    [controls, items],
  );

  return <CartContext value={value}>{children}</CartContext>;
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("useCart must be used inside CartProvider");
  return cart;
}
