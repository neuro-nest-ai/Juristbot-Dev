# Legal Marketplace API

## Base URL

Replace the placeholder with the deployed staging or production URL:

```text
https://<marketplace-api-host>
```

Local development only:

```text
http://localhost:3002
```

## Authentication

All Marketplace endpoints require a valid JWT unless stated otherwise.

```http
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

## Requirements and Bids

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/marketplace/requirements` | Publish a legal drafting requirement |
| `GET` | `/marketplace/requirements` | List available published requirements |
| `GET` | `/marketplace/requirements/mine` | List the authenticated user's requirements |
| `GET` | `/marketplace/requirements/:id` | Get requirement details and bids |
| `POST` | `/marketplace/requirements/:id/bids` | Submit or update a bid |

### Submit a Requirement

```http
POST /marketplace/requirements
```

```json
{
  "title": "Commercial Lease Agreement",
  "description": "Prepare a comprehensive commercial lease agreement.",
  "requiredBy": "2026-10-15",
  "deliveryTime": "18:00",
  "revisionAttempts": 2,
  "notes": "Include renewal, termination and indemnity clauses.",
  "formats": { "doc": true, "pdf": true },
  "files": []
}
```

### Submit a Bid

```http
POST /marketplace/requirements/:id/bids
```

```json
{ "amount": 2000 }
```

## Payments

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/marketplace/requirements/:id/payment/order` | Create a Razorpay order |
| `POST` | `/marketplace/requirements/:id/payment/verify` | Verify a completed payment |
| `POST` | `/marketplace/requirements/:id/payment/decision` | Approve or reject the final draft |
| `POST` | `/marketplace/requirements/:id/payment/settle` | Process settlement decision |
| `GET` | `/marketplace/wallet` | Get wallet balance and withdrawal history |
| `POST` | `/marketplace/wallet/withdraw` | Withdraw the full available wallet balance |

### Create Payment Order

```http
POST /marketplace/requirements/:id/payment/order
```

```json
{ "bidId": 1 }
```

### Verify Payment

```http
POST /marketplace/requirements/:id/payment/verify
```

```json
{
  "razorpay_order_id": "order_xxx",
  "razorpay_payment_id": "pay_xxx",
  "razorpay_signature": "signature_xxx"
}
```

### Final Draft Decision

```http
POST /marketplace/requirements/:id/payment/decision
```

```json
{ "decision": "approved" }
```

Supported decisions:

```text
approved
dissatisfied
```

### Payment Responses

Payment order creation returns the Razorpay order and payout calculation:

```json
{
  "order_id": "order_xxx",
  "amount": 20000,
  "currency": "INR",
  "key_id": "rzp_test_xxx",
  "commission_amount": 40,
  "advocate_payout_amount": 160
}
```

`amount` is in paise. Marketplace commission is currently 20%, so a `₹200` bid produces a `₹160` advocate payout.

Payment verification returns:

```json
{
  "message": "Payment verified and held successfully.",
  "payment_status": "paid_held",
  "commission_amount": 40,
  "advocate_payout_amount": 160
}
```

## Drafts and Revisions

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/marketplace/requirements/:id/draft` | Submit an advocate draft |
| `GET` | `/marketplace/requirements/:id/drafts` | List submitted drafts |
| `POST` | `/marketplace/requirements/:id/revisions` | Request a revision |
| `POST` | `/marketplace/requirements/:id/refund` | Request a refund after the revision limit |

### Submit a Draft

```http
POST /marketplace/requirements/:id/draft
```

```json
{
  "fileName": "commercial-lease-draft.pdf",
  "fileType": "application/pdf",
  "fileData": "data:application/pdf;base64,..."
}
```

### Request a Refund

```http
POST /marketplace/requirements/:id/refund
```

```json
{
  "reason": "Not satisfied with the draft",
  "comments": "Requested changes were not addressed."
}
```

### Request a Revision

```http
POST /marketplace/requirements/:id/revisions
```

```json
{ "reason": "Please correct the termination clause." }
```

Returns the revision request, including its deadline:

```json
{
  "id": 12,
  "requirement_id": 8,
  "payment_id": 4,
  "client_user_id": 21,
  "advocate_user_id": 34,
  "revision_number": 1,
  "reason": "Please correct the termination clause.",
  "status": "pending",
  "requested_at": "2026-11-25T10:00:00.000Z",
  "deadline_at": "2026-11-26T10:00:00.000Z",
  "revision_limit": 2,
  "remaining_revisions": 1
}
```

### Advocate Revision Decision

```http
POST /marketplace/requirements/:id/revisions/:requestId/decision
```

```json
{ "decision": "accepted" }
```

For rejection:

```json
{ "decision": "rejected", "reason": "The requested change is outside the agreed scope." }
```

Supported decisions are `accepted` and `rejected`.

### Submit a Draft With Multiple Files

The `files` array is preferred when the requirement requests both PDF and DOCX:

```json
{
  "files": [
    {
      "fileName": "commercial-lease-draft.pdf",
      "fileType": "application/pdf",
      "fileData": "data:application/pdf;base64,..."
    },
    {
      "fileName": "commercial-lease-draft.docx",
      "fileType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "fileData": "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,..."
    }
  ]
}
```

## Messages

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/marketplace/requirements/:id/messages` | List workspace messages |
| `POST` | `/marketplace/requirements/:id/messages` | Send a workspace message |

```json
{ "message": "Please review the latest draft." }
```

Successful message creation returns:

```json
{
  "id": 44,
  "requirement_id": 8,
  "sender_user_id": 21,
  "message": "Please review the latest draft.",
  "status": "waiting",
  "is_requester": true,
  "created_at": "2026-11-25T10:00:00.000Z"
}
```

## Wallet and Withdrawals

### Get Wallet

```http
GET /marketplace/wallet
```

Response:

```json
{
  "credit_balance": 400,
  "withdrawn_total": 800,
  "withdrawals": [
    {
      "reference": "WD-00005",
      "amount": 240,
      "date": "2026-11-20T11:48:00.000Z",
      "status": "Completed",
      "method": "Bank transfer"
    }
  ]
}
```

`credit_balance` is the available wallet amount after admin settlement. The current payout rule credits 80% of the gross payment to the advocate.

### Withdraw Full Balance

```http
POST /marketplace/wallet/withdraw
```

No amount is accepted. The endpoint always withdraws the authenticated advocate's full available balance.

```json
{ "confirm": true }
```

Successful response:

```json
{
  "message": "Full wallet balance withdrawn successfully.",
  "amount": 400,
  "status": "Completed",
  "reference": "WD-00006"
}
```

The wallet balance is deducted atomically. In local test mode, a `DEV_TRANSFER_<timestamp>` reference is used. In live mode, Razorpay Route must be configured with `RAZORPAY_ROUTE_ACCOUNT_ID`.

## Notifications

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/marketplace/notifications` | List notifications for the current user |
| `PATCH` | `/marketplace/notifications/:id/read` | Mark a notification as read |

## Admin Settlement

Admin JWT required.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/marketplace/admin/settlements` | List payments awaiting settlement |
| `POST` | `/marketplace/admin/settlements/:id/action` | Release payment or process refund |

```json
{
  "action": "release",
  "confirmed": true
}
```

Supported actions:

```text
release
approve_refund
reject_refund
```

Admin release behavior:

1. The final draft must be completed or awaiting admin settlement.
2. The payment is marked `completed`.
3. The advocate payout is added to `wallet.wallet_amount`.
4. The payment remains available for the advocate's full-balance withdrawal.

For a `₹200` payment, the wallet receives `₹160`. For a `₹300` payment, it receives `₹240`; the available balance is `₹400`.

## Admin Data Endpoints

All endpoints in this section require an admin JWT.

| Method | Endpoint | Response |
| --- | --- | --- |
| `GET` | `/marketplace/admin/users` | Marketplace users |
| `GET` | `/marketplace/admin/requirements` | All marketplace requirements |
| `GET` | `/marketplace/admin/workers` | Advocate/work assignments |
| `GET` | `/marketplace/admin/transactions` | Payment transactions |
| `GET` | `/marketplace/admin/settlements` | Payments ready for settlement |
| `GET` | `/marketplace/admin/advocates/:advocateId/drafts` | Advocate draft submissions |

The settlement queue includes `settlement_ready`, payment details, advocate details, and any pending refund request.

## Complete Endpoint Contracts

The following examples show the JSON contract for every Marketplace route. IDs and dates are examples.

### Requirement Routes

`GET /marketplace/requirements`

Optional query: `?mode=available` for advocate opportunities or `?mode=working` for active advocate work.

```json
[
  {
    "id": 8,
    "user_id": 21,
    "title": "Commercial Lease Agreement",
    "description": "Prepare a commercial lease agreement.",
    "required_by": "2026-12-15",
    "delivery_time": "18:00",
    "revision_attempts": 2,
    "notes": "Include renewal clauses.",
    "formats": { "pdf": true, "docx": true },
    "files": [],
    "status": "published",
    "payment_completed": 0,
    "created_at": "2026-11-25T10:00:00.000Z"
  }
]
```

`GET /marketplace/requirements/mine`

Request body: none. Response is an array of the authenticated user's requirements and assigned work. Work records include `is_work`, `workspace_role`, `revision_count`, `assigned_advocate_user_id`, and `rating`.

`GET /marketplace/requirements/:id`

Request body: none. Response:

```json
{
  "id": 8,
  "title": "Commercial Lease Agreement",
  "status": "published",
  "payment_completed": 0,
  "bids": [
    {
      "id": 4,
      "requirement_id": 8,
      "advocate_user_id": 34,
      "amount": 200,
      "status": "pending",
      "created_at": "2026-11-25T10:05:00.000Z"
    }
  ]
}
```

`POST /marketplace/requirements/:id/bids`

Request:

```json
{ "amount": 200 }
```

Response `201`:

```json
{ "message": "Bid submitted successfully." }
```

### Payment and Settlement Routes

`POST /marketplace/requirements/:id/payment/order`

Request:

```json
{ "bidId": 4 }
```

Response `201`:

```json
{
  "order_id": "order_xxx",
  "amount": 20000,
  "currency": "INR",
  "key_id": "rzp_test_xxx",
  "commission_amount": 40,
  "advocate_payout_amount": 160
}
```

`POST /marketplace/requirements/:id/payment/verify`

Request:

```json
{
  "razorpay_order_id": "order_xxx",
  "razorpay_payment_id": "pay_xxx",
  "razorpay_signature": "signature_xxx"
}
```

Response `200`:

```json
{
  "message": "Payment verified and held successfully.",
  "payment_status": "paid_held",
  "commission_amount": 40,
  "advocate_payout_amount": 160
}
```

`POST /marketplace/requirements/:id/payment/decision`

Request:

```json
{ "decision": "approved" }
```

Response `201`:

```json
{
  "status": "awaiting_admin_settlement",
  "message": "Final draft accepted. Admin settlement is pending."
}
```

`POST /marketplace/requirements/:id/payment/settle`

Request:

```json
{ "decision": "approved" }
```

Response `201`:

```json
{
  "payment_status": "completed",
  "commission_amount": 40,
  "advocate_payout_amount": 160,
  "refund_amount": 0,
  "transfer_status": "processed"
}
```

### Draft Routes

`POST /marketplace/requirements/:id/draft`

Request:

```json
{
  "files": [
    {
      "fileName": "lease-draft.pdf",
      "fileType": "application/pdf",
      "fileData": "data:application/pdf;base64,..."
    }
  ]
}
```

Response `201`:

```json
{
  "message": "Draft submitted successfully.",
  "revision_number": 1,
  "revision_limit": 2,
  "remaining_revisions": 1
}
```

`GET /marketplace/requirements/:id/drafts`

Request body: none. Response:

```json
[
  {
    "id": 7,
    "requirement_id": 8,
    "advocate_user_id": 34,
    "file_name": "lease-draft.pdf",
    "file_type": "application/pdf",
    "file_data": "data:application/pdf;base64,...",
    "additional_files": [],
    "revision_number": 1,
    "created_at": "2026-11-25T12:00:00.000Z"
  }
]
```

`POST /marketplace/requirements/:id/revisions`

Request:

```json
{ "reason": "Please correct the termination clause." }
```

Response `201`:

```json
{
  "id": 12,
  "requirement_id": 8,
  "payment_id": 4,
  "revision_number": 1,
  "reason": "Please correct the termination clause.",
  "status": "pending",
  "requested_at": "2026-11-25T10:00:00.000Z",
  "deadline_at": "2026-11-26T10:00:00.000Z",
  "revision_limit": 2,
  "remaining_revisions": 1
}
```

`POST /marketplace/requirements/:id/revisions/:requestId/decision`

Request:

```json
{ "decision": "accepted" }
```

Response `201`:

```json
{
  "status": "accepted",
  "decided_at": "2026-11-25T13:00:00.000Z",
  "decision_reason": null,
  "message": "Revision accepted."
}
```

For rejection, send `{ "decision": "rejected", "reason": "Out of scope" }`.

`POST /marketplace/requirements/:id/refund`

Request:

```json
{
  "reason": "The requested changes were not addressed.",
  "comments": "Please review the attached notes."
}
```

Response `201`:

```json
{
  "id": 15,
  "requirement_id": 8,
  "status": "requested",
  "message": "Refund request created successfully."
}
```

`POST /marketplace/requirements/:id/cancel`

Request body: none. This is available after an unanswered revision request has passed 24 hours.

Response `201`:

```json
{
  "status": "cancelled_refund_pending",
  "refund_request_id": 15,
  "refund_amount": 180,
  "message": "Order cancelled successfully. Refund processing is pending."
}
```

### Workspace Routes

`GET /marketplace/requirements/:id/messages`

Request body: none. Response:

```json
[
  {
    "id": 44,
    "requirement_id": 8,
    "sender_user_id": 21,
    "message": "Please review the latest draft.",
    "status": "waiting",
    "is_requester": true,
    "created_at": "2026-11-25T10:00:00.000Z"
  }
]
```

`POST /marketplace/requirements/:id/messages`

Request:

```json
{ "message": "Please review the latest draft." }
```

Response `201`:

```json
{
  "id": 44,
  "requirement_id": 8,
  "sender_user_id": 21,
  "message": "Please review the latest draft.",
  "status": "waiting",
  "is_requester": true,
  "created_at": "2026-11-25T10:00:00.000Z"
}
```

`POST /marketplace/requirements/:id/events`

Request:

```json
{
  "event": "bidding_accepted",
  "selectedAdvocateIds": [34]
}
```

Response `201`:

```json
{ "message": "Workflow notification created." }
```

Supported events: `bidding_accepted`, `started_working`, `draft_in_review`, and `payment_received`. `payment_completed` must use payment verification instead.

### Notification and Receipt Routes

`GET /marketplace/notifications`

Request body: none. Response is an array containing `id`, `requirement_id`, `type`, `title`, `message`, `is_read`, `created_at`, payment metadata, and `can_download_receipt`.

`PATCH /marketplace/notifications/:id/read`

Request body: none. Response:

```json
{ "message": "Notification marked as read." }
```

`GET /marketplace/notifications/:id/receipt`

Request body: none. Response: binary PDF with `Content-Type: application/pdf` and a generated receipt filename.

### Wallet Routes

`GET /marketplace/wallet`

Request body: none. Response:

```json
{
  "credit_balance": 400,
  "withdrawn_total": 800,
  "withdrawals": [
    {
      "reference": "WD-00005",
      "amount": 240,
      "date": "2026-11-20T11:48:00.000Z",
      "status": "Completed",
      "method": "Bank transfer"
    }
  ]
}
```

`POST /marketplace/wallet/withdraw`

Request:

```json
{ "confirm": true }
```

The amount is never supplied by the client; the full current balance is withdrawn.

Response `201`:

```json
{
  "message": "Full wallet balance withdrawn successfully.",
  "amount": 400,
  "status": "Completed",
  "reference": "WD-00006"
}
```

### Admin Routes

Admin JWT is required for every route below.

`GET /marketplace/admin/users`, `/requirements`, `/workers`, `/transactions`, `/settlements`

Request body: none. Each returns a JSON array of the corresponding admin records. Settlement records include payment, advocate, requirement, `settlement_ready`, and refund fields.

`GET /marketplace/admin/advocates/:advocateId/drafts`

Request body: none. Response is an array of that advocate's submitted draft records.

`POST /marketplace/admin/settlements/:id/action`

Request:

```json
{ "action": "release", "confirmed": true }
```

Response `201`:

```json
{
  "payment_status": "completed",
  "payout_amount": 160,
  "refund_amount": 0,
  "message": "Settlement completed."
}
```

Supported actions: `release`, `approve_refund`, and `reject_refund`.

For `release`, the payout is added to the advocate wallet. A later wallet withdrawal transfers the full accumulated balance.

## Razorpay Webhook

```http
POST /webhooks/razorpay/marketplace
```

The webhook must receive the raw Razorpay JSON payload. Configure the webhook secret only on the server.

## Response Format

Successful responses return JSON. Errors use this format:

```json
{
  "message": "A description of the error"
}
```

Common status codes:

| Status | Meaning |
| --- | --- |
| `200` | Successful request |
| `201` | Resource created |
| `400` | Invalid request data |
| `401` | Missing or expired authentication |
| `403` | Insufficient permissions |
| `404` | Resource not found |
| `500` | Server error |

## Security

Never share `.env` files, JWT secrets, database credentials, Razorpay secrets, Vault credentials, AWS credentials, or debug logs with clients.
