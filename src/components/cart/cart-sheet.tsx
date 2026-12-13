"use client";

import { ShoppingCartIcon, TruckIcon } from "lucide-react";
import type { ValidateResponse } from "@/cart/types";
import { CartIssueRow, CartLineRow } from "@/components/cart/cart-line";
import {
  useCartControls,
  useCartCount,
  useCartItems,
} from "@/components/cart/cart-provider";
import { Summary } from "@/components/cart/cart-summary";
import { useCartQuote } from "@/components/cart/use-cart-quote";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { formatCents, formatDays, plural } from "@/lib/format";

/** A vendor with several warehouses ships several packages: tell them apart. */
function headings(shipments: ValidateResponse["shipments"]) {
  return shipments.map((shipment) => {
    const same = shipments.filter(
      ({ vendorId }) => vendorId === shipment.vendorId,
    );
    return same.length > 1
      ? `${shipment.vendorName} · Warehouse ${same.indexOf(shipment) + 1}`
      : shipment.vendorName;
  });
}

function ShippingNudge({ missing }: { missing: number | null }) {
  if (missing === null) return null;
  return (
    <p
      data-testid="shipping-nudge"
      className="flex items-center gap-1 text-xs text-muted-foreground"
    >
      <TruckIcon className="size-3.5" aria-hidden="true" />
      {missing === 0
        ? "Free shipping"
        : `Add ${formatCents(missing)} more for free shipping`}
    </p>
  );
}

function ShipmentCosts({
  shipment,
}: {
  shipment: ValidateResponse["shipments"][number];
}) {
  const fees = [
    shipment.shippingCost > 0 &&
      `${formatCents(shipment.shippingCost)} shipping`,
    shipment.packageTax > 0 &&
      `${formatCents(shipment.packageTax)} package tax`,
  ]
    .filter(Boolean)
    .join(" + ");
  const delivery = formatDays(
    shipment.deliveryDays.min,
    shipment.deliveryDays.max,
  );
  return (
    <p className="text-xs text-muted-foreground">
      {[fees, delivery].filter(Boolean).join(" · ")}
    </p>
  );
}

function CartBody() {
  const items = useCartItems();
  const controls = useCartControls();
  const { data, error, isError, isFetching, isPlaceholderData, refetch } =
    useCartQuote();
  const shipments = data?.shipments ?? [];
  const names = headings(shipments);
  const problems = (data?.issues ?? []).filter(({ offerId }) => offerId);

  if (items.length === 0) return null;
  if (!data && !isError)
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-muted-foreground"
      >
        <Spinner /> Calculating the cart…
      </p>
    );

  return (
    <div
      aria-busy={isPlaceholderData}
      className="flex flex-col gap-4"
      data-testid="cart-quote"
    >
      {isError && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>The cart could not be calculated: {error.message}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {problems.length > 0 && (
        <ul aria-label="Unavailable items" className="flex flex-col gap-2">
          {problems.map((issue) => (
            <CartIssueRow
              key={issue.offerId}
              issue={issue}
              disabled={isPlaceholderData}
              onRemove={() => issue.offerId && controls.remove(issue.offerId)}
            />
          ))}
        </ul>
      )}
      {shipments.length > 0 && (
        <ul aria-label="Cart items" className="flex flex-col gap-4">
          {shipments.map((shipment, index) => (
            <li
              key={`${shipment.vendorId}-${shipment.warehouseId}`}
              data-testid="cart-group"
              className="flex min-w-0 flex-col gap-2"
            >
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-medium">{names[index]}</h3>
                <ShippingNudge missing={shipment.freeShippingMissing} />
              </div>
              <ol className="flex flex-col gap-2">
                {shipment.items.map((item) => (
                  <CartLineRow
                    key={item.offerId}
                    item={item}
                    disabled={isPlaceholderData}
                    onChangeQuantity={(quantity) =>
                      controls.setQuantity(item.offerId, quantity)
                    }
                  />
                ))}
              </ol>
              <ShipmentCosts shipment={shipment} />
            </li>
          ))}
        </ul>
      )}
      {data && (
        <>
          <Separator />
          <Summary quote={data} />
        </>
      )}
    </div>
  );
}

/** The cart button of the page header; it opens the cart in a side sheet. */
export function CartSheet() {
  const count = useCartCount();
  const controls = useCartControls();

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
          <div className="flex items-center justify-between gap-2">
            <SheetDescription>
              {count === 0
                ? "Your cart is empty."
                : `${plural(count, "item")} in your cart.`}
            </SheetDescription>
            {count > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="cart-clear"
                onClick={controls.clear}
              >
                Clear cart
              </Button>
            )}
          </div>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent flex-col gap-4 overflow-y-auto px-4 pb-4">
          <CartBody />
        </div>
      </SheetContent>
    </Sheet>
  );
}
