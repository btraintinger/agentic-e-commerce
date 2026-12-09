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

/** Opens the shop and waits until both models are downloaded and warmed up. */
export async function openChat(page: Page) {
  await page.goto("/");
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
  reply: string;
  /** The tool call of the answer, or null if the model only replied. */
  call: ToolCall | null;
}

/** Sends one message and returns the reply and the tool call. */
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
  const reply = (await answer.locator("p").first().textContent())?.trim() ?? "";
  const pre = answer.getByTestId("tool-call");
  if ((await pre.count()) === 0) return { reply, call: null };
  const raw = (await pre.first().getAttribute("data-call")) ?? "";
  return { reply, call: JSON.parse(raw) as ToolCall };
}
