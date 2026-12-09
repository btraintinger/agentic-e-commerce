"use client";

import { PlusIcon } from "lucide-react";
import type { ProductOption } from "@/agent/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCents } from "@/components/format";

type ProductCardProps = {
  option: ProductOption;
  /** Blocks the button, for example while the chat is busy. */
  disabled: boolean;
  onAdd: (option: ProductOption) => void;
};

export function ProductCard({ option, disabled, onAdd }: ProductCardProps) {
  const { number, name, variantName, price } = option;
  return (
    <li data-testid="product-card" data-slot="product-card" className="min-w-0">
      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex min-w-0 items-center gap-2">
            <Badge variant="outline" aria-label={`Option ${number}`}>
              {number}
            </Badge>
            <span className="truncate">{name}</span>
          </CardTitle>
          <CardDescription className="truncate">
            {variantName} · {formatCents(price)}
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              aria-label={`Add ${name}, ${variantName}, to the cart`}
              onClick={() => onAdd(option)}
            >
              <PlusIcon data-icon="inline-start" />
              Add
            </Button>
          </CardAction>
        </CardHeader>
      </Card>
    </li>
  );
}

type ProductListProps = {
  options: ProductOption[];
  disabled: boolean;
  onAdd: (option: ProductOption) => void;
};

export function ProductList({ options, disabled, onAdd }: ProductListProps) {
  return (
    <ol aria-label="Options" className="flex w-full min-w-0 flex-col gap-2">
      {options.map((option) => (
        <ProductCard
          key={option.offerId}
          option={option}
          disabled={disabled}
          onAdd={onAdd}
        />
      ))}
    </ol>
  );
}
