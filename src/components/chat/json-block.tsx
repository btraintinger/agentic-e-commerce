function formatJson(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? "";
}

type JsonBlockProps = {
  title: string;
  value: unknown;
  /** Shows the value as an error. */
  plain?: boolean;
};

export function JsonBlock({ title, value, plain = false }: JsonBlockProps) {
  return (
    <section
      className={
        plain
          ? "flex min-w-0 flex-col gap-1 text-destructive"
          : "flex min-w-0 flex-col gap-1"
      }
    >
      <h4 className="text-xs font-medium text-foreground">{title}</h4>
      <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 font-mono text-xs whitespace-pre-wrap">
        {formatJson(value)}
      </pre>
    </section>
  );
}
