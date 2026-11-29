import { asc } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/server/db";
import {
  categories,
  offers,
  products,
  variants,
  vendors,
  vouchers,
  warehouses,
} from "@/server/db/schema";

async function catalogSnapshot() {
  const db = getDb();
  return {
    categories: await db.select().from(categories).orderBy(asc(categories.id)),
    products: await db.select().from(products).orderBy(asc(products.id)),
    variants: await db.select().from(variants).orderBy(asc(variants.id)),
    offers: await db.select().from(offers).orderBy(asc(offers.id)),
    vendors: await db.select().from(vendors).orderBy(asc(vendors.id)),
    warehouses: await db.select().from(warehouses).orderBy(asc(warehouses.id)),
    vouchers: await db.select().from(vouchers).orderBy(asc(vouchers.code)),
  };
}

// Rules of the data that `pnpm db:seed` wrote. The tests only read it.
describe.skipIf(!process.env.TEST_DATABASE_URL)("seeded catalog", () => {
  let snapshot: Awaited<ReturnType<typeof catalogSnapshot>>;

  beforeAll(async () => {
    snapshot = await catalogSnapshot();
  });

  it("holds the complete catalog", () => {
    expect(snapshot.categories).toHaveLength(6);
    expect(snapshot.products).toHaveLength(201);
    expect(
      snapshot.products.filter((product) =>
        product.tags.includes("starter-set"),
      ),
    ).toHaveLength(12);
    expect(snapshot.variants).toHaveLength(579);
    expect(snapshot.offers).toHaveLength(1312);
    expect(snapshot.vendors).toHaveLength(5);
    expect(snapshot.warehouses).toHaveLength(4);
    expect(snapshot.vouchers).toHaveLength(8);
    expect(new Set(snapshot.offers.map((offer) => offer.stock))).toEqual(
      new Set(["NO", "LITTLE", "ALOT"]),
    );
    expect(snapshot.offers.some((offer) => offer.shippingCost === 0)).toBe(
      true,
    );
    expect(
      snapshot.offers.some(
        (offer) => offer.shippingCost > 0 && offer.freeShippingThreshold,
      ),
    ).toBe(true);
  });

  it("applies the vendor, shipping, price, delivery and tag rules", () => {
    const sellers: Record<string, string[]> = {
      "Electronics & Gadgets": [
        "JKU Campus Shop",
        "Amazon.at",
        "MediaMarkt",
        "RS Components",
      ],
      "Textbooks & Stationery": [
        "JKU Campus Shop",
        "Amazon.at",
        "Thalia.at",
        "RS Components",
      ],
      "JKU Merchandise & Apparel": ["JKU Campus Shop"],
      "Campus Clothing": ["JKU Campus Shop", "Amazon.at"],
      "Software & Subscriptions": [
        "JKU Campus Shop",
        "Amazon.at",
        "MediaMarkt",
      ],
      "Campus Accessories": [
        "JKU Campus Shop",
        "Amazon.at",
        "MediaMarkt",
        "RS Components",
      ],
    };
    const thresholds: Record<string, number> = {
      "Amazon.at": 3900,
      MediaMarkt: 4900,
      "Thalia.at": 2900,
      "RS Components": 5000,
    };
    const deliveryRanges: Record<string, number[]> = {
      "Linz (JKU Campus)": [1, 1, 1, 2],
      Wien: [1, 2, 2, 3],
      München: [2, 3, 3, 5],
      Amsterdam: [3, 4, 4, 7],
    };
    const categoryNames = new Map(
      snapshot.categories.map(({ id, name }) => [id, name]),
    );
    const productCategories = new Map(
      snapshot.products.map(({ id, categoryId }) => [
        id,
        categoryNames.get(categoryId) ?? "",
      ]),
    );
    const variantCategories = new Map(
      snapshot.variants.map(({ id, productId }) => [
        id,
        productCategories.get(productId) ?? "",
      ]),
    );
    const vendorNames = new Map(
      snapshot.vendors.map(({ id, name }) => [id, name]),
    );
    const warehouseNames = new Map(
      snapshot.warehouses.map(({ id, name }) => [id, name]),
    );
    const offerCounts = new Map<string, number>();
    const pairs = new Set<string>();
    let digitalOffers = 0;

    for (const offer of snapshot.offers) {
      const category = variantCategories.get(offer.variantId) ?? "";
      const vendor = vendorNames.get(offer.vendorId) ?? "";
      const warehouse = warehouseNames.get(offer.warehouseId) ?? "";
      const pair = `${offer.variantId}:${offer.vendorId}`;
      expect(pairs.has(pair)).toBe(false);
      pairs.add(pair);
      offerCounts.set(
        offer.variantId,
        (offerCounts.get(offer.variantId) ?? 0) + 1,
      );
      expect(sellers[category]).toContain(vendor);
      expect(warehouse.startsWith("Linz")).toBe(vendor === "JKU Campus Shop");
      expect(offer.freeShippingThreshold).not.toBe(0);
      if (offer.price > 500) expect(offer.price % 100).toBe(90);
      else expect(offer.price % 100).toBe(0);

      const restock = offer.stock === "NO" ? 7 : 0;
      const min = offer.deliveryDaysMin - restock;
      const max = offer.deliveryDaysMax - restock;
      if (category === "Software & Subscriptions") {
        digitalOffers++;
        expect(offer.shippingCost).toBe(0);
        expect(offer.freeShippingThreshold).toBeNull();
        expect([min, max]).toEqual([0, 0]);
        continue;
      }
      const [minLow, minHigh, maxLow, maxHigh] = deliveryRanges[warehouse];
      expect(min).toBeGreaterThanOrEqual(minLow);
      expect(min).toBeLessThanOrEqual(minHigh);
      expect(max).toBeGreaterThanOrEqual(Math.max(maxLow, min));
      expect(max).toBeLessThanOrEqual(maxHigh);

      const threshold = thresholds[vendor];
      if (threshold === undefined || offer.price >= threshold) {
        expect(offer.shippingCost).toBe(0);
        expect(offer.freeShippingThreshold).toBeNull();
      } else {
        expect(offer.shippingCost).toBeGreaterThan(0);
        expect(offer.freeShippingThreshold).toBe(threshold);
      }
    }

    expect(digitalOffers).toBeGreaterThan(0);
    for (const { id } of snapshot.variants)
      expect(offerCounts.get(id) ?? 0).toBeGreaterThanOrEqual(1);
    for (const { tags } of snapshot.products) {
      expect(tags.length).toBeLessThanOrEqual(5);
      expect(new Set(tags).size).toBe(tags.length);
      expect(tags.includes("budget") && tags.includes("premium")).toBe(false);
    }
  });
});
