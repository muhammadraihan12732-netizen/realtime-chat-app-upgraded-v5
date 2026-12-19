# Observability add-on

This additive module records bounded in-memory request metrics without query strings or
user identifiers. `GET /diagnostics/live` returns process health metadata and
`GET /diagnostics/metrics` returns aggregate request counts, status classes, latency
summaries and the 20 busiest route templates.

Metrics reset on process restart and are per API instance. They are operational
diagnostics, not durable audit records. Keep these endpoints behind an internal
network or reverse-proxy access policy in production if operational metadata is
considered sensitive.
