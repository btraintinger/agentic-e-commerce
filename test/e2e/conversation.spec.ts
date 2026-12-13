import { conversation, type Turn } from "./prompt-cases";
import {
  cartCount,
  expect,
  openChat,
  send,
  test,
  type ToolCall,
} from "./support/chat-driver";

const matches = (call: ToolCall, { tool, input = {} }: Turn) =>
  call.tool === tool &&
  !call.error &&
  Object.entries(input).every(([key, value]) => call.input?.[key] === value);

test("the model uses the tools and the cart ends right", async ({
  chatPage: page,
}) => {
  await openChat(page);
  let toolOk = 0;
  let cartOk = 0;
  let cartChecked = 0;

  for (const turn of conversation) {
    await test.step(turn.message, async () => {
      const { reply, calls } = await send(page, turn.message);
      console.log(`> ${turn.message}\n  ${reply}\n  ${JSON.stringify(calls)}`);
      // The model may call more tools than needed; one fitting call is enough.
      const rightTool =
        turn.tool === null
          ? calls.length === 0
          : calls.some((call) => matches(call, turn));
      if (rightTool) toolOk++;
      expect.soft(rightTool, "tool and arguments").toBe(true);

      if (turn.cartCount !== undefined) {
        cartChecked++;
        const count = await cartCount(page);
        if (count === turn.cartCount) cartOk++;
        expect.soft(count, "items in the cart").toBe(turn.cartCount);
      }
    });
  }

  const summary = `${toolOk}/${conversation.length} right tool and arguments, ${cartOk}/${cartChecked} right carts`;
  console.log(summary);
  test.info().annotations.push({ type: "summary", description: summary });
});

test("a card click fills the cart and New keeps it", async ({
  chatPage: page,
}) => {
  await openChat(page);
  await send(page, "Show me headphones");
  await page
    .getByTestId("product-card")
    .first()
    .getByRole("button", { name: /^Add/ })
    .first()
    .click();
  await expect(page.getByTestId("cart-count")).toHaveText("1");
  await page.getByTestId("chat-new").click();
  await expect(page.getByTestId("chat-entry")).toHaveCount(0);
  // The cart is a side sheet in the header.
  await page.getByTestId("cart-open").click();
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
});

test("semantic searches are sent as POST with a vector", async ({
  chatPage: page,
}) => {
  await openChat(page);
  const request = page.waitForRequest(/products\.list/);
  await send(page, "Show me headphones");
  expect((await request).method()).toBe("POST");
  expect((await request).postData()).toContain("embedding");
});
