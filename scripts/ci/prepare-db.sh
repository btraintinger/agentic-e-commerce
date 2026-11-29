#!/usr/bin/env bash
# Prepares the empty `webshop` database of the pgvector container
# $DB_CONTAINER (the CI service container, or a disposable one) for
# `pnpm test`, and caches it as .ci-cache/webshop.sql.gz.
#   1. Fails unless the database has no tables.
#   2. If the dump exists, restores it.
#   3. Otherwise, fails unless DATABASE_URL_DIRECT points at the port that the
#      container publishes, runs `pnpm db:migrate`, `pnpm db:seed` and
#      `pnpm db:embed`, and writes the dump.
# It does not check the result: `pnpm test` verifies the migrations, products
# and embeddings before it runs any test.
# Locally: DB_CONTAINER=<container> DATABASE_URL_DIRECT=<url> scripts/ci/prepare-db.sh
set -euo pipefail

cd "$(dirname "$0")/../.."
dump=.ci-cache/webshop.sql.gz
container=${DB_CONTAINER:?DB_CONTAINER must name the pgvector container}

# The runner has no psql, so run the client tools inside the container.
psql() { docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U webshop -d webshop "$@"; }

tables=$(psql --tuples-only --no-align --command \
  "select count(*) from information_schema.tables where table_schema in ('public', 'drizzle')")
if [ "$tables" != 0 ]; then
  echo "The webshop database in $container is not empty ($tables tables)" >&2
  exit 1
fi

if [ -f "$dump" ]; then
  echo "Restoring $dump"
  gunzip --stdout "$dump" | psql --quiet --output /dev/null
  exit 0
fi

url=${DATABASE_URL_DIRECT:?DATABASE_URL_DIRECT is required to migrate, seed and embed}
if [[ ! $url =~ @[^:/]+:([0-9]+)/webshop$ ]]; then
  echo "DATABASE_URL_DIRECT must end in host:port/webshop" >&2
  exit 1
fi
if ! docker port "$container" 5432/tcp | grep -q ":${BASH_REMATCH[1]}\$"; then
  echo "DATABASE_URL_DIRECT uses port ${BASH_REMATCH[1]}, which $container does not publish" >&2
  exit 1
fi

pnpm db:migrate
pnpm db:seed
pnpm db:embed

mkdir -p "$(dirname "$dump")"
docker exec "$container" pg_dump -U webshop --no-owner --no-privileges webshop |
  gzip > "$dump.tmp"
mv "$dump.tmp" "$dump"
echo "Wrote $dump"
