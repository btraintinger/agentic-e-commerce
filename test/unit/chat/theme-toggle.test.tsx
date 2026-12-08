// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderToggle() {
  return render(
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

test("offers light, dark and system, with system selected by default", async () => {
  const user = userEvent.setup();
  renderToggle();

  await user.click(screen.getByRole("button", { name: "Colour theme" }));

  expect(
    await screen.findByRole("menuitemradio", { name: "System" }),
  ).toBeChecked();
  expect(
    screen.getByRole("menuitemradio", { name: "Light" }),
  ).not.toBeChecked();
  expect(screen.getByRole("menuitemradio", { name: "Dark" })).not.toBeChecked();
});

test("choosing dark applies the dark class and remembers the choice", async () => {
  const user = userEvent.setup();
  renderToggle();

  await user.click(screen.getByRole("button", { name: "Colour theme" }));
  await user.click(await screen.findByRole("menuitemradio", { name: "Dark" }));

  expect(document.documentElement).toHaveClass("dark");
  expect(localStorage.getItem("theme")).toBe("dark");
});

test("a saved dark theme is applied, and light switches it back", async () => {
  localStorage.setItem("theme", "dark");
  const user = userEvent.setup();
  renderToggle();

  await user.click(screen.getByRole("button", { name: "Colour theme" }));
  expect(
    await screen.findByRole("menuitemradio", { name: "Dark" }),
  ).toBeChecked();
  await user.click(screen.getByRole("menuitemradio", { name: "Light" }));

  expect(document.documentElement).not.toHaveClass("dark");
  expect(localStorage.getItem("theme")).toBe("light");
});
