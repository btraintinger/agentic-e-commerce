"use client";

import { useMutation } from "@tanstack/react-query";
import {
  MinusIcon,
  PlusIcon,
  ShoppingCartIcon,
  Trash2Icon,
} from "lucide-react";
import type { CartLine } from "@/agent/types";
import { useCart } from "@/components/cart/cart-provider";
import { formatCents } from "@/components/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useTRPC } from "@/trpc/client";

const countItems = (items: CartLine[]) =>
  items.reduce((sum, item) => sum + item.quantity, 0);

function CartLineRow({ item }: { item: CartLine }) {
  const { remove, setQuantity } = useCart();
  return (
    <li data-testid="cart-line" className="min-w-0">
      <Card size="sm">
        <CardHeader>
          <CardTitle className="truncate">{item.name}</CardTitle>
          <CardDescription className="truncate">
            {item.variantName} · {formatCents(item.price)}
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${item.name}`}
              onClick={() => remove(item.offerId)}
            >
              <Trash2Icon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label={`Quantity of ${item.name}`}
            className="flex items-center gap-1"
          >
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Fewer ${item.name}`}
              disabled={item.quantity <= 1}
              onClick={() => setQuantity(item.offerId, item.quantity - 1)}
            >
              <MinusIcon />
            </Button>
            <span
              aria-live="polite"
              className="min-w-6 text-center text-sm tabular-nums"
            >
              {item.quantity}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`More ${item.name}`}
              onClick={() => setQuantity(item.offerId, item.quantity + 1)}
            >
              <PlusIcon />
            </Button>
          </div>
          <span className="text-sm font-medium tabular-nums">
            {formatCents(item.price * item.quantity)}
          </span>
        </CardContent>
      </Card>
    </li>
  );
}

function Totals() {
  const trpc = useTRPC();
  const { items } = useCart();
  const validate = useMutation(trpc.cart.validate.mutationOptions());
  const request = {
    items: items.map(({ offerId, quantity }) => ({ offerId, quantity })),
  };
  // The result belongs to the cart it was checked for.
  const result =
    JSON.stringify(validate.variables) === JSON.stringify(request)
      ? validate.data
      : undefined;
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );

  return (
    <>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Subtotal</span>
        <span className="font-medium tabular-nums">
          {formatCents(subtotal)}
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={items.length === 0 || validate.isPending}
        onClick={() => validate.mutate(request)}
      >
        {validate.isPending && <Spinner />}
        {validate.isPending ? "Checking…" : "Check total"}
      </Button>
      {validate.error && (
        <Alert variant="destructive">
          <AlertDescription>{validate.error.message}</AlertDescription>
        </Alert>
      )}
      {result && (
        <div className="flex flex-col gap-1 text-sm" aria-live="polite">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Shipping</span>
            <span className="tabular-nums">
              {formatCents(result.totals.shipping)}
            </span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span className="tabular-nums">
              {formatCents(result.totals.grand)}
            </span>
          </div>
          {result.issues.map((issue) => (
            <Alert
              key={issue.code + (issue.offerId ?? "")}
              variant="destructive"
            >
              <AlertDescription>{issue.message}</AlertDescription>
            </Alert>
          ))}
        </div>
      )}
    </>
  );
}

/** The cart button of the page header; it opens the cart in a side sheet. */
export function CartSheet() {
  const { items } = useCart();
  const count = countItems(items);
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            data-testid="cart-open"
            className="relative"
            aria-label={count > 0 ? `Cart, ${count} items` : "Cart"}
          />
        }
      >
        <ShoppingCartIcon />
        {count > 0 && (
          <Badge
            data-testid="cart-count"
            aria-hidden="true"
            className="absolute -top-1 -right-1 h-4 min-w-4 px-1 text-[0.625rem] tabular-nums"
          >
            {count}
          </Badge>
        )}
      </SheetTrigger>
      <SheetContent className="w-full data-[side=right]:w-full">
        <SheetHeader>
          <SheetTitle>Cart</SheetTitle>
          <SheetDescription>
            {count === 0
              ? "Your cart is empty."
              : `${count} ${count === 1 ? "item" : "items"} in your cart.`}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent overflow-y-auto px-4">
          {items.length > 0 && (
            <ol aria-label="Cart items" className="flex flex-col gap-2">
              {items.map((item) => (
                <CartLineRow key={item.offerId} item={item} />
              ))}
            </ol>
          )}
        </div>
        <Separator />
        <SheetFooter>
          <Totals />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
