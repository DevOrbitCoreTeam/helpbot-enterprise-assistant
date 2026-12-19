# Open-Source Dependency & License Audit

All runtime and build dependencies added in `campusdesk-demo/` and `campusdesk-api/` are free and open-source (zero paid, commercial, or trial Telerik/Kendo packages).

| Package | Workspace | Purpose | License |
|---|---|---|---|
| `react`, `react-dom` | `campusdesk-demo` | UI framework | MIT |
| `react-router-dom` | `campusdesk-demo` | Client-side routing | MIT |
| `@apollo/client`, `graphql` | `campusdesk-demo` | GraphQL client | MIT |
| `@tanstack/react-table` | `campusdesk-demo` | Enterprise DataGrid (sort/filter/paginate/columns/CSV) | MIT |
| `lucide-react` | `campusdesk-demo` | Iconography | ISC |
| `vite`, `vitest`, `typescript` | Both | Build, test, typechecking | MIT / Apache-2.0 |
| `@apollo/server`, `express` | `campusdesk-api` | GraphQL & REST server | MIT |
| `prisma`, `@prisma/client` | `campusdesk-api` | ORM & MySQL migrations | Apache-2.0 |
| `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `multer`, `zod` | `campusdesk-api` | Security, uploads, validation | MIT |
| `better-sqlite3` | `campusdesk-api` | Legacy SQLite-to-MySQL migration reader | MIT |
