import { describe, expect, it } from "vitest";
import { buildCatalog, groups } from "../../../scripts/seed/catalog";
import {
  describeProduct,
  featureRules,
  featureTagNames,
  marketingTags,
  maxTags,
  priceTier,
  tierTags,
  type TagSource,
} from "../../../scripts/seed/tags";

const catalog = buildCatalog();

const entries = groups.flatMap((group) => {
  const categoryId = catalog.categories.find(
    ({ name }) => name === group.name,
  )?.id;
  return group.templates.map((template: TagSource) => {
    const product = catalog.products.find(
      ({ categoryId: id, name }) => id === categoryId && name === template.name,
    );
    if (!product) throw new Error(`Missing product ${template.name}`);
    return { category: group.key, group, template, tags: product.tags };
  });
});

function tagsOf(name: string) {
  const entry = entries.find(({ template }) => template.name === name);
  if (!entry) throw new Error(`Unknown product ${name}`);
  return entry.tags;
}

describe("seeded product tags", () => {
  it("derives budget and premium from the price quartile of each category", () => {
    for (const group of groups) {
      const inCategory = entries.filter((entry) => entry.group === group);
      const quarter = Math.floor(inCategory.length / 4);
      const priceOf = (entry: (typeof inCategory)[number]) =>
        entry.template.basePrice;
      const budget = inCategory.filter(({ tags }) => tags.includes("budget"));
      const premium = inCategory.filter(({ tags }) => tags.includes("premium"));
      const middle = inCategory.filter(
        ({ tags }) => !tags.includes("budget") && !tags.includes("premium"),
      );

      expect(budget.length).toBeGreaterThanOrEqual(quarter);
      expect(premium.length).toBeGreaterThanOrEqual(quarter);
      expect(middle.length).toBeGreaterThan(0);
      expect(Math.max(...budget.map(priceOf))).toBeLessThan(
        Math.min(...middle.map(priceOf)),
      );
      expect(Math.min(...premium.map(priceOf))).toBeGreaterThan(
        Math.max(...middle.map(priceOf)),
      );
      for (const entry of inCategory)
        expect(entry.tags.filter((tag) => tierTags.includes(tag))).toEqual(
          [priceTier(entry.template.basePrice, group.templates)].filter(
            (tier) => tier !== undefined,
          ),
        );
    }
  });

  it("keeps tags unique, capped and free of contradictions", () => {
    for (const { template, tags } of entries) {
      expect(new Set(tags).size, template.name).toBe(tags.length);
      expect(tags.length, template.name).toBeLessThanOrEqual(maxTags);
      expect(tags.length, template.name).toBeGreaterThan(0);
      expect(
        tags.includes("budget") && tags.includes("premium"),
        template.name,
      ).toBe(false);
    }
    expect(
      entries.filter(({ tags }) => tags.includes("starter-set")),
    ).toHaveLength(12);
  });

  it("only uses authored, tier, feature, marketing and starter tags", () => {
    const allowed = new Set([
      ...marketingTags,
      ...tierTags,
      ...featureTagNames,
      "starter-set",
    ]);
    for (const { template, tags } of entries)
      for (const tag of tags)
        expect(
          allowed.has(tag) || template.tags?.includes(tag),
          `${template.name}: ${tag}`,
        ).toBe(true);
  });

  it("gives every product one or two marketing tags unless the cap is reached", () => {
    for (const { template, tags } of entries) {
      const authored = template.tags ?? [];
      const drawn = tags.filter(
        (tag) => marketingTags.includes(tag) && !authored.includes(tag),
      );
      expect(drawn.length, template.name).toBeLessThanOrEqual(2);
      if (tags.length < maxTags)
        expect(drawn.length, template.name).toBeGreaterThanOrEqual(1);
    }
  });

  it("only gives feature tags that the product data supports", () => {
    for (const { category, template, tags } of entries) {
      const facts = describeProduct(template, category);
      for (const rule of featureRules.filter(({ tag }) => tags.includes(tag)))
        expect(
          rule.applies(facts) || template.tags?.includes(rule.tag),
          `${template.name}: ${rule.tag}`,
        ).toBe(true);
    }
  });

  it("tags products whose attributes or description state a feature", () => {
    for (const { template, tags } of entries) {
      // Feature tags come after authored and tier tags, so a full product may
      // not have room left for them.
      if (template.attrs.waterproof === true && tags.length < maxTags)
        expect(tags, template.name).toContain("waterproof");
      if (template.attrs.waterproof === false)
        expect(tags, template.name).not.toContain("waterproof");
    }
    expect(tagsOf("Kindle Paperwhite")).toContain("waterproof");
    expect(tagsOf("Rain Jacket Campus Edition")).toContain("waterproof");
    expect(tagsOf("Sony WH-1000XM5 Headphones")).toContain("wireless");
    expect(tagsOf("Lenovo Legion 5 Gaming Laptop")).toContain("gaming");
    expect(tagsOf("Down Vest Packable")).toContain("travel");
  });

  it("does not give tags to products that the data contradicts", () => {
    const allTags = (predicate: (name: string) => boolean) =>
      entries.filter(({ template }) => predicate(template.name));
    for (const { tags } of allTags((name) => /bottle|mug/i.test(name)))
      expect(tags).not.toContain("ergonomic");
    for (const { tags } of allTags((name) => /notebook|journal/i.test(name)))
      expect(tags).not.toContain("waterproof");
    for (const { tags } of entries.filter(
      ({ category }) => category === "software",
    ))
      expect(tags).not.toContain("gaming");
    expect(tagsOf("Winter Down Jacket Insulated")).not.toContain("waterproof");
    expect(tagsOf("Deuter Giga Bike Backpack 28L")).not.toContain("waterproof");
  });
});
