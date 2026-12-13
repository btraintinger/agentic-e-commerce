"use client";

import { sharedAttributes, type ProductView } from "@/agent/views";
import {
  label,
  sortVariants,
  summarizeOffers,
  valueText,
} from "@/components/product/product-format";
import { ProductNumberBadge } from "@/components/product/product-number-badge";
import { StockBadge, Variant } from "@/components/product/product-variant";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCents } from "@/lib/format";

export function ProductCard({ product }: { product: ProductView }) {
  const shared = sharedAttributes(product);
  const details = Object.entries({ ...shared, ...product.attributes });
  const { lowest } = summarizeOffers(
    product.variants.flatMap((variant) => variant.offers),
  );
  return (
    <li data-testid="product-card" data-slot="product-card" className="min-w-0">
      <Card size="sm">
        <CardHeader>
          <CardTitle>
            <h2 className="flex min-w-0 items-start gap-2 font-semibold">
              <ProductNumberBadge number={product.product} />
              <span>{product.name}</span>
            </h2>
          </CardTitle>
          <CardAction className="flex items-baseline gap-1 text-right">
            {lowest !== undefined ? (
              <>
                <span className="text-xs text-muted-foreground">from</span>
                <span className="text-sm font-bold tabular-nums">
                  {formatCents(lowest)}
                </span>
              </>
            ) : (
              <StockBadge stock="NO" />
            )}
          </CardAction>
          <CardDescription className="flex flex-col gap-1">
            {product.brand && <span className="text-xs">{product.brand}</span>}
            <span>{product.description}</span>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {details.length > 0 && (
            <dl
              data-testid="product-attributes"
              className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm"
            >
              {details.map(([key, value]) => (
                <div key={key} className="flex min-w-0 flex-col">
                  <dt className="text-xs text-muted-foreground">
                    {label(key)}
                  </dt>
                  <dd className="wrap-break-word">{valueText(value)}</dd>
                </div>
              ))}
            </dl>
          )}
          {product.tags.length > 0 && (
            <ul
              aria-label="Tags"
              data-testid="product-tags"
              className="flex flex-wrap gap-1"
            >
              {product.tags.map((tag) => (
                <li key={tag}>
                  <Badge variant="outline">{tag}</Badge>
                </li>
              ))}
            </ul>
          )}
          {sortVariants(product.variants).map((variant) => (
            <Variant
              key={variant.name}
              product={product}
              variant={variant}
              shared={shared}
            />
          ))}
        </CardContent>
      </Card>
    </li>
  );
}

export function ProductList({ products }: { products: ProductView[] }) {
  return (
    <ol aria-label="Products" className="flex w-full min-w-0 flex-col gap-2">
      {products.map((product) => (
        <ProductCard key={product.product} product={product} />
      ))}
    </ol>
  );
}
