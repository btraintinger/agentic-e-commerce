type HelloWorldCardProps = {
  text: string;
  /** Font size in pixels. */
  size: number;
};

export function HelloWorldCard({ text, size }: HelloWorldCardProps) {
  return (
    <div
      data-slot="hello-world-card"
      className="max-w-full overflow-x-auto rounded-xl border bg-card p-6 text-center font-bold text-card-foreground"
      style={{ fontSize: size }}
    >
      {text}
    </div>
  );
}
