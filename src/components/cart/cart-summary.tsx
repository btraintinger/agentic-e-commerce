import type { ValidateResponse } from "@/cart/types";
import { formatCents, formatDays, plural } from "@/lib/format";

function Row({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={
        strong
          ? "flex justify-between gap-2 font-semibold"
          : "flex justify-between gap-2"
      }
    >
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/** The totals of the quote; the shipping includes the package tax. */
export function Summary({ quote }: { quote: ValidateResponse }) {
  const { totals, deliveryDays, packageCount } = quote;
  return (
    <div className="flex flex-col gap-3 text-sm" data-testid="cart-summary">
      <dl className="flex flex-col gap-1">
        <Row label="Items" value={formatCents(totals.items)} />
        <Row
          label="Shipping and package tax"
          value={formatCents(totals.shipping)}
        />
        <Row label="Total" value={formatCents(totals.grand)} strong />
      </dl>
      {deliveryDays && (
        <p className="text-xs text-muted-foreground">
          Delivery in {formatDays(deliveryDays.min, deliveryDays.max)} ·{" "}
          {plural(packageCount, "package")}
        </p>
      )}
    </div>
  );
}
