# FoodBridge backend

The NestJS API handles account registration, donor organizations, food categories, donations, NGO reservations, volunteer assignments, delivery records, and NGO reporting. See the [API reference](../docs/api.md) and [workflow guide](../docs/workflow.md).

## Local setup

Use Node.js 24.15+ (24.x) or 26.x, pnpm 12, and a running PostgreSQL server. The commands below run from `food-bridge/`.

1. Install the dependencies from the lockfile.

   ```bash
   cd food-bridge
   pnpm install --frozen-lockfile
   ```

2. Create a PostgreSQL database named `foodbridge_dev` and give your local PostgreSQL user permission to create the schema there.
3. Create `.env` in `food-bridge/` and fill in your database credentials. Generate a unique `JWT_SECRET` with `openssl rand -hex 32`.

   ```dotenv
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_USER=foodbridge
   DB_PASSWORD=replace-with-local-database-password
   DB_NAME=foodbridge_dev
   DB_SYNC=false
   JWT_SECRET=replace-with-generated-secret
   JWT_EXPIRY=2h
   PORT=3000
   ```

4. Build, apply the migrations, and start the server.

   ```bash
   pnpm build
   pnpm db:migrate
   pnpm start:dev
   curl -fsS http://localhost:3000/
   ```

   The root endpoint returns `Hello World!`. Open [Swagger UI](http://localhost:3000/apis) for interactive requests or [OpenAPI JSON](http://localhost:3000/apis-json) for the schema.

| Variable | Purpose |
| --- | --- |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection settings |
| `DB_PORT` | PostgreSQL port, defaults to `5432` |
| `DB_SYNC` | Enables automatic TypeORM schema changes when exactly `true`. Use it only on disposable or local development databases. |
| `JWT_SECRET` | Required bearer token signing secret of at least 32 bytes |
| `JWT_EXPIRY` | Required token lifetime with units, for example `2h` or `30m` |
| `PORT` | API port, defaults to `3000` |

## Try the API with demo data

The local Swagger demo seeds accounts for each role plus sample data for individual operations. Write examples can consume their sample records. Restart the server and reload Swagger to get fresh examples.

Create a dedicated local PostgreSQL database named `foodbridge_swagger_demo` under the development database user. Load the local connection settings before starting so the demo can check them at boot.

```bash
node --env-file=.env --run start:demo
```

Open [the demo at 127.0.0.1](http://127.0.0.1:3000/apis). The command selects the demo database, enables schema synchronization, binds to loopback, and signs demo tokens with a key generated at startup.

## Build and verify

```bash
pnpm build
pnpm lint
pnpm test
```

Create a dedicated PostgreSQL test database. When it uses the same local connection credentials as `.env`, run the migrations and tests with the database name set explicitly.

```bash
DB_NAME=foodbridge_test pnpm db:migrate
DB_NAME=foodbridge_test DB_SYNC=false pnpm test:e2e
```

The tests exercise account revocation, role access, concurrent reservation attempts, pickup windows, delivery confirmation and admin review, expiration, and confirmed delivery totals. Use the database environment variables above to select a different test server.

## Production startup and upgrades

Set `DB_SYNC=false` and configure the connection and JWT values in the service environment. Run `pnpm build` and `pnpm db:migrate` before starting with `pnpm start:prod`. Use `pnpm db:migrations` to inspect migration status. The migration role needs DDL permission and access to PostgreSQL's `uuid-ossp` extension.

If your database was created with `DB_SYNC=true` on the previous `partial-backend` release with donor organizations, run `pnpm db:baseline` once before `pnpm db:migrate`. The baseline command verifies the expected prior schema and records the initial migration. The upgrade preserves existing workflow records and corrects donations whose reservations already recorded pickup.

To provision the first admin outside the Swagger demo, supply `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PHONE`, and `ADMIN_PASSWORD` through the environment and run `pnpm admin:create` after applying migrations. The command hashes the password and requires an unused email and phone. The admin can then use the normal sign-in route.

## Source layout

| Path | Responsibility |
| --- | --- |
| `src/auth`, `src/users`, `src/*-profile` | Sign-in, accounts, role profiles, and volunteer availability |
| `src/admin`, `src/organizations`, `src/food-categories` | Account administration, donor approval, and category management |
| `src/donations`, `src/reservations` | Donation catalogue and NGO reservations |
| `src/ngo-volunteers`, `src/assignments` | NGO memberships and collection assignments |
| `src/delivery-records`, `src/ngo-reports` | Delivery confirmation, dispute review, and impact totals |
| `src/database` | PostgreSQL connection options and schema migrations |
| `src/swagger`, `test` | Local Swagger demo and end-to-end tests |
