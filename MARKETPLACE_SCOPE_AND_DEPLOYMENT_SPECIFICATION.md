# Marketplace Scope and Deployment Specification

**Version:** 1.0  
**Status:** Pending backend, frontend, and product validation  
**Audience:** Product, frontend, backend, QA, technical lead, and DevOps  
**Mobile contract:** `MARKETPLACE_MOBILE_API_CONTRACT_V1.md`

This is the master technical document for the implemented Marketplace scope. It records the actual registered routes, controller behavior, frontend integration, workflow requirements, and deployment specification. It does not claim that pending or inconsistent behavior is production-ready.

## 1. Scope

The Marketplace supports:

- Client/requester requirement publication.
- Supporting document metadata and base64 attachment storage.
- Advocate opportunity discovery and bidding.
- Razorpay order creation and payment verification.
- Held payments until client approval and settlement.
- Advocate draft and revision submissions.
- Client revision requests and advocate decisions.
- General refund requests and cancellation after an unanswered revision.
- Workspace messages and workflow notifications.
- Payment receipts.
- Admin settlement, refund processing, advocate wallet credit, and full-balance withdrawal.

The following are not implemented as separate Marketplace APIs:

- Edit an already published requirement.
- Dedicated draft preview endpoint.
- Dedicated draft download endpoint.
- Mobile push-notification delivery.
- Draft deletion.

## 2. Source of Truth

| Area | Source |
| --- | --- |
| Route registration | `src/routes/marketplaceRoutes.js` |
| Webhook registration | `App.js`, `src/routes/marketplaceWebhookRoute.js` |
| Controller behavior | `src/controllers/marketplaceController.js` |
| JWT middleware | `src/middleware/authorization.js` |
| Frontend Marketplace integration | `Juristbot-Dev-final/src/components/marketplace/Marketplace.js` |
| Frontend styling | `Juristbot-Dev-final/src/components/marketplace/marketplace.css` |

The backend registers exactly **30 authenticated Marketplace routes**. The backend separately registers exactly **1 server-only Razorpay webhook route**, making 31 registered endpoints in the combined Marketplace surface. The mobile document lists the 30 authenticated routes and intentionally excludes the webhook.

## 3. Roles and Authorization

The `/marketplace` router is mounted behind JWT authorization. The middleware populates `req.userId`, `req.role`, and `req.email`. Most non-admin Marketplace controllers accept any authenticated role and then apply ownership or payment checks; they do not independently require a named `client` or `advocate` role.

Only `/marketplace/admin/*` controllers consistently call the admin-role check:

```text
req.role === "admin"
```

The following role labels are product intent, not universal middleware enforcement:

| Role | Intended capabilities |
| --- | --- |
| Requester/client | Publish requirements, review bids, pay, review drafts, request revisions, approve final draft, request refunds/cancellation, send messages |
| Advocate | Browse available requirements, bid, submit drafts, decide revisions, receive settlement and withdraw wallet balance |
| Admin | Inspect Marketplace records, settle held payments, approve/reject refunds, review advocate drafts |

## 4. Route Inventory

### 4.1 Authenticated Marketplace routes: 30

| # | Method | Endpoint | Controller |
| ---: | --- | --- | --- |
| 1 | POST | `/marketplace/requirements` | `publishRequirement` |
| 2 | POST | `/marketplace/requirements/:id/payment/order` | `createMarketplacePaymentOrder` |
| 3 | POST | `/marketplace/requirements/:id/payment/verify` | `verifyMarketplacePayment` |
| 4 | POST | `/marketplace/requirements/:id/revisions` | `requestMarketplaceRevision` |
| 5 | POST | `/marketplace/requirements/:id/revisions/:requestId/decision` | `decideMarketplaceRevision` |
| 6 | POST | `/marketplace/requirements/:id/cancel` | `cancelMarketplaceOrder` |
| 7 | POST | `/marketplace/requirements/:id/payment/decision` | `recordMarketplaceClientApproval` |
| 8 | POST | `/marketplace/requirements/:id/payment/settle` | `settleMarketplacePayment` |
| 9 | GET | `/marketplace/notifications` | `getNotifications` |
| 10 | PATCH | `/marketplace/notifications/:id/read` | `markNotificationRead` |
| 11 | GET | `/marketplace/notifications/:id/receipt` | `downloadMarketplaceReceipt` |
| 12 | GET | `/marketplace/wallet` | `getAdvocateWallet` |
| 13 | POST | `/marketplace/wallet/withdraw` | `withdrawAdvocateWallet` |
| 14 | GET | `/marketplace/requirements/mine` | `getMyRequirements` |
| 15 | GET | `/marketplace/requirements` | `getPublishedRequirements` |
| 16 | GET | `/marketplace/requirements/:id` | `getRequirement` |
| 17 | GET | `/marketplace/requirements/:id/messages` | `getMarketplaceMessages` |
| 18 | POST | `/marketplace/requirements/:id/messages` | `sendMarketplaceMessage` |
| 19 | POST | `/marketplace/requirements/:id/refund` | `requestMarketplaceRefund` |
| 20 | POST | `/marketplace/requirements/:id/bids` | `submitBid` |
| 21 | POST | `/marketplace/requirements/:id/draft` | `submitDraft` |
| 22 | GET | `/marketplace/requirements/:id/drafts` | `getDraftSubmissions` |
| 23 | POST | `/marketplace/requirements/:id/events` | `createWorkflowNotification` |
| 24 | GET | `/marketplace/admin/users` | `getAdminMarketplaceUsers` |
| 25 | GET | `/marketplace/admin/requirements` | `getAdminMarketplaceRequirements` |
| 26 | GET | `/marketplace/admin/workers` | `getAdminMarketplaceWorkers` |
| 27 | GET | `/marketplace/admin/transactions` | `getAdminMarketplaceTransactions` |
| 28 | GET | `/marketplace/admin/settlements` | `getAdminMarketplaceSettlements` |
| 29 | GET | `/marketplace/admin/advocates/:advocateId/drafts` | `getAdminAdvocateDrafts` |
| 30 | POST | `/marketplace/admin/settlements/:id/action` | `adminSettleMarketplacePayment` |

### 4.2 Server-only webhook: 1

```http
POST /webhooks/razorpay/marketplace/
```

`App.js` mounts this route with `express.raw({ type: 'application/json', limit: '1mb' })`. It validates `x-razorpay-signature` and handles `payment.captured`, `payment.failed`, `refund.processed`, `transfer.processed`, and `transfer.failed`. It returns `{ "received": true }` for accepted/unknown events. It does not create wallet credits or settlement records. It is not a mobile API.

## 5. Requirements and File Model

### 5.1 Client supporting documents

The frontend sends each supporting file with:

```json
{
  "name": "lease-instructions.pdf",
  "size": 245760,
  "type": "application/pdf",
  "dataUrl": "data:application/pdf;base64,..."
}
```

The frontend sends the array as both `files` and `fileMetadata`. The backend validator reads `fileMetadata`, while the publish controller persists `files`. This is an actual implementation detail and should be normalized in a future backend change; the current mobile contract documents both fields.

Requirement validation:

| Rule | Current behavior |
| --- | --- |
| Extensions | PDF, DOC, DOCX |
| MIME types | PDF, `application/msword`, DOCX MIME |
| File count | Maximum 5 |
| Total size | Maximum 50 MB |
| File size | Positive integer required in metadata |
| Duplicate | Same normalized name and size rejected |
| Format key | Publish validator checks `formats.doc` and `formats.pdf`; it does not check `formats.docx` |

The `files` payload is stored as JSON and is not content-validated by the publish controller beyond the separate `fileMetadata` validation. `dataUrl` is a frontend field and is not required by the validator.

### 5.2 Advocate final drafts and revisions

Final draft submissions use `POST /marketplace/requirements/:id/draft` and accept only `.pdf` and `.docx` names. The preferred request is:

```json
{
  "files": [
    {
      "fileName": "lease-draft.pdf",
      "fileType": "application/pdf",
      "fileData": "data:application/pdf;base64,..."
    },
    {
      "fileName": "lease-draft.docx",
      "fileType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "fileData": "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,..."
    }
  ]
}
```

The implementation accepts a top-level single-file compatibility body. It validates the submitted file names against requested formats, requires a held payment, and limits submissions to initial draft plus revision allowance. DOCX conversion to PDF is attempted with LibreOffice; failure does not reject the original draft.

There is no delete, preview, or dedicated download route. Draft retrieval returns stored `file_data`, `pdf_file_data`, and `additional_files`; mobile/UI preview and download behavior must use those fields and handle large base64 responses appropriately.

## 6. Workflow and Business Rules

1. Client publishes a requirement.
2. Advocate submits a positive bid. Duplicate bid rows are updated.
3. Client creates an order for a selected bid.
4. Client verifies Razorpay payment. The selected bid becomes accepted; other bids are rejected; payment becomes `paid_held`.
5. Advocate submits the initial draft.
6. Client can request a revision only after the preceding draft exists and only while allowance remains.
7. Advocate accepts or rejects the revision request. Rejection cancels the order into refund-pending state.
8. Client can cancel after an unanswered revision request exceeds 24 hours, provided no later draft exists.
9. Client approval at `/payment/decision` changes requirement status to `awaiting_admin_settlement` and notifies advocate/admin.
10. Admin release through `/admin/settlements/:id/action` credits the wallet in the DB/test settlement path.
11. Advocate withdrawal takes the full available wallet balance and marks related transfers processed.

### 6.1 Payment and refund calculations

| Scenario | Current calculation | Status |
| --- | --- | --- |
| Normal payment | Commission 20%; advocate payout 80% | Implemented in order creation and admin release |
| ₹200 normal payment | ₹40 commission; ₹160 payout | Implemented |
| ₹300 normal payment | ₹60 commission; ₹240 payout | Implemented |
| Cancellation after 24-hour unanswered revision | 90% refund; 10% fee; zero payout | Implemented |
| Advocate rejects revision | 90% refund; 10% fee; zero payout | Implemented |
| Dissatisfied settlement | Refunds commission amount (20%); pays 60% advocate payout | Implemented in `/payment/settle`, but caller/role behavior is inconsistent |
| Admin post-draft `approve_refund` | 20% refund; 60% payout | Implemented, product policy not approved |
| Admin `reject_refund` | Refund request status changes to rejected in normal settlement path | Exact financial policy requires confirmation |

The 90% cancellation refund is verified in both memory and DB cancellation code. A 5% fee/₹190 refund is not implemented.

### 6.2 Status values observed in source

| Domain | Values observed |
| --- | --- |
| Requirement | `published`, `draft_in_review`, `revision_requested`, `revision_submitted`, `full_draft_completed`, `revision_accepted`, `awaiting_admin_settlement`, `completed`, `refund_requested`, `cancelled_refund_pending`, `cancelled_refunded` |
| Payment | `pending_payment`, `paid_held`, `completed`, `partially_refunded`, `cancelled_refund_pending`, `cancelled_refunded`, `failed` |
| Revision | `pending`, `accepted`, `rejected` |
| Refund | `requested`, `processing`, `processed`, `approved`, `rejected` |
| Transfer | `not_ready`, `processed`, `failed` |
| Withdrawal | `Pending`, `Completed`, `Failed` in different provider/database paths |

Unknown future values must be handled safely by clients.

## 7. Notifications and Email

Database notifications are created for requirement publication, bids, payment completion, bidding acceptance/rejection, drafts, revisions, refunds, cancellation, approval, and payment release. `GET /marketplace/notifications` enriches records with payment order ID, payment amount, payment method, requirement title, metadata, `is_read`, and `can_download_receipt`.

Revision and cancellation paths send emails through the configured SMTP transport. If SMTP configuration is absent, the helper returns without sending; this is implemented silent no-op behavior. The API does not implement mobile push notifications.

Overdue revision requests are expired when notifications, messages, requirements, or revision operations are read. Cancellation sends notifications to client, advocate, and admin notification user; DB mode also looks up configured admin/user emails with demo fallbacks.

## 8. Frontend Integration Audit

The active Marketplace implementation is `Juristbot-Dev-final/src/components/marketplace/Marketplace.js`.

Verified frontend payloads:

| Operation | Payload/behavior |
| --- | --- |
| Publish | Form values plus `formats`, `files`, `fileMetadata`; file entries include `name`, `size`, `type`, `dataUrl` |
| Bid | `{ "amount": Number(value) }` |
| Payment order | `{ "bidId": number }` |
| Payment verify | Razorpay order/payment/signature fields; local mode may fabricate DEV values |
| Draft | Top-level first file plus `files[]` with `fileName`, `fileType`, `fileData` |
| Revision | `{ "reason": string }` |
| Revision decision | `{ "decision": string, "reason": string }` |
| Cancellation | No meaningful request body |
| General refund | `{ "reason": string, "comments": string }` |
| Client approval | Calls `/payment/decision`; request body is not consumed by backend |
| Admin settlement | `{ "action": string, "confirmed": true }` |
| Wallet withdrawal | `{ "confirm": true }`, ignored by backend |

Frontend polls notifications approximately every five seconds. It expects arrays for lists and consumes draft `file_data`, `pdf_file_data`, and `additional_files` fields.

Known frontend/backend product gaps:

- Frontend labels some `draft_in_review` records as completed even though the backend uses that state for initial review.
- Frontend may provide download aliases beyond the backend’s actual base64 fields.
- No inspected frontend request calls the workflow-events endpoint, direct `/payment/settle`, receipt download, or mark-read endpoint.
- The active frontend config must be checked to ensure production uses `https://api.juristbot.ai`, not a local `:3002` fallback.

## 9. Deployment Specification

This section describes deployment requirements only. It does not perform deployment.

### 9.1 Frontend

The frontend is Create React App. Production build commands are:

```text
npm install
npm run build:prod
```

The build output is `build/`. Hosting must serve `index.html` for client-side routes, serve assets over HTTPS, and provide the production API base URL through the approved production environment/configuration. The branch name `final-marketpalce` is preserved exactly as supplied.

### 9.2 API

The backend is Node.js/Express. Production command:

```text
npm install
npm run start:prod
```

`start:prod` loads `.env.Prod` and starts `App.js`. The API listens on `PORT` or its default port. The reverse proxy/load balancer must terminate HTTPS and forward requests to the Node process.

Health endpoint:

```http
GET /
```

Expected response:

```json
{ "message": "🟢 JuristBot API server is running." }
```

The health response contains an existing emoji in source; operational logs and documentation should preserve UTF-8.

### 9.3 CORS

Production origins configured in `.env.Prod` are:

```text
CORS_ORIGIN_CLIENT=https://juristbot.ai,https://www.juristbot.ai,https://juristbot.in
CORS_ORIGIN_ADMIN=https://admin.juristbot.ai
```

Do not include local origins in production. The API allows `Content-Type` and `Authorization`, enables credentials, and handles OPTIONS preflight.

### 9.4 Runtime dependencies

Production requirements verified from source include:

- Node.js runtime and npm dependencies from `package.json`.
- MySQL for Marketplace tables and wallet/withdrawal data.
- MongoDB for broader application services unless DB-only mode is deliberately configured.
- Vault authentication for production database/provider secrets.
- Razorpay for orders, payment verification, refunds, and Route transfers.
- SMTP provider for revision/cancellation email behavior.
- LibreOffice or approved equivalent if DOCX-to-PDF conversion is required.
- Process supervision such as PM2 or the hosting platform equivalent.
- HTTPS reverse proxy and approved CORS origins.

### 9.5 Environment names, not secret values

The following names are referenced by source. Values must be supplied through the approved secret manager and must not be committed or shared with mobile developers:

```text
NODE_ENV
PORT
CORS_ORIGIN_CLIENT
CORS_ORIGIN_ADMIN
VAULT_ENDPOINT
ROLE_ID
SECRET_ID
MOUNT_POINT
MYSQL_SECRET_PATH
MONGODB_URL_PATH
RAZORPAY_KEY
RAZORPAY_CHECKOUT_KEY_ID
RAZORPAY_ROUTE_ACCOUNT_ID
JWT_SECRET_KEY
EMAIL_HOST
EMAIL_USERNAME
EMAIL_USERPASSWORD
FROM_EMAIL
CLIENT_URL
AWS_KEY
ECOURT_SYNC_ENABLED
ECOURT_SYNC_CRON
ECOURT_SYNC_TZ
```

Never include actual Vault IDs, passwords, JWT secrets, Razorpay secrets, AWS credentials, SMTP passwords, or production logs in this document.

### 9.6 Razorpay and webhook

- Payment signature verification is server-side.
- Webhook signature verification uses raw JSON and `x-razorpay-signature`.
- Live normal release requires `RAZORPAY_ROUTE_ACCOUNT_ID` and valid linked account configuration.
- Live withdrawal transfers each eligible completed payment through Razorpay Route and then marks the wallet/withdrawal records completed.
- Test mode may create `DEV_ORDER_*`, `DEV_REFUND_*`, and `DEV_TRANSFER_*` references.
- The webhook updates payment/transfer states but does not create wallet credits or settlement records.

### 9.7 File and body limits

`App.js` configures `express.json({ limit: '80mb' })`. Marketplace validation limits supporting requirement metadata to five files and 50 MB total. Final draft validation does not define an independent aggregate byte limit in `submitDraft`; transport/body capacity therefore remains a deployment concern and should be explicitly tested before large mobile base64 uploads.

### 9.8 Data and operational controls

- Run database schema initialization/compatibility checks before enabling Marketplace traffic.
- Back up MySQL and verify restore procedures.
- Monitor 4xx/5xx rates, payment verification, webhook failures, settlement changes, wallet ledger changes, and withdrawal failures.
- Do not log base64 file data or authorization/payment secrets.
- Configure restart-on-failure and graceful termination.
- Validate CORS, JWT expiry, admin role enforcement, and HTTPS from the production client and admin origins.

## 10. Validation Checklist

### Contract validation

- [ ] Verify all 30 authenticated routes against deployed registration.
- [ ] Verify the separate webhook signature and raw-body behavior.
- [ ] Confirm `formats.doc` versus `formats.docx` normalization decision.
- [ ] Confirm whether `files` and `fileMetadata` can be reduced to one field.
- [ ] Confirm database JSON columns are returned as strings or parsed objects in production.
- [ ] Confirm `/payment/settle` intended caller and fix admin/client ID mismatch before production.
- [ ] Confirm dissatisfaction and post-draft refund commercial policy.
- [ ] Confirm `reject_refund` financial behavior.
- [ ] Confirm `deliveryTime` format.

### End-to-end Marketplace validation

- [ ] Publish requirement with no attachments.
- [ ] Publish requirement with PDF and DOCX supporting metadata.
- [ ] Verify format mismatch and 50 MB validation errors.
- [ ] Submit/update bid.
- [ ] Create and verify Razorpay test order.
- [ ] Confirm selected bid accepted and other bids rejected.
- [ ] Submit PDF-only, DOCX-only, and PDF+DOCX final drafts.
- [ ] Confirm DOCX conversion behavior when LibreOffice is present and absent.
- [ ] Request revision, accept revision, and reject revision.
- [ ] Confirm 24-hour cancellation and 90% refund calculation.
- [ ] Confirm client approval moves to `awaiting_admin_settlement`.
- [ ] Validate admin release, wallet credit, and full-balance withdrawal.
- [ ] Validate receipt PDF and notification read state.
- [ ] Validate webhook events and idempotent state handling.

## 11. Pending Product and Implementation Decisions

1. Normalize the publish format key to either `doc` or `docx`; current publish validation requires `doc` while draft matching accepts both.
2. Decide whether supporting file data should be stored in `files`, `fileMetadata`, or a separate upload object; current frontend sends both.
3. Add or explicitly reject a dedicated requirement-edit endpoint.
4. Add a dedicated draft preview/download endpoint or formally accept base64 draft retrieval.
5. Resolve `/payment/settle` admin role versus `client_user_id` lookup behavior.
6. Define the exact dissatisfied decision API for the client, if distinct from admin settlement.
7. Approve post-draft refund and `reject_refund` financial policies.
8. Add request-body validation to wallet withdrawal if `confirm` is intended to be mandatory.
9. Decide whether mobile push notifications are required; current implementation provides database notifications and selected SMTP emails only.
10. Confirm production behavior with real Razorpay linked accounts before enabling transfers.

## 12. Security

Do not commit or distribute `.env` files, Vault credentials, JWT secrets, database credentials, Razorpay keys/secrets, AWS credentials, SMTP passwords, or logs containing tokens, payment identifiers, or file contents. Use HTTPS for all clients, payment calls, file submissions, receipts, and admin operations.
