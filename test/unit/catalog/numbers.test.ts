import { expect, test } from "vitest";
import { createNumbers } from "@/catalog/numbers";
import { jacket, mug } from "../../support/shop-fixtures";

test("numbers count up from 1 and a product found again keeps its number", () => {
  const numbers = createNumbers();

  expect(numbers.assign("a")).toBe(1);
  expect(numbers.assign("b")).toBe(2);
  expect(numbers.assign("a")).toBe(1);
  expect(numbers.assign("c")).toBe(3);
  expect(numbers.last()).toBe(3);
});

test("a number looks up the product id and the latest data", () => {
  const numbers = createNumbers();
  numbers.assign(jacket.id);
  expect(numbers.lookup(1)).toEqual({ number: 1, id: jacket.id });

  const newer = { ...jacket, name: "Rain Jacket 2" };
  numbers.assign(jacket.id, jacket);
  numbers.assign(jacket.id, newer);
  numbers.assign(mug.id, mug);

  expect(numbers.lookup(1)?.product?.name).toBe("Rain Jacket 2");
  expect(numbers.lookup(2)?.id).toBe(mug.id);
  expect(numbers.lookup(3)).toBeUndefined();
  expect(numbers.lookup(0)).toBeUndefined();
});

test("reset forgets everything and counts from 1 again", () => {
  const numbers = createNumbers();
  numbers.assign("a", jacket);
  numbers.assign("b");

  numbers.reset();

  expect(numbers.last()).toBe(0);
  expect(numbers.lookup(1)).toBeUndefined();
  expect(numbers.assign("b")).toBe(1);
});

test("subscribers are notified when a new product is assigned or numbers reset", () => {
  const numbers = createNumbers();
  let notifications = 0;
  const unsubscribe = numbers.subscribe(() => {
    notifications += 1;
  });

  numbers.assign("a", jacket);
  expect(notifications).toBe(1);
  // Re-assigning an already numbered product keeps its number without notifying.
  numbers.assign("a", jacket);
  expect(notifications).toBe(1);

  numbers.reset();
  expect(notifications).toBe(2);
  // Resetting an already empty registry does nothing.
  numbers.reset();
  expect(notifications).toBe(2);

  unsubscribe();
  numbers.assign("b");
  expect(notifications).toBe(2);
});

test("findOffer locates an offer across numbered products case-insensitively", () => {
  const numbers = createNumbers();
  numbers.assign("only-id");
  numbers.assign(jacket.id, jacket);
  numbers.assign(mug.id, mug);

  const found = numbers.findOffer("O-NAVY-M-NORD");
  expect(found?.product.id).toBe(jacket.id);
  expect(found?.variant.id).toBe("v-navy-m");
  expect(found?.offer.id).toBe("o-navy-m-nord");

  expect(numbers.findOffer("o-mug")?.product.id).toBe(mug.id);
  expect(numbers.findOffer("o-missing")).toBeUndefined();
});
