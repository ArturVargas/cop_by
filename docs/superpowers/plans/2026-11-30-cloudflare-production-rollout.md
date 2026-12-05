# Cloudflare production rollout

User confirmed TuCOP Stellar enabled and authorized backend deployment/configuration. Cavos production/mainnet settings supplied. Keep feature branch; separate commits/push. No bank payment, transfer, or applicant creation authorized in this step.

- [x] Provision separate copby-ramp-production D1 and apply migrations; do not repoint staging.
- [x] Production build profile: public Cavos App ID/mainnet/production, HTTPS callback/origin. Preserve local/staging env and encryption keys. Isolated production keys only in ignored files and Worker secrets.
- [x] Add minimal scheduled-only Worker using internal service binding to existing authenticated reconciliation API, batch2, each minute. Red/green tests; no public scheduler endpoint.
- [x] Initial app rollout with payment gates off; validate identity/network/D1, unauthorized access denied, no secrets in public assets.
- [x] Register/reuse TuCOP on_off_ramp webhook for operation.updated. Persist returned signing secret immediately; never blind-retry endpoint creation (provider does not replay its secret).
- [x] Upload webhook secret, verify TuCOP signed test ping and rejected unsigned request; deploy reconciler and verify real execution.
- [x] Enable authorized TuCOP/wallet gates, verify capabilities/private readiness/root login; no funds moved. Record operational ids/evidence, commits/push.


Verified outcome: production D1 migrated; mainnet/production Cavos profile compiled; app home 200; wallet capabilities enabled/mainnet; TuCOP account readiness 200; private routes 401 without auth; signed TuCOP test ping delivered 202 and unsigned webhook rejected 401. Two real scheduled executions succeeded via service binding. 69 ramp tests, TypeScript and Cloudflare build passed. Public assets contain no backend secrets. Independent review found no blocker in rollout or manual-redirect correction. Interactive Cavos login/signing and a real small payment remain user-driven validation; no funds moved.

The initial external-node_modules build compiled but missed OpenNext runtime patches and produced HTTP 500. Rolled back immediately after diagnosis; a self-contained frozen installation restored correct patching, was verified in local workerd, and then deployed. Also corrected unsupported redirect:error in Workers to manual/non-success rejection, with red/green regression tests. Production gates were enabled only after canonical account readiness, webhook and real cron checks passed.
