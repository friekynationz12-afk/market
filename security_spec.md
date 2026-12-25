# KISAKYE MARKET Security Specification

## 1. Data Invariants

1. Every seller storefront document at `/sellers/{sellerId}` MUST have `sellerId == request.auth.uid == ownerId`, and start with `status == 'pending'`.
2. Public seller profiles (`/sellers/{sellerId}`) NEVER contain PII (`email`, `phone`, `whatsapp`, `idNumber`, `payoutAccount`, `physicalAddress`).
3. Private verification records (`/sellers/{sellerId}/private/verification`) can only be read or written by the owning seller (`request.auth.uid == sellerId`) or a verified admin (`isAdmin()`), and cannot be listed.
4. A seller verification doc MUST be created atomically alongside its parent `/sellers/{sellerId}` document (`existsAfter`).
5. A seller CANNOT self-approve (`status` transitions from `pending`/`needs_info` to `approved` or `rejected` are restricted strictly to `isAdmin()`).
6. A seller's product listing (`/products/{productId}`) MUST reference an existing parent `/sellers/{request.auth.uid}` document on create (`exists`), and `ownerId` is immutable.
7. All timestamps (`createdAt`, `updatedAt`, `submittedAt`) MUST equal `request.time`.
8. Unverified emails (`request.auth.token.email_verified != true`) are denied all write operations.

## 2. Dirty Dozen Adversarial Payloads

1. **Self-Approval Escalation**: Creating `/sellers/{uid}` with `status: "approved"`. Expected: `PERMISSION_DENIED`.
2. **Ghost Field Injection (Shadow Write)**: Creating `/sellers/{uid}` with extra field `isVerified: true`. Expected: `PERMISSION_DENIED`.
3. **Owner Spoofing**: Creating `/sellers/{otherUid}` with `ownerId: otherUid`. Expected: `PERMISSION_DENIED`.
4. **PII Leak Read**: Non-owner authenticated user calling `get` on `/sellers/{victimUid}/private/verification`. Expected: `PERMISSION_DENIED`.
5. **Unauthenticated Verification Read**: Guest calling `get` on `/sellers/{victimUid}/private/verification`. Expected: `PERMISSION_DENIED`.
6. **Status Tampering on Update**: Seller updating their own `/sellers/{uid}` to set `status: "approved"`. Expected: `PERMISSION_DENIED`.
7. **Orphaned Product Creation**: Signed-in user without a `/sellers/{uid}` doc creating `/products/{pid}`. Expected: `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating `/products/{1500_char_id}` or `/products/bad$id!`. Expected: `PERMISSION_DENIED`.
9. **Value Poisoning**: Updating product `priceUgx` to `-500` or string `"1000"`. Expected: `PERMISSION_DENIED`.
10. **Forged Timestamp**: Creating `/sellers/{uid}` with client timestamp `createdAt: "2020-01-01T00:00:00Z"`. Expected: `PERMISSION_DENIED`.
11. **Immutable Field Overwrite**: Updating `/sellers/{uid}` to change `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
12. **Unverified Admin Spoof**: Token with `email: "friekynationz12@gmail.com"` and `email_verified: false` reading another seller's verification doc. Expected: `PERMISSION_DENIED`.
