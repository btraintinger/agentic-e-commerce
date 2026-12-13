import type { OfferView, VariantView } from "@/agent/views";

const clothingSizes = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
  "XXXXL",
];

const acronyms = new Set([
  "ram",
  "ssd",
  "hdd",
  "usb",
  "hdmi",
  "cpu",
  "gpu",
  "os",
  "lcd",
  "led",
  "hd",
  "uhd",
  "nfc",
  "tv",
]);

/** "free_shipping" becomes "Free shipping" and "ram" becomes "RAM". */
export const label = (key: string) => {
  const text = key
    .replace(/[_-]+/g, " ")
    .trim()
    .split(" ")
    .map((word) =>
      acronyms.has(word.toLowerCase()) ? word.toUpperCase() : word,
    )
    .join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const valueText = (value: unknown) =>
  typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);

/** The words of the size attribute, else of the variant name. */
function sizeWords(variant: VariantView) {
  const size = variant.attributes.size;
  const text =
    typeof size === "string" || typeof size === "number"
      ? `${size}`
      : variant.name;
  return (
    text
      .toUpperCase()
      // "42,5" is a decimal; "1,000" and "38,39" are not.
      .replace(/\b(\d+),(\d)\b/g, "$1.$2")
      .split(/[^\p{L}\p{N}.]+/u)
      .filter(Boolean)
      .map((word) =>
        word.replace(/^(\d)XL$/, (_, n: string) => `${"X".repeat(Number(n))}L`),
      )
  );
}

function clothingRank(variant: VariantView) {
  const ranks = sizeWords(variant)
    .map((word) => clothingSizes.indexOf(word))
    .filter((rank) => rank >= 0);
  return ranks.at(-1);
}

function numericSize(variant: VariantView) {
  const numbers = sizeWords(variant)
    .filter((word) => /^\d+(\.\d+)?$/.test(word))
    .map(Number);
  return numbers.at(-1);
}

/**
 * Clothing sizes from XXS to XXXXL (also written 2XL to 4XL), numeric sizes
 * ascending, else the order the variants came in.
 */
export function sortVariants(variants: VariantView[]): VariantView[] {
  const sorted = (rank: (variant: VariantView) => number | undefined) => {
    const ranks = variants.map(rank);
    if (ranks.some((value) => value === undefined)) return undefined;
    return variants
      .map((variant, index) => ({ variant, index, rank: ranks[index] ?? 0 }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(({ variant }) => variant);
  };
  return sorted(clothingRank) ?? sorted(numericSize) ?? variants;
}

/** In-stock offers first, cheapest first, with the lowest in-stock price. */
export function summarizeOffers(rawOffers: OfferView[]) {
  const offers = [...rawOffers].sort(
    (a, b) =>
      Number(a.stock === "NO") - Number(b.stock === "NO") || a.price - b.price,
  );
  const inStock = offers.filter((offer) => offer.stock !== "NO");
  const lowest = inStock[0]?.price;
  const hasHigher =
    lowest !== undefined && inStock.some((other) => other.price !== lowest);
  return { offers, inStock, lowest, hasHigher };
}
