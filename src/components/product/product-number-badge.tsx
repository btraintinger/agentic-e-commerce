import { Badge } from "@/components/ui/badge";

export function ProductNumberBadge({ number }: { number: number }) {
  return (
    <Badge variant="outline" aria-label={`Product ${number}`}>
      #{number}
    </Badge>
  );
}
