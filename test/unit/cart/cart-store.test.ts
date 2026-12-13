import { expect, test } from "vitest";
import { cartControls, cartStorageName, createCartStore } from "@/cart/store";
import { memoryStorage } from "../../support/shop-fixtures";

function setup(initial?: Record<string, string>) {
  const { storage, items } = memoryStorage(initial);
  const store = createCartStore({ storage });
  return { store, controls: cartControls(store), items, storage };
}

test("adding an offer again adds up its quantity", () => {
  const { controls } = setup();

  controls.add("o1", 2);
  controls.add("o1", 3);
  controls.add("o2", 1);

  expect(controls.items()).toEqual([
    { offerId: "o1", quantity: 5 },
    { offerId: "o2", quantity: 1 },
  ]);
});

test("setQuantity upserts an item and below 1 removes it", () => {
  const { controls } = setup();
  controls.add("o1", 1);
  controls.setQuantity("o2", 2);

  expect(controls.items()).toEqual([
    { offerId: "o1", quantity: 1 },
    { offerId: "o2", quantity: 2 },
  ]);

  controls.setQuantity("o1", 4);
  expect(controls.items().map((item) => item.quantity)).toEqual([4, 2]);

  controls.setQuantity("o2", 0);
  expect(controls.items().map((item) => item.offerId)).toEqual(["o1"]);
});

test("add ignores zero, negative, and non-integer quantities", () => {
  const { controls } = setup();

  controls.add("o1", 0);
  controls.add("o1", -2);
  controls.add("o1", 1.5);

  expect(controls.items()).toEqual([]);
});

test("remove and clear empty the cart", () => {
  const { controls } = setup();
  controls.add("o1", 1);
  controls.add("o2", 1);

  controls.remove("o1");
  expect(controls.items().map((item) => item.offerId)).toEqual(["o2"]);

  controls.clear();
  expect(controls.items()).toEqual([]);
});

test("the quantity is not capped; the server reports a lack of stock", () => {
  const { controls } = setup();

  controls.add("o1", 8000);
  controls.add("o1", 8000);
  controls.setQuantity("o2", 20_000);

  expect(controls.items()).toEqual([
    { offerId: "o1", quantity: 16_000 },
    { offerId: "o2", quantity: 20_000 },
  ]);
});

test("the controls never change and items() is always current", () => {
  const { store } = setup();
  const first = cartControls(store);

  first.add("o1", 1);

  expect(first.items()).toBe(store.getState().items);
  expect(first.items()).toHaveLength(1);
});

test("two stores do not share a cart", () => {
  const one = setup();
  const two = setup();

  one.controls.add("o1", 1);

  expect(two.controls.items()).toEqual([]);
});

test("only offer ids and quantities are written, under one key, as version 2", () => {
  const { controls, items } = setup();

  controls.add("o1", 3);

  expect(JSON.parse(items.get(cartStorageName) ?? "null")).toEqual({
    state: { items: [{ offerId: "o1", quantity: 3 }] },
    version: 2,
  });
});

test("a stored cart is empty until it is rehydrated, then complete", async () => {
  const stored = [
    { offerId: "o1", quantity: 2 },
    { offerId: "o2", quantity: 1 },
  ];
  const { storage } = memoryStorage({
    [cartStorageName]: JSON.stringify({
      state: { items: stored },
      version: 2,
    }),
  });
  const store = createCartStore({ storage });
  expect(store.getState().items).toEqual([]);

  await store.persist.rehydrate();
  await store.persist.rehydrate();

  expect(store.getState().items).toEqual(stored);
});

test("a cart that was changed and read again comes back the same", async () => {
  const { storage } = memoryStorage();
  const first = createCartStore({ storage });
  first.getState().add("o1", 1);
  first.getState().setQuantity("o1", 4);
  const second = createCartStore({ storage });

  await second.persist.rehydrate();

  expect(second.getState().items).toEqual([{ offerId: "o1", quantity: 4 }]);
});

test("the line snapshots of version 1 are dropped", async () => {
  const { storage } = memoryStorage({
    [cartStorageName]: JSON.stringify({
      state: {
        lines: [{ offerId: "o1", quantity: 2, name: "Hoodie", price: 4900 }],
      },
      version: 1,
    }),
  });
  const store = createCartStore({ storage });

  await store.persist.rehydrate();

  expect(store.getState().items).toEqual([]);
});

test("a broken or foreign stored cart leaves an empty cart", async () => {
  for (const value of [
    "not json",
    JSON.stringify({ state: { items: "x" }, version: 2 }),
    JSON.stringify({ state: null, version: 2 }),
    JSON.stringify({
      state: { items: [{ offerId: "o1", quantity: 1 }] },
      version: 7,
    }),
    JSON.stringify({ state: { items: [null, 3, "x", {}] }, version: 2 }),
  ]) {
    const { storage } = memoryStorage({ [cartStorageName]: value });
    const store = createCartStore({ storage });
    await store.persist.rehydrate();
    expect(store.getState().items).toEqual([]);
  }
});

test("garbage items are dropped and valid ones are kept", async () => {
  const { storage } = memoryStorage({
    [cartStorageName]: JSON.stringify({
      state: {
        items: [
          null,
          { offerId: "o1", quantity: 1 },
          {},
          { offerId: "o0", quantity: 0 },
          { offerId: "o3", quantity: 1.5 },
          { offerId: 4, quantity: 1 },
          { offerId: "o2", quantity: 2 },
        ],
      },
      version: 2,
    }),
  });
  const store = createCartStore({ storage });

  await store.persist.rehydrate();

  expect(store.getState().items).toEqual([
    { offerId: "o1", quantity: 1 },
    { offerId: "o2", quantity: 2 },
  ]);
});

test("storage that throws leaves a working cart", async () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  const store = createCartStore({
    storage: { getItem: blocked, setItem: blocked, removeItem: blocked },
  });
  const controls = cartControls(store);

  await store.persist.rehydrate();
  controls.add("o1", 1);
  controls.setQuantity("o1", 2);

  expect(controls.items()[0]?.quantity).toBe(2);
});

test("without a storage in reach the cart still works", () => {
  const store = createCartStore();
  const controls = cartControls(store);

  controls.add("o1", 1);

  expect(controls.items()).toHaveLength(1);
});

test("duplicate offer ids in storage are merged case-insensitively on rehydration", async () => {
  const { storage } = memoryStorage({
    [cartStorageName]: JSON.stringify({
      state: {
        items: [
          { offerId: "o1", quantity: 2 },
          { offerId: "O1", quantity: 3 },
          { offerId: "o2", quantity: 1 },
        ],
      },
      version: 2,
    }),
  });
  const store = createCartStore({ storage });

  await store.persist.rehydrate();

  expect(store.getState().items).toEqual([
    { offerId: "o1", quantity: 5 },
    { offerId: "o2", quantity: 1 },
  ]);
});

test("the name of the storage key can be chosen", () => {
  const { storage, items } = memoryStorage();
  const store = createCartStore({ storage, name: "other" });

  cartControls(store).add("o1", 1);

  expect([...items.keys()]).toEqual(["other"]);
});
