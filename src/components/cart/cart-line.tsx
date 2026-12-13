import { MinusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type { CartIssue, QuotedItem } from "@/cart/types";
import { useProductNumber } from "@/components/cart/cart-provider";
import { ProductNumberBadge } from "@/components/product/product-number-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCents } from "@/lib/format";

export function CartLineRow({
  item,
  onChangeQuantity,
  disabled = false,
}: {
  item: QuotedItem;
  onChangeQuantity: (quantity: number) => void;
  /** The quote is being renewed, so its limits may be out of date. */
  disabled?: boolean;
}) {
  const number = useProductNumber(item.productId);
  const cap = item.maxQuantity;
  return (
    <li data-testid="cart-line" className="min-w-0">
      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex min-w-0 items-start gap-2">
            {number !== undefined && <ProductNumberBadge number={number} />}
            <span className="min-w-0 wrap-break-word">{item.productName}</span>
          </CardTitle>
          <CardDescription className="wrap-break-word">
            {item.variantName} · {formatCents(item.unitPrice)}
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${item.productName}`}
              disabled={disabled}
              onClick={() => onChangeQuantity(0)}
            >
              <Trash2Icon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label={`Quantity of ${item.productName}`}
            className="flex items-center gap-1"
          >
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Fewer ${item.productName}`}
              disabled={disabled || item.quantity <= 1}
              onClick={() => onChangeQuantity(item.quantity - 1)}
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
              aria-label={`More ${item.productName}`}
              disabled={disabled || item.quantity >= cap}
              onClick={() => onChangeQuantity(item.quantity + 1)}
            >
              <PlusIcon />
            </Button>
            {item.quantity >= cap && (
              <span
                data-testid="cart-line-max"
                className="ml-1 text-xs font-medium text-muted-foreground"
              >
                Max {cap}
              </span>
            )}
          </div>
          <span className="text-sm font-medium tabular-nums">
            {formatCents(item.lineTotal)}
          </span>
        </CardContent>
      </Card>
    </li>
  );
}

function issueText(issue: CartIssue): string {
  if (!issue.productName) return issue.message;
  const label = issue.variantName
    ? `${issue.productName} (${issue.variantName})`
    : issue.productName;
  if (issue.code === "OUT_OF_STOCK") {
    return issue.maxQuantity && issue.maxQuantity > 0
      ? `${label} — Only ${issue.maxQuantity} available`
      : `${label} — Sold out`;
  }
  if (issue.code === "INVALID_QUANTITY") return `${label} — Invalid quantity`;
  return `${label} — ${issue.message}`;
}

/** An item the server cannot quote, with a readable reason and a way to drop it. */
export function CartIssueRow({
  issue,
  onRemove,
  disabled = false,
}: {
  issue: CartIssue;
  onRemove: () => void;
  disabled?: boolean;
}) {
  const number = useProductNumber(issue.productId);
  return (
    <li data-testid="cart-issue" className="min-w-0">
      <Alert variant="destructive">
        <AlertDescription className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5 wrap-break-word">
            {number !== undefined && <ProductNumberBadge number={number} />}
            <span>{issueText(issue)}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Remove unavailable item"
            disabled={disabled}
            onClick={onRemove}
          >
            <Trash2Icon />
          </Button>
        </AlertDescription>
      </Alert>
    </li>
  );
}
