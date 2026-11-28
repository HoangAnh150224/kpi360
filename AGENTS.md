<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## KPI 360 – project rules

- All UI text, sample data, toasts and guides are Vietnamese; no landing page – `/` is the KPI dashboard. Why: product brief.
- Screens read the shared `store.ts` cache via `useDb()`/`useIx()` and write only through `update()` or `actions.ts`; Cloud handles persistence and local storage holds UI preferences only. Why: every chart/table derives from the same authenticated records.
- Never hard-code per-chart numbers; aggregate from staff, assignments and evaluations with `calc.ts` (`buildIx`, `periodScore`). Locked months use the `frozen` score on the evaluation so later config changes cannot alter them.
- Scoring rules live only in `src/lib/kpi/calc.ts` and are covered by `src/test/kpi-calc.test.ts`; update the test when a rule changes.
- Values the decrees fix (30/70, CC formulas and 25% penalty, 90/70/50 bands, 20%/25% caps, extra tasks outside the initial total) come from `LEGAL` in `calc.ts`, never from `config`; only unit-regulation choices are read from `config`. `src/lib/kpi/legal.ts` lists every rule as mandatory or unit-configured – update it with the code. Why: a config edit must not be able to break the decrees.
- `src/lib/kpi/testcases.ts` (`CASES`) is the single scoring test dataset, run by `src/test/kpi-cases.test.ts` and shown on the formula screen; add a case for every new scoring rule. `checks.ts` audits config and live data.
- Score/rank writes are guarded inside `actions.ts` (`denied`, `canEvaluate`, `rankViolations`), not only by disabled buttons. Why: wrong-authority or over-limit decisions must be refused even if the UI is bypassed.
- `AppShell` gates rendering on hydration, authentication and scoped Cloud data loading; do not read the store in loaders or SSR. Why: the cache is user-specific and browser-owned.
- Every menu entry is declared in `src/lib/kpi/menu.ts` and mapped to a component in `src/components/kpi/screens/registry.tsx` (single dynamic route `/$group/$slug`). Add both when adding a screen; never drop a menu from the brief.
- Role permissions come from `config.perms` via `can(db, action)` and data scope from `scopeStaff/managed/directReports` in `roles.ts`. System admin and HR must not get score-editing or rank-deciding rights.
- "Today" is the fixed demo date `DEMO_TODAY` in `format.ts`, not the real clock. Why: overdue/due-soon data must stay stable.
- Exports go through `src/lib/kpi/export.ts` (xlsx, csv, jsPDF with the embedded Be Vietnam Pro font, A4 print). Tables get them for free via `DataTable`'s `doc` prop.
- Colors only through tokens in `src/styles.css` (navy, primary teal, info blue, warning, destructive, chart-1..6).
- Dashboard charts, KPI cards, ranking table and drill-down dialogs all derive from the same filtered `rows`/`tasks` in `Dashboard.tsx` (`mkGroups`, `scoreBins` in `calc.ts`); a new widget must reuse them and open a detail list on click. Why: numbers must reconcile across widgets.
- Every workflow action in `actions.ts` changes the record status, writes an audit entry and notifies the affected person or role; `src/test/kpi-flow.test.ts` covers the chain assign → result → self-eval → leader → lock → decide → publish. Update it when a step changes. Why: status, KPI, notices and dashboard must move together.

## Cloud runtime
- Application persistence is Lovable Cloud `kpi_docs`, one JSONB row per domain record; browser screens retain the shared `store.ts`/`useDb` interface and send record diffs to authenticated server functions. Why: preserve linked calculations while making storage shared between accounts.
- All Cloud reads and writes validate protected `profiles` and `user_roles`, scope data through `guard.ts`, and reject unauthorized field changes server-side; admin role preview is read-only. Why: browser role selectors and storage are untrusted.
- Commit workflow diffs with `kpi_commit` using expected prior values; status, notifications and audit commit atomically, and conflicts reload authoritative data. Why: prevent lost updates and partially saved workflows.
- First admin setup requires the server-only `KPI_SETUP_CODE`; normal registration is disabled and administrators issue accounts. Why: an unconfigured public deployment must not allow anonymous admin takeover.
- Evidence files use the private `kpi-evidence` bucket, user-owned upload folders and server-checked expiring download links; record strings use the `kpi-file:` prefix. Why: preserve existing evidence arrays without exposing files publicly.
