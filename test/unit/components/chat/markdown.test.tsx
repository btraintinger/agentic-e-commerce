// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createChat } from "@shadcn/helpers/ai-sdk";
import { afterEach, expect, test } from "vitest";
import { Chat } from "@/components/chat/chat";
import { Markdown } from "@/components/chat/markdown";

afterEach(cleanup);

async function send(reply: string, message = "Hello") {
  const chat = createChat().user(message).assistant(reply);
  const user = userEvent.setup();
  render(<Chat transport={chat.transport({ delayMs: undefined })} />);
  await user.type(
    screen.getByRole("textbox", { name: "Message" }),
    `${message}{Enter}`,
  );
}

test("renders bold text of the assistant as strong", async () => {
  await send("This is **bold** text");

  expect(await screen.findByText("bold")).toHaveAttribute(
    "data-streamdown",
    "strong",
  );
  expect(document.body).not.toHaveTextContent("**");
});

test("renders a markdown list of the assistant as list items", async () => {
  await send("Options:\n\n- apples\n- pears\n");

  expect(await screen.findAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText("pears").closest("ul")).not.toBeNull();
});

test("renders the message of the user as markdown too", async () => {
  await send("Done", "Is **x** a list?");

  expect(await screen.findByText("Done")).toBeInTheDocument();
  expect(screen.getByText("x")).toHaveAttribute("data-streamdown", "strong");
});

test("renders fenced code with the native code block of Streamdown", async () => {
  await send("Run:\n\n```bash\nnpm install\n```\n");

  await waitFor(() =>
    expect(
      document.querySelector("[data-streamdown=code-block]"),
    ).not.toBeNull(),
  );
  const block = document.querySelector("[data-streamdown=code-block]");
  expect(block).toHaveAttribute("data-language", "bash");
  expect(block?.querySelector("pre code")).toHaveTextContent("npm install");
  expect(screen.queryByRole("button", { name: /copy/i })).toBeNull();
});

test("renders inline code with the native inline code of Streamdown", () => {
  render(<Markdown>{"Use `pnpm test` here"}</Markdown>);

  const code = screen.getByText("pnpm test");
  expect(code.tagName).toBe("CODE");
  expect(code).toHaveAttribute("data-streamdown", "inline-code");
  expect(document.querySelector("[data-streamdown=code-block]")).toBeNull();
});

test("renders headings, emphasis and links", () => {
  const { container } = render(
    <Markdown>
      {"# Title\n\n**b** and *i* and [site](https://example.com)\n"}
    </Markdown>,
  );

  expect(
    screen.getByRole("heading", { name: "Title", level: 1 }),
  ).toBeVisible();
  expect(container.querySelector("[data-streamdown=strong]")).toHaveTextContent(
    "b",
  );
  expect(container.querySelector("em")).toHaveTextContent("i");
  expect(screen.getByRole("button", { name: "site" })).toBeInTheDocument();
});

test("renders a markdown table as a table", () => {
  render(<Markdown>{"| A | B |\n|---|---|\n| 1 | 2 |\n"}</Markdown>);

  expect(screen.getAllByRole("columnheader")).toHaveLength(2);
  expect(screen.getByRole("cell", { name: "2" })).toBeInTheDocument();
});

test("renders a markdown table with the native table of Streamdown", () => {
  const { container } = render(
    <Markdown>{"| A | B |\n|---|---|\n| 1 | 2 |\n"}</Markdown>,
  );

  expect(screen.getByRole("columnheader", { name: "A" })).toHaveAttribute(
    "data-streamdown",
    "table-header-cell",
  );
  expect(screen.getByRole("cell", { name: "2" })).toHaveAttribute(
    "data-streamdown",
    "table-cell",
  );
  expect(
    container.querySelector("[data-streamdown=table-wrapper] table"),
  ).toHaveAttribute("data-streamdown", "table");
  expect(container.querySelector(".typeset-scroll")).toBeNull();
});

const align = (cell: HTMLElement) => cell.style.textAlign;

test("keeps the explicit alignment of a markdown table column", () => {
  render(<Markdown>{"| A | B |\n|:-:|--:|\n| x | y |\n"}</Markdown>);

  expect(align(screen.getByRole("cell", { name: "x" }))).toBe("center");
  expect(align(screen.getByRole("cell", { name: "y" }))).toBe("right");
});

test("right-aligns a column of numbers and prices, header included", () => {
  render(
    <Markdown>
      {
        "| Name | Price |\n|---|---|\n| Shoe | €94.90 |\n| Boot | 1,299 € |\n| Sock | — |\n"
      }
    </Markdown>,
  );

  expect(align(screen.getByRole("columnheader", { name: "Price" }))).toBe(
    "right",
  );
  expect(align(screen.getByRole("cell", { name: "€94.90" }))).toBe("right");
  expect(align(screen.getByRole("columnheader", { name: "Name" }))).toBe("");
  expect(align(screen.getByRole("cell", { name: "Shoe" }))).toBe("");
});

test("keeps a mixed column left-aligned", () => {
  render(
    <Markdown>
      {"| A | Days |\n|---|---|\n| x | 2–4 days |\n| y | 3 |\n"}
    </Markdown>,
  );

  expect(align(screen.getByRole("cell", { name: "3" }))).toBe("");
});

test("lets only fully arrived rows decide while streaming", () => {
  const table = "| A | N |\n|---|---|\n| x | 1 |\n| y | 2–4 days |\n";
  const { rerender } = render(<Markdown streaming>{table}</Markdown>);
  expect(align(screen.getByRole("cell", { name: "1" }))).toBe("right");

  rerender(<Markdown>{table}</Markdown>);
  expect(align(screen.getByRole("cell", { name: "1" }))).toBe("");
});

test("keeps a wide table inside its horizontal scroll container", () => {
  const { container } = render(
    <Markdown>{"| A | B |\n|---|---|\n| 1 | 2 |\n"}</Markdown>,
  );

  const scroll = container.querySelector(
    "[data-streamdown=table-wrapper] > div",
  );
  expect(scroll).toContainElement(
    container.querySelector("[data-streamdown=table]"),
  );
});
