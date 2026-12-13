const euro = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

export const formatCents = (cents: number) => euro.format(cents / 100);

/** "2–4" for a range of days, "1" when both ends are equal. */
export const formatRange = (min: number, max: number) =>
  min === max ? `${min}` : `${min}–${max}`;

/** "1" becomes "1 day", any other range "2–4 days". */
export const withDayUnit = (range: string) =>
  range === "1" ? "1 day" : `${range} days`;

export const formatDays = (min: number, max: number) =>
  withDayUnit(formatRange(min, max));

/** "1 item" for 1, "3 items" (or the given plural) otherwise. */
export const plural = (
  count: number,
  singular: string,
  pluralForm = `${singular}s`,
) => `${count} ${count === 1 ? singular : pluralForm}`;

/** "Free shipping", or the cost and from where it is free. */
export const shippingLabel = ({
  shippingCost,
  freeShippingThreshold,
}: {
  shippingCost: number;
  freeShippingThreshold?: number | null;
}) =>
  shippingCost === 0
    ? "Free shipping"
    : `${formatCents(shippingCost)} shipping${
        freeShippingThreshold == null
          ? ""
          : ` · free from ${formatCents(freeShippingThreshold)}`
      }`;
