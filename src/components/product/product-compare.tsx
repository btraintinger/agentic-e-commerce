"use client";

import { ClockIcon, TruckIcon } from "lucide-react";
import type { ReactNode } from "react";
import { comparisonOf, type ProductView } from "@/agent/views";
import { label } from "@/components/product/product-format";
import { ProductNumberBadge } from "@/components/product/product-number-badge";
import { StockBadge } from "@/components/product/product-variant";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCents, formatDays, shippingLabel } from "@/lib/format";

/** Opaque, so the sticky first column hides what scrolls under it. */
const headerSurface = "bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))]";
const cell = "min-w-36 px-3 py-2 text-left align-top font-normal";

const Missing = () => (
  <span className="text-muted-foreground" role="img" aria-label="Not available">
    —
  </span>
);

function Row({ name, cells }: { name: string; cells: ReactNode[] }) {
  return (
    <tr className="border-t">
      <th
        scope="row"
        className="sticky left-0 z-10 w-24 min-w-24 bg-card px-3 py-2 text-left align-top text-xs font-normal text-muted-foreground shadow-[1px_0_0_var(--border)]"
      >
        {name}
      </th>
      {cells.map((content, index) => (
        <td key={index} className={cell}>
          {content}
        </td>
      ))}
    </tr>
  );
}

export function ProductCompare({ products }: { products: ProductView[] }) {
  const {
    products: summaries,
    shared,
    differing,
    cheapest,
    fastest,
  } = comparisonOf(products);
  // A badge needs a single winner among at least two products with a value.
  const bestPrice = cheapest.length === 1 ? cheapest[0] : undefined;
  const bestDelivery = fastest.length === 1 ? fastest[0] : undefined;
  return (
    <Card size="sm" data-testid="product-compare" data-slot="product-compare">
      <CardHeader>
        <CardTitle>
          <h2 className="font-semibold">Comparison</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div
          role="region"
          aria-label="Scrollable comparison"
          tabIndex={0}
          className="overflow-x-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <table
            aria-label="Product comparison"
            className="w-full border-collapse text-sm"
          >
            <thead>
              <tr>
                <th
                  scope="col"
                  className={`sticky left-0 z-10 w-24 min-w-24 shadow-[1px_0_0_var(--border)] ${headerSurface}`}
                >
                  <span className="sr-only">Property</span>
                </th>
                {products.map((product) => (
                  <th
                    key={product.product}
                    scope="col"
                    className={`${cell} ${headerSurface}`}
                  >
                    <div className="flex flex-col items-start gap-1">
                      <ProductNumberBadge number={product.product} />
                      <span className="font-semibold">{product.name}</span>
                      {product.brand && (
                        <span className="text-xs font-normal text-muted-foreground">
                          {product.brand}
                        </span>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row
                name="Lowest price"
                cells={summaries.map(({ product, offer }) =>
                  offer ? (
                    <span
                      key={product}
                      className="flex flex-col items-start gap-1"
                    >
                      <span className="font-bold tabular-nums">
                        {formatCents(offer.price)}
                      </span>
                      {product === bestPrice && (
                        <Badge className="whitespace-nowrap">Best price</Badge>
                      )}
                      <span className="text-xs text-muted-foreground">
                        from {offer.vendor}
                      </span>
                    </span>
                  ) : (
                    <Missing key={product} />
                  ),
                )}
              />
              <Row
                name="Delivery"
                cells={summaries.map(({ product, offer }) =>
                  offer ? (
                    <span
                      key={product}
                      className="flex flex-col items-start gap-1"
                    >
                      <span className="flex items-center gap-1">
                        <ClockIcon
                          className="size-3.5 text-muted-foreground"
                          aria-hidden="true"
                        />
                        {formatDays(
                          offer.deliveryDays.min,
                          offer.deliveryDays.max,
                        )}
                      </span>
                      {product === bestDelivery && (
                        <Badge className="whitespace-nowrap">Fastest</Badge>
                      )}
                    </span>
                  ) : (
                    <Missing key={product} />
                  ),
                )}
              />
              <Row
                name="Shipping"
                cells={summaries.map(({ product, offer }) =>
                  offer ? (
                    <span key={product} className="flex items-start gap-1">
                      <TruckIcon
                        className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      {shippingLabel(offer)}
                    </span>
                  ) : (
                    <Missing key={product} />
                  ),
                )}
              />
              <Row
                name="Stock"
                cells={summaries.map(({ product, stock }) => (
                  <StockBadge key={product} stock={stock} />
                ))}
              />
              <Row
                name="Variants"
                cells={summaries.map(
                  ({ product, stock, variants, variantsInStock }) => (
                    <span key={product}>
                      {variants}
                      {stock !== "NO" && variantsInStock < variants && (
                        <span className="text-muted-foreground">
                          {" "}
                          · {variantsInStock} in stock
                        </span>
                      )}
                    </span>
                  ),
                )}
              />
              {differing.map(({ key, values }) => (
                <Row
                  key={key}
                  name={label(key)}
                  cells={values.map((value, index) =>
                    value === undefined ? (
                      <Missing key={index} />
                    ) : (
                      <span key={index} className="wrap-break-word">
                        {value}
                      </span>
                    ),
                  )}
                />
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          <p data-testid="compare-note">
            Price, shipping and delivery are those of each product&apos;s
            cheapest offer.
          </p>
          {shared.length > 0 && (
            <p data-testid="compare-shared">
              Same for all:{" "}
              {shared.map(([key, value], index) => (
                <span key={key}>
                  {index > 0 && " · "}
                  {label(key)} {value}
                </span>
              ))}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
