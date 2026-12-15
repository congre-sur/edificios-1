# Security Specification — Predicación en Edificios

## 1. Data Invariants
1. **Strict Ownership Isolation**: All cloud collections live under `/users/{userId}/...` and are exclusively readable and writable by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or the bootstrapped admin (`olaftincho@gmail.com` with `email_verified == true`).
2. **Immutable Visit Ledger**: Records in `/users/{userId}/visitas/{visitaId}` cannot be updated or mutated after creation (`allow update: if false`), preserving auditability of all preaching attempts.
3. **Immutable Bell Identity**: `departamentos.uid`, `departamentos.edificio_id`, and `departamentos.portero_id` cannot be reassigned on `update`.
4. **Path ID & Payload Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars) and every string/list property has explicit `.size()` bounds.

## 2. Dirty Dozen Adversarial Payloads
1. Cross-user read/write to `/users/other_uid/edificios/e1` -> `PERMISSION_DENIED`.
2. Unauthenticated read or write -> `PERMISSION_DENIED`.
3. Unverified email (`email_verified: false`) even with admin email -> `PERMISSION_DENIED`.
4. Oversized document ID (>128 chars) or invalid characters (`../hack`) -> `PERMISSION_DENIED`.
5. Shadow field injection (`isAdmin: true`, `extraField: "x"`) on `edificios` create -> `PERMISSION_DENIED`.
6. Update attempt on immutable `visitas` document -> `PERMISSION_DENIED`.
7. Modifying `departamentos.uid` on `update` -> `PERMISSION_DENIED`.
8. Missing required `uid` or `portero_id` on `departamentos` create -> `PERMISSION_DENIED`.
9. Invalid `estado` enum (`"hacked"`) on `edificios` -> `PERMISSION_DENIED`.
10. Unbounded `resultados` array (`> 30` items) in `configuracion` -> `PERMISSION_DENIED`.
11. Oversized string (`nombre` > 160 chars) in `edificios` -> `PERMISSION_DENIED`.
12. Creating `departamentos` with `fila < 1` or `ancho < 1` -> `PERMISSION_DENIED`.
