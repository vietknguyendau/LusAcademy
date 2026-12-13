# LU's Academy

*Learn. Practice. Master.* This is the employee training platform for LU's Sandwiches. It's mobile-first and works in English, Vietnamese and Spanish.

It's built as a multi-tenant platform (every row is scoped by `organization_id`), with LU's as the first tenant.

**Start here:** [SETUP.md](SETUP.md)

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, RLS) · next-intl · React Hook Form + Zod · Vitest · Vercel

## Layout
```
supabase/migrations/     SQL schema, RLS policies, invite functions, storage (run in order)
tests/db/                Database security tests (RLS, tenant isolation, invites, certification rules)
messages/                UI strings: en, vi, es
src/proxy.ts             Session refresh + signed-out redirect (Next 16 "proxy")
src/lib/auth.ts          Data access layer: current member, role checks
src/lib/supabase/        server (acts as the user, RLS applies) · admin (service role, server-only)
src/app/login            Phone + SMS code sign-in
src/app/invite/[token]   QR/link invite acceptance
src/app/(app)/learn      Employee home
src/app/(app)/manage     Manager/owner overview + invite builder (QR codes)
src/app/(app)/me         Account + language
```

## Security model, in one paragraph
Permissions are enforced in Postgres, not in the UI. **Owners** manage everything in their organization. **Managers** see and act on employees who share one of their locations. **Employees** see only their own records and the published courses meant for them. Answer keys live in a separate table that employees have no policy on. Quiz attempts, progress, evaluations and the audit log are append-only. Certifications require an approving evaluation by someone other than the employee. Published course versions are frozen, so completion history never changes underneath anyone. Run `npm run test:db` to check all of this.

## Roadmap
- **Phase 1:** Foundation, auth, roles, design system ✅
- **Phase 2:** Employee dashboard, course pages, video playback, progress ✅
- Phase 3: Quiz engine, practical evaluations, certifications
- Phase 4: Manager dashboard, assignments, analytics
- Phase 5: Course builder, uploads, publishing
- Phase 6: Production hardening and pilot
