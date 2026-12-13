import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cartQuoteOptions } from "@/cart/quote";
import { useCartItems } from "@/components/cart/cart-provider";
import { useTRPCClient } from "@/trpc/client";

/** The cart as the server quotes it now (cart.validate): prices, stock, shipping. */
export function useCartQuote() {
  const items = useCartItems();
  const client = useTRPCClient();
  return useQuery({
    ...cartQuoteOptions(items, (input) => client.cart.validate.mutate(input)),
    placeholderData: keepPreviousData,
  });
}
