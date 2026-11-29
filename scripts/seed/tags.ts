import type { CatalogAttributes } from "@/server/db/schema";
import { integer } from "./ids";

// Product tags are assembled from four sources. When a product would end up
// with more than `maxTags` tags, they are kept in this order of precedence:
//   1. authored tags written in products.ts (except budget and premium)
//   2. the price tier (budget or premium), derived from the base price
//   3. feature tags, derived from the product's own attributes and description
//   4. marketing tags, drawn deterministically so that reseeding changes nothing
// The "starter-set" tag is always kept and has its own reserved slot.
// The sections below are in reading order: marketing tags, price tier, feature
// rules, and finally the function that puts them together.

export const maxTags = 5;

export type TagSource = {
  name: string;
  brand: string;
  desc: string;
  basePrice: number;
  attrs: CatalogAttributes;
  tags?: string[];
};

// Marketing tags -------------------------------------------------------
// Pure merchandising labels. Each product gets one or two of them, picked by
// hashing the product ID. They say nothing about what the product is.

export const marketingTags = [
  "new",
  "bestseller",
  "sale",
  "trending",
  "limited",
  "top-rated",
  "exclusive",
  "student",
];

function pickMarketingTags(
  productId: string,
  alreadyTagged: string[],
  room: number,
) {
  const howMany = Math.min(integer(`${productId}:marketing-count`, 1, 2), room);
  const shuffled = [...marketingTags].sort(
    (a, b) =>
      integer(`${productId}:marketing:${a}`, 0, 999_999) -
      integer(`${productId}:marketing:${b}`, 0, 999_999),
  );
  return shuffled
    .filter((tag) => !alreadyTagged.includes(tag))
    .slice(0, howMany);
}

// Price tier -----------------------------------------------------------
// Within a category, the cheapest quarter of the products (by base price) is
// "budget" and the most expensive quarter is "premium". Products with the
// same price as the cut-off share its tier. The middle half gets neither.
// A tier written by hand in products.ts is ignored in favour of this one.

export const tierTags = ["budget", "premium"];

export function priceTier(
  basePrice: number,
  categoryTemplates: readonly TagSource[],
): "budget" | "premium" | undefined {
  const prices = categoryTemplates
    .map((template) => template.basePrice)
    .sort((a, b) => a - b);
  const quarter = Math.floor(prices.length / 4);
  if (quarter === 0) return undefined;

  const highestBudgetPrice = prices[quarter - 1];
  const lowestPremiumPrice = prices[prices.length - quarter];
  if (basePrice <= highestBudgetPrice) return "budget";
  if (basePrice >= lowestPremiumPrice) return "premium";
  return undefined;
}

// Feature tags ---------------------------------------------------------
// A feature tag is only given when the product's attributes or its name,
// brand or description say so. Each entry is one rule. `contradicted` marks
// an authored tag that the data disproves, so that it gets dropped.

type ProductFacts = {
  category: string;
  text: string;
  attrs: CatalogAttributes;
};

export function describeProduct(
  template: TagSource,
  category: string,
): ProductFacts {
  const text = `${template.name}. ${template.brand}. ${template.desc}`;
  return { category, text, attrs: template.attrs };
}

function mentions(facts: ProductFacts, words: RegExp) {
  return words.test(facts.text);
}

// Reads weights such as "1.12kg" or "462g". Other values have no weight.
function weightInKg(facts: ProductFacts) {
  const weight = facts.attrs.weight;
  const match = typeof weight === "string" && /^([\d.]+)(kg|g)$/.exec(weight);
  if (!match) return undefined;
  return match[2] === "kg" ? Number(match[1]) : Number(match[1]) / 1000;
}

type FeatureRule = {
  tag: string;
  applies: (facts: ProductFacts) => boolean;
  contradicted?: (facts: ProductFacts) => boolean;
};

export const featureRules: FeatureRule[] = [
  {
    tag: "waterproof",
    applies: (f) =>
      f.attrs.waterproof === true ||
      (f.attrs.waterproof !== false && mentions(f, /\bwaterproof\b/i)),
    contradicted: (f) => f.attrs.waterproof === false,
  },
  {
    // Software only talks about WiFi as a place to use it, not as a feature.
    tag: "wireless",
    applies: (f) =>
      f.category !== "software" &&
      ((typeof f.attrs.connectivity === "string" &&
        /bluetooth|wi-?fi|wireless/i.test(f.attrs.connectivity)) ||
        mentions(f, /\bwireless\b|bluetooth|wi-?fi/i)),
  },
  {
    // Electronics up to 1.3 kg, or any product described as light.
    tag: "lightweight",
    applies: (f) =>
      (f.category === "electronics" && (weightInKg(f) ?? Infinity) <= 1.3) ||
      mentions(f, /\bultra-?light(weight)?\b|\blightweight\b/i),
  },
  {
    tag: "durable",
    applies: (f) => mentions(f, /\bdurable\b|rugged|heavy-duty|built to last/i),
  },
  {
    tag: "ergonomic",
    applies: (f) => mentions(f, /ergonomic|anti-fatigue/i),
  },
  {
    tag: "gaming",
    applies: (f) => mentions(f, /\bgaming\b|esports/i),
  },
  {
    tag: "professional",
    applies: (f) => mentions(f, /\bprofessional\b/i),
  },
  {
    tag: "travel",
    applies: (f) =>
      f.attrs.packable === true || mentions(f, /\btravel\b|passport/i),
  },
  {
    // Home use: home office, dorm room or family accounts.
    tag: "home",
    applies: (f) => mentions(f, /\bhome\b|\bdorm\b|house shoes|famil(y|ies)/i),
  },
  {
    tag: "eco-friendly",
    applies: (f) =>
      mentions(f, /\beco-?friendly|recycled|organic|sustainable|repairable/i),
  },
];

export const featureTagNames = featureRules.map((rule) => rule.tag);

function derivedFeatureTags(facts: ProductFacts) {
  return featureRules.filter((rule) => rule.applies(facts)).map((r) => r.tag);
}

// Assembling the tags of one product -----------------------------------

// Products that make up the 12-product starter set.
const starterProducts = new Set([
  "JKU Hoodie Premium",
  "JKU T-Shirt Classic",
  "JKU Tote Bag Canvas",
  "JKU Coffee Mug Ceramic",
  "JKU Water Bottle Stainless",
  "ThinkPad X1 Carbon Student Edition",
  "MacBook Air M3 Student Bundle",
  "Introduction to Algorithms (CLRS)",
  "Calculus: Early Transcendentals",
  "Campus Backpack Waterproof 30L",
  "Rain Jacket Campus Edition",
  "Campus Hoodie Essentials",
]);

function isStarterProduct(template: TagSource) {
  return starterProducts.has(template.name.replace(/^(Men's |Women's )/, ""));
}

// Authored tags stay, except price tiers (derived instead) and feature tags
// that the product's data contradicts.
function authoredTags(template: TagSource, facts: ProductFacts) {
  const contradicted = featureRules
    .filter((rule) => rule.contradicted?.(facts))
    .map((rule) => rule.tag);
  return (template.tags ?? []).filter(
    (tag) => !tierTags.includes(tag) && !contradicted.includes(tag),
  );
}

export function productTags(input: {
  productId: string;
  category: string;
  template: TagSource;
  categoryTemplates: readonly TagSource[];
}) {
  const { productId, category, template, categoryTemplates } = input;
  const facts = describeProduct(template, category);
  const tier = priceTier(template.basePrice, categoryTemplates);

  const starter = isStarterProduct(template) ? ["starter-set"] : [];
  const room = maxTags - starter.length;

  const derived = new Set([
    ...authoredTags(template, facts),
    ...(tier ? [tier] : []),
    ...derivedFeatureTags(facts),
  ]);
  const kept = [...derived].slice(0, room);
  const marketing = pickMarketingTags(productId, kept, room - kept.length);

  return [...kept, ...marketing, ...starter];
}
