import { expect, test } from "vitest";
import {
  formatDays,
  formatRange,
  plural,
  shippingLabel,
  withDayUnit,
} from "@/lib/format";

test("days read as a range with the right unit", () => {
  expect(formatRange(1, 1)).toBe("1");
  expect(formatRange(2, 4)).toBe("2–4");
  expect(withDayUnit("1")).toBe("1 day");
  expect(withDayUnit("2–4")).toBe("2–4 days");
  expect(formatDays(1, 1)).toBe("1 day");
  expect(formatDays(1, 2)).toBe("1–2 days");
  expect(formatDays(3, 3)).toBe("3 days");
});

test("plural picks the singular for 1 and plural otherwise", () => {
  expect(plural(0, "item")).toBe("0 items");
  expect(plural(1, "item")).toBe("1 item");
  expect(plural(2, "item")).toBe("2 items");
  expect(plural(1, "box", "boxes")).toBe("1 box");
  expect(plural(3, "box", "boxes")).toBe("3 boxes");
});

test("shipping reads free, or the cost and from where it is free", () => {
  expect(shippingLabel({ shippingCost: 0 })).toBe("Free shipping");
  expect(shippingLabel({ shippingCost: 0, freeShippingThreshold: 3900 })).toBe(
    "Free shipping",
  );
  expect(shippingLabel({ shippingCost: 295 })).toBe("€2.95 shipping");
  expect(
    shippingLabel({ shippingCost: 295, freeShippingThreshold: null }),
  ).toBe("€2.95 shipping");
  expect(
    shippingLabel({ shippingCost: 295, freeShippingThreshold: 3900 }),
  ).toBe("€2.95 shipping · free from €39.00");
});
