type Node = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
};

const NUMBER = String.raw`\d{1,3}(?:[.,\s ]\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?`;
const CURRENCY = "[€$£]";
const NUMERIC = new RegExp(
  `^[+\\-−]?\\s*(?:${CURRENCY}\\s*)?(?:${NUMBER})\\s*(?:${CURRENCY}|%)?$`,
);
const EMPTY = /^(?:[—–-]|n\/a)?$/i;

function text(node: Node): string {
  return node.type === "text"
    ? (node.value ?? "")
    : (node.children ?? []).map(text).join("");
}

function elements(node: Node, tagName: string): Node[] {
  return (node.children ?? []).filter((child) => child.tagName === tagName);
}

function rows(table: Node): Node[][] {
  return (
    table.children
      ?.filter(
        (child) => child.tagName === "thead" || child.tagName === "tbody",
      )
      .flatMap((section) =>
        elements(section, "tr").map((tr) => tr.children ?? []),
      )
      .map((cells) =>
        cells.filter((c) => c.tagName === "th" || c.tagName === "td"),
      ) ?? []
  );
}

function alignNumericColumns(table: Node, streaming: boolean) {
  const [head, ...body] = rows(table);
  if (!head) return;
  // The last row may still be typing, so it must not decide a column.
  const decided = streaming ? body.slice(0, -1) : body;
  head.forEach((headCell, column) => {
    if (headCell.properties?.style || headCell.properties?.align) return;
    const values = decided
      .map((row) => (row[column] ? text(row[column]) : "").trim())
      .filter((value) => !EMPTY.test(value));
    if (!values.length || !values.every((value) => NUMERIC.test(value))) return;
    for (const row of [head, ...body]) {
      const cell = row[column];
      if (cell) cell.properties = { ...cell.properties, dataNumeric: "" };
    }
  });
}

function walk(node: Node, streaming: boolean) {
  if (node.tagName === "table") alignNumericColumns(node, streaming);
  node.children?.forEach((child) => walk(child, streaming));
}

function create(streaming: boolean) {
  return () => (tree: Node) => walk(tree, streaming);
}

const variants = { true: create(true), false: create(false) };

/** Rehype plugin: right-aligns columns whose body cells are all numbers. */
export function rehypeAlignNumbers({ streaming }: { streaming: boolean }) {
  return variants[`${streaming}`];
}
