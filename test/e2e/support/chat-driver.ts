import path from "node:path";
import { chromium, expect, test as base, type Page } from "@playwright/test";

/** Persistent profile, so the downloaded model stays in the browser cache. */
const profileDir = path.join(import.meta.dirname, "..", ".chrome-profile");

export const test = base.extend<object, { chatPage: Page }>({
  chatPage: [
    async ({}, use) => {
      const context = await chromium.launchPersistentContext(profileDir, {
        channel: "chrome",
        headless: false,
        baseURL: "http://localhost:3000",
        args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan"],
      });
      const page = context.pages()[0] ?? (await context.newPage());
      await use(page);
      await context.close();
    },
    { scope: "worker" },
  ],
});

export { expect };

/** Opens the shop with a clean cart and waits until both models are ready. */
export async function openChat(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("webshop.cart"));
  await page.reload();
  const chat = page.getByTestId("chat");
  const timeout = 5 * 60_000;
  await expect(chat).toHaveAttribute("data-model-ready", "true", { timeout });
  await expect(chat).toHaveAttribute("data-search-state", "ready", { timeout });
}

export interface ToolCall {
  tool: string;
  input?: Record<string, unknown>;
  error?: string;
}

export interface ChatTurn {
  /** The last text of the answer. */
  reply: string;
  /** Every tool call of the answer, in order; empty if the model only replied. */
  calls: ToolCall[];
}

/** How many items the cart holds, from the badge of the cart button. */
export async function cartCount(page: Page): Promise<number> {
  const badge = page.getByTestId("cart-count");
  if ((await badge.count()) === 0) return 0;
  return Number((await badge.textContent()) ?? 0);
}

/** Sends one message and returns the reply and the tool calls. */
export async function send(page: Page, message: string): Promise<ChatTurn> {
  const answers = page.locator(
    '[data-testid="chat-entry"][data-role="assistant"]',
  );
  const before = await answers.count();
  await page.getByTestId("chat-input").fill(message);
  await page.getByTestId("chat-send").click();
  await expect(answers).toHaveCount(before + 1, { timeout: 2 * 60_000 });
  await expect(page.getByTestId("chat")).toHaveAttribute("data-busy", "false", {
    timeout: 2 * 60_000,
  });

  const answer = answers.nth(before);
  const replies = await answer.locator("p").allTextContents();
  const reply = replies.at(-1)?.trim() ?? "";
  const raw = await answer
    .getByTestId("tool-call")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-call") ?? ""),
    );
  return { reply, calls: raw.map((call) => JSON.parse(call) as ToolCall) };
}
