/** The stock rule of the cart, shared by the server validation and the client. */

export type StockLevel = "NO" | "LITTLE" | "ALOT";

/** The most items of an offer one cart may hold at this stock level. */
export function maxQuantity(stock: StockLevel): number {
  if (stock === "NO") return 0;
  if (stock === "LITTLE") return 10;
  return 9999;
}
