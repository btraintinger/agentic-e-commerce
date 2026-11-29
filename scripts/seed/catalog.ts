import type * as tables from "@/server/db/schema";
import { id, integer } from "./ids";
import {
  accessoryProducts,
  clothingProducts,
  electronicsProducts,
  jkuMerchProducts,
  softwareProducts,
  textbookProducts,
} from "./products";
import { productTags } from "./tags";

// Catalog generation, in the order buildCatalog() runs it. Everything is
// deterministic: IDs and "random" choices are hashed from readable keys (see
// ids.ts), so the same code always produces the same catalog.
//   1. Each category in `groups` becomes a category row.
//   2. Each product template in products.ts becomes a product row. Its tags
//      come from tags.ts (authored, price tier, features, marketing).
//   3. variantChoices() turns a template into variants (sizes, colours,
//      formats, software durations) with their own prices.
//   4. createOffers() gives each variant 2-4 offers (1-2 for free software),
//      limited to the vendors that sell its category. Vendor and warehouse
//      profiles, shipping rules, delivery days and charm prices live there. Stock levels are added later in seed.ts.
//   5. Vendors, warehouses and vouchers are fixed lists defined below.
export const groups = [
  {
    key: "electronics",
    name: "Electronics & Gadgets",
    description: "Laptops, headphones and tech essentials for JKU students",
    templates: electronicsProducts,
  },
  {
    key: "textbooks",
    name: "Textbooks & Stationery",
    description: "Academic textbooks, notebooks and study supplies",
    templates: textbookProducts,
  },
  {
    key: "merch",
    name: "JKU Merchandise & Apparel",
    description: "Official JKU Linz apparel and merchandise",
    templates: jkuMerchProducts,
  },
  {
    key: "clothing",
    name: "Campus Clothing",
    description: "Jackets, shoes and everyday clothing for campus life",
    templates: clothingProducts,
  },
  {
    key: "software",
    name: "Software & Subscriptions",
    description: "Software, cloud storage and academic licenses",
    templates: softwareProducts,
  },
  {
    key: "accessories",
    name: "Campus Accessories",
    description:
      "Backpacks, bottles, umbrellas and everyday campus accessories",
    templates: accessoryProducts,
  },
] as const;

type CategoryKey = (typeof groups)[number]["key"];
type ProductTemplate = (typeof electronicsProducts)[number];
type VariantChoice = {
  name: string;
  price: number;
  attributes: tables.CatalogAttributes;
};
type OfferDraft = Omit<typeof tables.offers.$inferInsert, "stock">;

export const restockDays = 7;

const vendors = [
  { id: id("vendor:jku"), name: "JKU Campus Shop", rating: 4.8 },
  { id: id("vendor:amazon"), name: "Amazon.at", rating: 4.6 },
  { id: id("vendor:mediamarkt"), name: "MediaMarkt", rating: 4.3 },
  { id: id("vendor:thalia"), name: "Thalia.at", rating: 4.1 },
  { id: id("vendor:rs"), name: "RS Components", rating: 4.0 },
] satisfies (typeof tables.vendors.$inferInsert)[];

const warehouses = [
  {
    id: id("warehouse:linz"),
    name: "Linz (JKU Campus)",
    country: "AT",
    packageTax: 300,
  },
  { id: id("warehouse:wien"), name: "Wien", country: "AT", packageTax: 300 },
  {
    id: id("warehouse:munich"),
    name: "München",
    country: "DE",
    packageTax: null,
  },
  {
    id: id("warehouse:amsterdam"),
    name: "Amsterdam",
    country: "NL",
    packageTax: null,
  },
] satisfies (typeof tables.warehouses.$inferInsert)[];

const vouchers = [
  {
    code: "WELCOME10",
    type: "percent",
    value: 10,
    description: "10% off your first order",
  },
  {
    code: "STUDENT20",
    type: "percent",
    value: 20,
    categoryId: id("category:clothing"),
    description: "20% off campus clothing",
  },
  {
    code: "FLAT500",
    type: "fixed",
    value: 500,
    description: "500 cents off any order",
  },
  {
    code: "MINORDER3000",
    type: "fixed",
    value: 1000,
    minOrderValue: 5000,
    description: "1000 cents off orders over 5000 cents",
  },
  {
    code: "EXPIRED2024",
    type: "percent",
    value: 15,
    validUntil: "2024-12-31",
    description: "15% off (expired)",
  },
  {
    code: "JKULINZ10",
    type: "percent",
    value: 10,
    categoryId: id("category:merch"),
    description: "10% off JKU merchandise",
  },
  {
    code: "NEAREXPIRY",
    type: "percent",
    value: 10,
    validUntil: "2030-08-31",
    description: "10% off until August 2030",
  },
  {
    code: "GROSSORDER15",
    type: "percent",
    value: 15,
    minOrderValue: 30000,
    description: "15% off orders over €300",
  },
] satisfies (typeof tables.vouchers.$inferInsert)[];

// Indices into `vendors`.
const categoryVendors: Record<CategoryKey, number[]> = {
  electronics: [0, 1, 2, 4],
  textbooks: [0, 1, 3, 4],
  merch: [0],
  clothing: [0, 1],
  software: [0, 1, 2],
  accessories: [0, 1, 2, 4],
};

// Indices into `warehouses`. Linz (0) belongs to the JKU Campus Shop alone.
const vendorProfiles = [
  { warehouses: [0], multiplier: 1, freeShippingThreshold: 0, paidCosts: [0] },
  {
    warehouses: [1, 2, 3],
    multiplier: 0.98,
    freeShippingThreshold: 3900,
    paidCosts: [295, 395],
  },
  {
    warehouses: [1, 2],
    multiplier: 1.02,
    freeShippingThreshold: 4900,
    paidCosts: [395, 495, 595],
  },
  {
    warehouses: [1, 2],
    multiplier: 0.95,
    freeShippingThreshold: 2900,
    paidCosts: [395, 495, 595],
  },
  {
    warehouses: [1, 2, 3],
    multiplier: 0.85,
    freeShippingThreshold: 5000,
    paidCosts: [295, 395, 495, 595, 695],
  },
];

// Delivery day ranges per warehouse index: [min low, min high, max low, max high].
const deliveryRanges = [
  [1, 1, 1, 2],
  [1, 2, 2, 3],
  [2, 3, 3, 5],
  [3, 4, 4, 7],
];

const shoeNames = new Set([
  "Casual Sneakers Court",
  "Trail Running Shoes",
  "Leather Chelsea Boots",
  "Hiking Boots Waterproof",
]);

const softwareOptions = [
  { duration: "1 Year", multiplier: 1 },
  { duration: "2 Year", multiplier: 1.8 },
  { duration: "Perpetual", multiplier: 2.5 },
];

function softwareDurations(
  name: string,
  attrs: ProductTemplate["attrs"],
): { duration: string; multiplier: number }[] {
  if (attrs.type === "Perpetual" || name.includes("Perpetual"))
    return [{ duration: "Perpetual", multiplier: 1 }];
  if (name.includes("1-Year")) return [{ duration: "1 Year", multiplier: 1 }];
  if (name.includes("2-Year")) return [{ duration: "2 Year", multiplier: 1 }];
  return softwareOptions;
}

function variantChoices(
  category: CategoryKey,
  template: ProductTemplate,
  key: string,
): VariantChoice[] {
  const { basePrice, name, attrs } = template;
  switch (category) {
    case "electronics":
      return [
        { ram: 8, storage: "256GB SSD", surcharge: 2000 },
        { ram: 16, storage: "512GB SSD", surcharge: 4000 },
        { ram: 32, storage: "1TB SSD", surcharge: 8000 },
        { ram: 64, storage: "2TB SSD", surcharge: 15000 },
      ]
        .slice(0, integer(key, 2, 4))
        .map(({ ram, storage, surcharge }) => ({
          name: `${ram}GB / ${storage}`,
          price: basePrice + ram * 1500 + surcharge,
          attributes: { ram, storage },
        }));
    case "textbooks":
      return ["Paperback", "Hardcover"]
        .slice(0, integer(key, 1, 2))
        .map((format) => ({
          name: format,
          price: basePrice + (format === "Hardcover" ? 2000 : 0),
          attributes: { format },
        }));
    case "merch":
      return ["S", "M", "L", "XL", "XXL"]
        .slice(0, integer(key, 3, 5))
        .map((size) => ({
          name: size,
          price: basePrice + (size.length > 1 ? 500 : 0),
          attributes: { size },
        }));
    case "clothing": {
      const color = typeof attrs.color === "string" ? attrs.color : "Black";
      const gender = name.startsWith("Men's ")
        ? "male"
        : name.startsWith("Women's ")
          ? "female"
          : "unisex";
      if (shoeNames.has(name)) {
        return [38, 39, 40, 41, 42, 43, 44]
          .slice(0, integer(key, 4, 7))
          .map((size) => ({
            name: `EU ${size}`,
            price: basePrice + (size > 43 ? 500 : 0),
            attributes: { size, color, gender },
          }));
      }
      const sizes =
        gender === "female"
          ? ["XS", "S", "M", "L", "XL"]
          : ["S", "M", "L", "XL", "XXL"];
      return sizes.slice(0, integer(key, 3, 5)).map((size) => ({
        name: `${size} / ${color}`,
        price: basePrice + (size === "XL" || size === "XXL" ? 500 : 0),
        attributes: { size, color, gender },
      }));
    }
    case "software":
      if (basePrice === 0)
        return [
          {
            name: "Free Student License",
            price: 0,
            attributes: { duration: "1 Year", price_type: "Free" },
          },
        ];
      return softwareDurations(name, attrs)
        .slice(0, integer(key, 1, 3))
        .map(({ duration, multiplier }) => ({
          name: duration,
          price: Math.round(basePrice * multiplier),
          attributes: { duration },
        }));
    case "accessories":
      return ["Black", "White", "Navy", "Grey"]
        .slice(0, integer(key, 2, 4))
        .map((color) => ({
          name: color,
          price: basePrice + (color === "Navy" ? 500 : 0),
          attributes: { color },
        }));
  }
}

function charmPrice(price: number) {
  return price <= 500 ? price : Math.round(price / 100) * 100 - 10;
}

function createOffers(
  variantId: string,
  basePrice: number,
  category: CategoryKey,
): OfferDraft[] {
  const digital = category === "software";
  const preferredVendors = categoryVendors[category]
    .map((index) => ({
      vendor: vendors[index],
      profile: vendorProfiles[index],
    }))
    .sort(
      (a, b) =>
        integer(`${variantId}:${a.vendor.id}`, 0, 9999) -
        integer(`${variantId}:${b.vendor.id}`, 0, 9999),
    );
  const count = Math.min(
    basePrice === 0 ? integer(variantId, 1, 2) : integer(variantId, 2, 4),
    preferredVendors.length,
  );
  return preferredVendors.slice(0, count).map(({ vendor, profile }) => {
    const offerId = id(`offer:${variantId}:${vendor.id}`);
    const warehouseIndex =
      profile.warehouses[
        integer(`${offerId}:warehouse`, 0, profile.warehouses.length - 1)
      ];
    const price = charmPrice(
      Math.round(
        (basePrice *
          profile.multiplier *
          integer(`${offerId}:price`, 92, 108)) /
          10_000,
      ) * 100,
    );
    const paid = !digital && price < profile.freeShippingThreshold;
    const shippingCost = paid
      ? profile.paidCosts[
          integer(`${offerId}:shipping`, 0, profile.paidCosts.length - 1)
        ]
      : 0;
    const [minLow, minHigh, maxLow, maxHigh] = deliveryRanges[warehouseIndex];
    const deliveryDaysMin = digital
      ? 0
      : integer(`${offerId}:delivery-min`, minLow, minHigh);
    const deliveryDaysMax = digital
      ? 0
      : integer(`${offerId}:delivery-max`, maxLow, maxHigh);
    return {
      id: offerId,
      variantId,
      vendorId: vendor.id,
      warehouseId: warehouses[warehouseIndex].id,
      price,
      currency: "EUR",
      shippingCost,
      freeShippingThreshold: paid ? profile.freeShippingThreshold : null,
      deliveryDaysMin,
      deliveryDaysMax,
    };
  });
}

export function buildCatalog() {
  const categories: (typeof tables.categories.$inferInsert)[] = [];
  const products: (typeof tables.products.$inferInsert)[] = [];
  const variants: (typeof tables.variants.$inferInsert)[] = [];
  const offers: OfferDraft[] = [];

  for (const { key, name, description, templates } of groups) {
    const categoryId = id(`category:${key}`);
    categories.push({ id: categoryId, name, description });

    for (const template of templates) {
      const productId = id(`product:${key}:${template.name}`);
      products.push({
        id: productId,
        categoryId,
        name: template.name,
        description: template.desc,
        brand: template.brand,
        tags: productTags({
          productId,
          category: key,
          template,
          categoryTemplates: templates,
        }),
        attributes: template.attrs,
      });

      for (const choice of variantChoices(key, template, productId)) {
        const variantId = id(`variant:${productId}:${choice.name}`);
        variants.push({
          id: variantId,
          productId,
          name: choice.name,
          sku: `${template.brand.slice(0, 3).toUpperCase()}-${variantId.slice(0, 8).toUpperCase()}`,
          attributes: choice.attributes,
        });
        offers.push(...createOffers(variantId, choice.price, key));
      }
    }
  }

  return {
    categories,
    products,
    variants,
    offers,
    vendors,
    warehouses,
    vouchers,
  };
}
