# Additive Upgrade — RealTime Chat App v4

## Baseline preserved
The original archive was extracted and all original files were retained. New functionality
is isolated in new modules and the two integration points (`backend/src/app.ts` and
`src/app/layout.tsx`) receive only additive imports/registrations.

## Backend additions
- `backend/src/observability/metrics.ts`: bounded request counters, status classes,
  average latency and p95 latency, plus top route templates.
- `backend/src/observability/requestTelemetry.ts`: response-finish telemetry that excludes
  query strings and does not retain user identifiers.
- `backend/src/modules/diagnostics/diagnostics.routes.ts`: `/diagnostics/live` and
  `/diagnostics/metrics`.
- `backend/src/services/advancedCache.ts`: bounded process-local TTL/LRU cache helper.
- `backend/src/utils/queryControls.ts`: strict pagination/search/sort parsing helper.

## Frontend additions
- `src/components/experience/ExperienceEnhancer.tsx`: persisted Light/Dark/Auto mode,
  passive scroll progress, back-to-top control, and `/` search focus shortcut.
- `src/styles/experience-enhancements.css`: namespaced responsive polish, focus rings,
  glass controls, and reduced-motion support.
- `src/components/media/MediaGallery.tsx`: lazy media grid, image/video lightbox,
  keyboard navigation, captions, and graceful image failure state.

## New API endpoints
- `GET /diagnostics/live` — limited operational process summary.
- `GET /diagnostics/metrics` — aggregate in-memory HTTP metrics.

Both routes are rate-limited. For production deployments, additionally restrict
`/diagnostics` at the reverse proxy or network layer if operational metrics should be
internal-only. Metrics are per-process and reset after restart.

## Verification status
The archive's original documentation reports that the existing full application has
not yet been run end-to-end and that parts of Chat, Contacts, Groups, Tracking,
Analytics, and Admin still use sample data in live mode. This additive upgrade does not
claim to resolve those pre-existing integration gaps. Run the install, typecheck, build,
Prisma migration and integration steps from the main README in a configured Node 20+
and PostgreSQL/Redis environment before production deployment.
