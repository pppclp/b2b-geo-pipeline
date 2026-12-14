# Dashboard targets (draft)
- Lead defaults to the current created month if no created-month filter was chosen. The Pipeline cohort retains its existing created/expected close filters. Channel chart uses the actual recorded won_at; missing dates are excluded and reported, not fabricated.
- Monthly targets are optional, with explicit exact month/type/scope records and separate personal and assigned ownership. No partial or inferred team target rollup. SM assignment for multi-region AE requires all that AE's region grants to fall within SM scope. Higher assigned role protects its target. Each update appends an immutable revision with actor and timestamp, including clearing. 
- Use editor-only prepareGeoMonthlyTargets on existing DB before deploying this Apps Script release. No other sheet changes. Never run setup().
- Draft: requires CI and live role/visual/performance UAT; no production changes yet.

## Font release blocker
The repository is public; the original Better Together files have not been published. Provision the approved web-embedding assets as `public/fonts/BetterTogether-Regular.otf`, `public/fonts/BetterTogether-Medium.otf`, and `public/fonts/BetterTogether-Bold.otf` only after confirming permission for public web distribution. CSS and weight mapping are prepared, but this is not an installed/verified font release. Validate actual browser requests, Thai mark clearance, dialogs, table values, and cross-page title alignment before merge. Do not release if fonts are missing.

## Production release decision
Keep existing production font stack for this release; Better Together is deferred until licensed web font assets are provisioned. Shared spacing, alignment and Thai-safe line heights remain. Includes PR #185 startup optimizations; deploy matching backend. Browser and role UAT still required.
