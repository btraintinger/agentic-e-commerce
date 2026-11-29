import nextEnv from "@next/env";
import { embedCatalog } from "@/catalog/embed-catalog";
import { connect } from "@/server/db";

nextEnv.loadEnvConfig(process.cwd(), true);

const url = process.env.DATABASE_URL_DIRECT;
if (!url)
  throw new Error("DATABASE_URL_DIRECT is required to embed the catalog");

const connection = connect(url, 1);
try {
  console.log(`Embedded ${await embedCatalog(connection.db)} products`);
} finally {
  await connection.close();
}
