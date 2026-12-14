/** The shop tools of the model, one file each; all call the shared shop actions. */

import type { Shop } from "../shop";
import { addToCart } from "./add-to-cart";
import { clearCart } from "./clear-cart";
import { compareProducts } from "./compare-products";
import { listCategories } from "./list-categories";
import { removeFromCart } from "./remove-from-cart";
import { searchProducts } from "./search-products";
import { viewCart } from "./view-cart";

export const createShopTools = (shop: Shop) => ({
  listCategories: listCategories(shop),
  searchProducts: searchProducts(shop),
  compareProducts: compareProducts(shop),
  addToCart: addToCart(shop),
  removeFromCart: removeFromCart(shop),
  clearCart: clearCart(shop),
  viewCart: viewCart(shop),
});
