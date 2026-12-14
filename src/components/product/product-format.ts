import { attributeText, type OfferView } from "@/agent/views";

export { sortVariants } from "@/agent/views";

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

export const valueText = attributeText;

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
