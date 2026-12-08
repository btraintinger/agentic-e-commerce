import { createTRPCClient, httpBatchLink, httpLink } from "@trpc/client";
import superjson from "superjson";
import { GET, POST } from "@/app/api/trpc/[trpc]/route";
import type { AppRouter } from "@/server/api/root";

export function client(
  headers?: Record<string, string>,
  batch = false,
  methodOverride?: "POST",
) {
  const link = batch ? httpBatchLink : httpLink;
  return createTRPCClient<AppRouter>({
    links: [
      link({
        url: "http://localhost/api/trpc",
        transformer: superjson,
        headers,
        methodOverride,
        fetch(url, options) {
          const request = new Request(url, options);
          return request.method === "GET" ? GET(request) : POST(request);
        },
      }),
    ],
  });
}
