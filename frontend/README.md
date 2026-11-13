# AlignMate frontend

See the [project README](../README.md) for the complete Docker setup and backend configuration.

For local development, use Node.js 22 and pnpm 10.13.1:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000. The backend must be running at http://localhost:8000/api.
To use another backend address, copy `.env.example` to `.env.local`, change
`NEXT_PUBLIC_API_BASE_URL`, and restart the frontend. Public environment variables
are embedded during `pnpm build`; rebuild after changing a production address.
Keep the model API key in the backend environment only.

```sh
pnpm lint
pnpm typecheck
pnpm build
pnpm start
```
