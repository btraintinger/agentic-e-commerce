import { readdirSync } from "node:fs";
import postgres from "postgres";
import { embeddingProfile } from "@/catalog/embedding-profile";

// The integration suites read the database that TEST_DATABASE_URL names. They
// never migrate, seed or embed it: `pnpm db:migrate && pnpm db:seed &&
// pnpm db:embed` do, and this check fails fast when they have not run.
async function problem(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const expected = readdirSync("drizzle", { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const applied = (
      await sql<
        { name: string }[]
      >`select name from drizzle.__drizzle_migrations`
    ).map(({ name }) => name);
    const missing = expected.filter((name) => !applied.includes(name));
    if (missing.length > 0) return `missing migrations ${missing.join(", ")}`;

    const [counts] = await sql<{ products: number; embeddings: number }[]>`
      select (select count(*) from products)::int as products,
        (select count(*) from product_embeddings
          where profile = ${embeddingProfile.id})::int as embeddings`;
    if (counts.products === 0) return "no products";
    if (counts.embeddings !== counts.products)
      return `${counts.embeddings} embeddings for ${counts.products} products`;
  } catch (error) {
    // The migrations table, or the database itself, does not exist.
    const code = (error as { code?: string }).code;
    if (code === "42P01" || code === "3F000" || code === "3D000")
      return "not migrated";
    throw error;
  } finally {
    await sql.end();
  }
}

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;

  const reason = await problem(url);
  if (reason) {
    const error = new Error(
      `TEST_DATABASE_URL is not prepared (${reason}). Run against it: pnpm db:migrate && pnpm db:seed && pnpm db:embed`,
    );
    error.stack = ""; // The message says it all, a stack trace would bury it.
    throw error;
  }
}
