"use client";

import { ChevronDownIcon, ClockIcon, PlusIcon, TruckIcon } from "lucide-react";
import type { OfferView, ProductView, VariantView } from "@/agent/views";
import type { StockLevel } from "@/cart/stock";
import { useProductActions } from "@/components/product/product-actions";
import {
  label,
  summarizeOffers,
  valueText,
} from "@/components/product/product-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { formatCents, formatDays, plural, shippingLabel } from "@/lib/format";

type Attributes = ProductView["attributes"];

const STOCK_DISPLAY = {
  NO: { label: "Out of stock", badgeVariant: "destructive" },
  LITTLE: { label: "Few left", badgeVariant: "outline" },
  ALOT: { label: "In stock", badgeVariant: "secondary" },
} as const satisfies Record<
  StockLevel,
  { label: string; badgeVariant: "destructive" | "outline" | "secondary" }
>;

export function StockBadge({ stock }: { stock: StockLevel }) {
  const { label: text, badgeVariant } = STOCK_DISPLAY[stock];
  return <Badge variant={badgeVariant}>{text}</Badge>;
}

function Offer({
  product,
  variant,
  offer,
  best,
}: {
  product: ProductView;
  variant: VariantView;
  offer: OfferView;
  best: boolean;
}) {
  const { add, disabled } = useProductActions();
  return (
    <li
      data-testid="product-offer"
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 text-sm"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{offer.vendor}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <TruckIcon className="size-3.5" aria-hidden="true" />
            {shippingLabel(offer)}
          </span>
          <span className="flex items-center gap-1">
            <ClockIcon className="size-3.5" aria-hidden="true" />
            {formatDays(offer.deliveryDays.min, offer.deliveryDays.max)}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold tabular-nums">
          {formatCents(offer.price)}
        </span>
        {best && <Badge variant="default">Best price</Badge>}
        <StockBadge stock={offer.stock} />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !add || offer.stock === "NO"}
          aria-label={`Add ${product.name}, ${variant.name}, from ${offer.vendor}, to the cart`}
          onClick={() => add?.(offer.id)}
        >
          <PlusIcon data-icon="inline-start" />
          Add
        </Button>
      </div>
    </li>
  );
}

const collapsibleContentClass =
  "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 data-ending-style:h-0 data-starting-style:h-0";

export function Variant({
  product,
  variant,
  shared,
}: {
  product: ProductView;
  variant: VariantView;
  shared: Attributes;
}) {
  const differing = Object.entries(variant.attributes).filter(
    ([key]) => !(key in shared),
  );
  const { offers, lowest, hasHigher } = summarizeOffers(variant.offers);
  return (
    <Collapsible
      data-testid="product-variant"
      className="group/variant overflow-hidden rounded-lg border"
    >
      <div
        data-slot="variant-header"
        className="relative flex items-center justify-between gap-3 bg-muted/50 px-3 py-2 transition-colors hover:bg-muted/80 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-focus-visible:ring-inset"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-sm font-medium">
            <CollapsibleTrigger
              type="button"
              className="cursor-pointer text-left outline-none after:absolute after:inset-0"
            >
              {variant.name}
            </CollapsibleTrigger>
          </h3>
          {differing.length > 0 && (
            <p
              data-testid="variant-attributes"
              className="flex flex-wrap gap-x-3 text-xs text-muted-foreground"
            >
              {differing.map(([key, value], index) => (
                <span key={key}>
                  {index > 0 && "· "}
                  {label(key)}: {valueText(value)}
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {lowest !== undefined ? (
            <span className="font-medium text-foreground tabular-nums">
              {hasHigher ? `from ${formatCents(lowest)}` : formatCents(lowest)}
            </span>
          ) : (
            <StockBadge stock="NO" />
          )}
          <Badge variant="secondary">{plural(offers.length, "offer")}</Badge>
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-data-open/variant:rotate-180"
          />
        </div>
      </div>
      <CollapsibleContent className={collapsibleContentClass}>
        {offers.length > 0 && (
          <>
            <Separator />
            <ul className="divide-y">
              {offers.map((offer) => (
                <Offer
                  key={offer.id}
                  product={product}
                  variant={variant}
                  offer={offer}
                  best={
                    offer.stock !== "NO" && hasHigher && offer.price === lowest
                  }
                />
              ))}
            </ul>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
