import { conversation, type Turn } from "./prompt-cases";
import {
  expect,
  openChat,
  send,
  test,
  type ToolCall,
} from "./support/chat-driver";

const hasInput = (call: ToolCall | null, { input = {} }: Turn) =>
  Object.entries(input).every(([key, value]) => call?.input?.[key] === value);

test("the model picks the right tools", async ({ chatPage: page }) => {
  await openChat(page);
  let toolOk = 0;
  let inputOk = 0;

  for (const turn of conversation) {
    await test.step(turn.message, async () => {
      const { reply, call } = await send(page, turn.message);
      console.log(`> ${turn.message}\n  ${reply}\n  ${JSON.stringify(call)}`);
      const rightTool = (call?.tool ?? null) === turn.tool;
      if (rightTool) toolOk++;
      const rightInput = rightTool && !call?.error && hasInput(call, turn);
      if (rightInput) inputOk++;
      expect.soft(call?.tool ?? null, "tool").toBe(turn.tool);
      expect.soft(rightInput, "arguments").toBe(true);
    });
  }

  const total = conversation.length;
  const summary = `${toolOk}/${total} right tool, ${inputOk}/${total} right tool and arguments`;
  console.log(summary);
  test.info().annotations.push({ type: "summary", description: summary });
});

test("a card click fills the cart and New keeps it", async ({
  chatPage: page,
}) => {
  await openChat(page);
  await send(page, "Show me headphones");
  await page.getByTestId("product-card").first().getByRole("button").click();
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
