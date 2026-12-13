"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

export type ProductActions = {
  add?: (offerId: string) => void;
  disabled: boolean;
};

const defaultActions: ProductActions = {
  add: undefined,
  disabled: true,
};

const ProductActionsContext = createContext<ProductActions>(defaultActions);

export function ProductActionsProvider({
  add,
  disabled,
  children,
}: ProductActions & { children: ReactNode }) {
  const value = useMemo(() => ({ add, disabled }), [add, disabled]);
  return (
    <ProductActionsContext value={value}>{children}</ProductActionsContext>
  );
}

export function useProductActions(): ProductActions {
  return useContext(ProductActionsContext);
}
