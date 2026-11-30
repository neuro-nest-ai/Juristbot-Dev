# Legal Marketplace Mobile API Contract

**Version:** 1.0  
**Status:** Pending backend and product validation  
**Base URL:** `https://api.juristbot.ai`  
**Local URL:** `http://localhost:3002`

This document contains only the mobile-facing Marketplace contract. It excludes repository paths, infrastructure, Vault, secret configuration, process management, and the server-only Razorpay webhook. Those details are in `MARKETPLACE_SCOPE_AND_DEPLOYMENT_SPECIFICATION.md`.

## 1. Authentication and Common Rules

Every `/marketplace/*` request passes through JWT authorization. The controller does not enforce a client/advocate role for most non-admin endpoints; ownership and workflow checks are applied per endpoint.

```http
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

Admin endpoints require `req.role === "admin"`. The mobile app must not call admin endpoints.

Generic error shape:

```json
{ "message": "Description returned by the API" }
```

Common status codes: `200`, `201`, `400`, `401`, `403`, `404`, `409`, and `500`.

Financial fields returned by the API are rupees as numbers unless specifically identified as Razorpay paise. Razorpay `amount` is an integer in paise. Preserve integer flags (`payment_completed`, `work_started`, `is_read`), booleans (`is_work`, `can_download_receipt`), nullable integers, nullable numbers, and ISO 8601 date-time strings exactly as returned.

## 2. Actual Route Inventory

`src/routes/marketplaceRoutes.js` registers **30 authenticated Marketplace routes**. The separate webhook is registered at `/webhooks/razorpay/marketplace/` and is not a mobile endpoint.

| # | Method | Endpoint | Controller | Intended access |
| ---: | --- | --- | --- | --- |
| 1 | POST | `/marketplace/requirements` | `publishRequirement` | Authenticated requester |
| 2 | POST | `/marketplace/requirements/:id/payment/order` | `createMarketplacePaymentOrder` | Requirement owner |
| 3 | POST | `/marketplace/requirements/:id/payment/verify` | `verifyMarketplacePayment` | Paying client |
| 4 | POST | `/marketplace/requirements/:id/revisions` | `requestMarketplaceRevision` | Requirement owner |
| 5 | POST | `/marketplace/requirements/:id/revisions/:requestId/decision` | `decideMarketplaceRevision` | Assigned advocate |
| 6 | POST | `/marketplace/requirements/:id/cancel` | `cancelMarketplaceOrder` | Requirement owner |
| 7 | POST | `/marketplace/requirements/:id/payment/decision` | `recordMarketplaceClientApproval` | Requirement owner |
| 8 | POST | `/marketplace/requirements/:id/payment/settle` | `settleMarketplacePayment` | Admin role is required by handler; behavior is pending validation |
| 9 | GET | `/marketplace/notifications` | `getNotifications` | Authenticated user |
| 10 | PATCH | `/marketplace/notifications/:id/read` | `markNotificationRead` | Notification recipient |
| 11 | GET | `/marketplace/notifications/:id/receipt` | `downloadMarketplaceReceipt` | Payment participant/recipient |
| 12 | GET | `/marketplace/wallet` | `getAdvocateWallet` | Authenticated user; intended advocate |
| 13 | POST | `/marketplace/wallet/withdraw` | `withdrawAdvocateWallet` | Authenticated user; intended advocate |
| 14 | GET | `/marketplace/requirements/mine` | `getMyRequirements` | Authenticated user |
| 15 | GET | `/marketplace/requirements` | `getPublishedRequirements` | Authenticated user |
| 16 | GET | `/marketplace/requirements/:id` | `getRequirement` | Owner or assigned advocate |
| 17 | GET | `/marketplace/requirements/:id/messages` | `getMarketplaceMessages` | Owner or assigned/selected advocate |
| 18 | POST | `/marketplace/requirements/:id/messages` | `sendMarketplaceMessage` | Requester only |
| 19 | POST | `/marketplace/requirements/:id/refund` | `requestMarketplaceRefund` | Requirement owner |
| 20 | POST | `/marketplace/requirements/:id/bids` | `submitBid` | Intended advocate |
| 21 | POST | `/marketplace/requirements/:id/draft` | `submitDraft` | Assigned advocate |
| 22 | GET | `/marketplace/requirements/:id/drafts` | `getDraftSubmissions` | Assigned advocate or eligible requester |
| 23 | POST | `/marketplace/requirements/:id/events` | `createWorkflowNotification` | Authenticated user; no ownership check |
| 24 | GET | `/marketplace/admin/users` | `getAdminMarketplaceUsers` | Admin |
| 25 | GET | `/marketplace/admin/requirements` | `getAdminMarketplaceRequirements` | Admin |
| 26 | GET | `/marketplace/admin/workers` | `getAdminMarketplaceWorkers` | Admin |
| 27 | GET | `/marketplace/admin/transactions` | `getAdminMarketplaceTransactions` | Admin |
| 28 | GET | `/marketplace/admin/settlements` | `getAdminMarketplaceSettlements` | Admin |
| 29 | GET | `/marketplace/admin/advocates/:advocateId/drafts` | `getAdminAdvocateDrafts` | Admin |
| 30 | POST | `/marketplace/admin/settlements/:id/action` | `adminSettleMarketplacePayment` | Admin |

## 3. Requirements and Bids

### 3.1 Publish Requirement

**Method:** `POST`  
**Endpoint:** `/marketplace/requirements`  
**Access:** Any authenticated user; intended requester  
**Path parameters:** None  
**Query parameters:** None

**Request body:**

```json
{
  "title": "Commercial Lease Agreement",
  "description": "Prepare a comprehensive commercial lease agreement for review.",
  "requiredBy": "2026-12-15",
  "deliveryTime": "18:00",
  "revisionAttempts": 2,
  "notes": "Include renewal and termination clauses.",
  "formats": { "doc": true, "pdf": true },
  "files": [
    {
      "name": "lease-instructions.pdf",
      "size": 245760,
      "type": "application/pdf",
      "dataUrl": "data:application/pdf;base64,..."
    },
    {
      "name": "property-details.docx",
      "size": 81920,
      "type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "dataUrl": "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,..."
    }
  ],
  "fileMetadata": [
    {
      "name": "lease-instructions.pdf",
      "size": 245760,
      "type": "application/pdf"
    },
    {
      "name": "property-details.docx",
      "size": 81920,
      "type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    }
  ]
}
```

**Verified field rules:**

| Field | Type | Required | Backend rule |
| --- | --- | --- | --- |
| `title` | String | Yes | Non-empty; maximum 255 characters |
| `description` | String | Yes | 20-6000 characters |
| `requiredBy` | String | Yes | `YYYY-MM-DD`; must be future date |
| `deliveryTime` | String | No explicit validation | Stored as supplied; exact `HH:mm` rule is pending |
| `revisionAttempts` | Integer | Yes | Must be `1` or `2` |
| `notes` | String/null | No | No maximum enforced in validator |
| `formats` | Object | Yes | `formats.doc` or `formats.pdf` must be truthy |
| `files` | Array | No | Persisted as JSON; frontend supplies `name`, `size`, `type`, `dataUrl` |
| `fileMetadata` | Array | Yes | Used for validation; each item requires `name`, positive integer `size`, and allowed `type` |

Allowed supporting-document extensions/types are PDF, DOC, and DOCX. Maximum five files and 50 MB total. Duplicate `name:size` pairs are rejected. **Important:** publish validation currently recognizes `formats.doc`, not `formats.docx`. The backend's draft-format helper accepts either `doc` or `docx`; this naming inconsistency is pending product/backend cleanup.

**Success response: `201`:**

```json
{
  "id": 8,
  "message": "Requirement published successfully."
}
```

The response is flat; it does not contain a nested `requirement` object.

**Error examples:**

```http
400 Bad Request
```

```json
{ "message": "The request description must be at least 20 characters." }
```

```http
500 Internal Server Error
```

```json
{ "message": "Unable to publish the requirement." }
```

In `Dev`, the database error message may be returned instead of the generic 500 message.

### 3.2 List Requirements

**Method:** `GET`  
**Endpoint:** `/marketplace/requirements`  

**Request body:** None.

**Success response: `200`:**

```json
[
  {
    "id": 8,
    "user_id": 21,
    "title": "Commercial Lease Agreement",
    "description": "Prepare a comprehensive commercial lease agreement.",
    "required_by": "2026-12-15",
    "delivery_time": "18:00",
    "revision_attempts": 2,
    "notes": "Include renewal clauses.",
    "formats": "{\"doc\":true,\"pdf\":true}",
    "files": "[]",
    "status": "published",
    "payment_completed": 0,
    "work_started": 0,
    "created_at": "2026-11-25T10:00:00.000Z",
    "bid_amount": null
  }
]
```

`mode=available` excludes the requesting user’s own requirements and paid/accepted work. `mode=working` returns paid advocate work. The database response may expose JSON database columns as strings; mobile must normalize only after checking the deployed response.

**Error responses:** `401 { "message": "An authenticated user is required." }`; `500 { "message": "Unable to load published requirements." }`.

### 3.3 Get My Requirements

**Method:** `GET`  
**Endpoint:** `/marketplace/requirements/mine`  

**Request body:** None.

**Success response: `200`:**

```json
[
  {
    "id": 8,
    "user_id": 21,
    "title": "Commercial Lease Agreement",
    "description": "Prepare a comprehensive commercial lease agreement.",
    "required_by": "2026-12-15",
    "delivery_time": "18:00",
    "revision_attempts": 2,
    "notes": "Include renewal clauses.",
    "formats": "{\"doc\":true,\"pdf\":true}",
    "status": "draft_in_review",
    "payment_completed": 1,
    "work_started": 1,
    "draft_count": 1,
    "revision_count": 0,
    "is_work": false,
    "workspace_role": "client",
    "assigned_advocate_user_id": 34,
    "rating": null,
    "created_at": "2026-11-25T10:00:00.000Z"
  }
]
```

`draft_count` is present in the database path. Memory-mode fields can differ; this is a known environment difference.

**Error responses:** `401 { "message": "An authenticated user is required." }`; `500 { "message": "Unable to load your posts." }`.

### 3.4 Get Requirement Details

**Method:** `GET`  

**Request body:** None.

**Success response: `200`:**

```json
{
  "id": 8,
  "user_id": 21,
  "title": "Commercial Lease Agreement",
  "description": "Prepare a comprehensive commercial lease agreement.",
  "required_by": "2026-12-15",
  "delivery_time": "18:00",
  "revision_attempts": 2,
  "notes": "Include renewal clauses.",
  "formats": "{\"doc\":true,\"pdf\":true}",
  "status": "published",
  "created_at": "2026-11-25T10:00:00.000Z",
  "revision_count": 0,
  "revision_requested_at": null,
  "assigned_advocate_user_id": null,
  "revision_request_id": null,
  "revision_reason": null,
  "revision_deadline_at": null,
  "revision_status": null,
  "refund_status": null,
  "bids": [
    {
      "id": 4,
      "requirement_id": 8,
      "advocate_user_id": 34,
      "amount": 200,
      "status": "pending",
      "created_at": "2026-11-25T10:05:00.000Z",
      "advocate_name": null
    }
  ]
}
```

**Error responses:** `404 { "message": "Requirement session not found." }`; `500 { "message": "Unable to load the requirement session." }`.

### 3.5 Submit or Update Bid

**Method:** `POST`  

**Request body:**

```json
{ "amount": 200 }
```

**Validation:** positive finite number; requirement must be published, not owned by bidder, and not already paid. Existing bidder row is updated.

**Success response: `201`:**

```json
{ "message": "Bid submitted successfully." }
```

**Error responses:** `400 { "message": "A valid bid amount is required." }`; `404 { "message": "Requirement not found." }`; `409 { "message": "This requirement already has an accepted bid." }`; `500 { "message": "Unable to submit the bid." }`.

## 4. Payments and Client Approval

### 4.1 Create Payment Order

**Method:** `POST`  

**Request body:**

```json
{ "bidId": 4 }
```

**Success response: `201`:**

```json
{
  "order_id": "order_xxx",
  "amount": 20000,
  "currency": "INR",
  "key_id": "rzp_live_xxx",
  "commission_amount": 40,
  "advocate_payout_amount": 160
}
```

`amount` is paise. The commission is 20% and the calculated advocate payout is 80%.

**Error responses:** `400 { "message": "A requirement and bid are required." }`; `404 { "message": "Requirement or bid not found." }`; `409 { "message": "This requirement already has an accepted bid." }`; `500 { "message": "Unable to create the marketplace payment order." }`.

### 4.2 Verify Payment

**Method:** `POST`  

**Request body:**

```json
{
  "razorpay_order_id": "order_xxx",
  "razorpay_payment_id": "pay_xxx",
  "razorpay_signature": "signature_xxx"
}
```

**Success response: `200`:**

```json
{
  "message": "Payment verified and held successfully.",
  "payment_status": "paid_held",
  "commission_amount": 40,
  "advocate_payout_amount": 160
}
```

**Error responses:** `400` missing details, invalid signature, payment mismatch, or amount mismatch; `404 { "message": "Marketplace payment order not found." }`; `409 { "message": "Another bid has already been accepted for this requirement." }`; `500 { "message": "Unable to verify the marketplace payment." }`.

### 4.3 Record Client Final-Draft Approval

**Method:** `POST`  

**Request body:** None. The controller ignores a decision body and finds the client’s `paid_held` payment.

**Success response: `201`:**

```json
{
  "status": "awaiting_admin_settlement",
  "message": "Final draft accepted. Admin settlement is pending."
}
```

This endpoint changes the requirement status and creates advocate/admin notifications. A mobile client may send `{}` for a JSON-only client, but no request field is consumed.

**Error responses:** `400 { "message": "A valid requirement is required." }`; `404 { "message": "Held marketplace payment not found." }`; `409 { "message": "The final draft has already been completed." }`; `500 { "message": "Unable to record client approval." }`.

**Important:** `dissatisfied` is not handled by this endpoint. Dissatisfaction settlement belongs to the admin-only `/payment/settle` handler.

### 4.4 Settle Payment Decision

**Method:** `POST`  

**Request body:**

```json
{ "decision": "approved" }
```

Supported values are `approved` and `dissatisfied`.

**Approved success response: `201`:**

```json
{
  "payment_status": "completed",
  "commission_amount": 40,
  "advocate_payout_amount": 160,
  "refund_amount": 0,
  "transfer_status": "processed",
  "razorpay_refund_id": null,
  "razorpay_transfer_id": "tr_xxx"
}
```

**Dissatisfied success response: `201`:**

```json
{
  "payment_status": "partially_refunded",
  "commission_amount": 40,
  "advocate_payout_amount": 120,
  "refund_amount": 40,
  "transfer_status": "not_ready",
  "razorpay_refund_id": "rfnd_xxx",
  "razorpay_transfer_id": null
}
```

The dissatisfied path requires all included revisions to have been used. It refunds the commission amount (20%) and pays 60% to the advocate. This route’s admin role plus client-user lookup is an implementation inconsistency and must be resolved before mobile/production use.

**Error responses:** `403 { "message": "Admin access is required." }`; `400 { "message": "A valid settlement decision is required." }` or all revisions must be used; `404 { "message": "Held marketplace payment not found." }`; `409 { "message": "The advocate Razorpay linked account is not configured." }`; `500 { "message": "Unable to settle the marketplace payment." }`.

## 5. Drafts and Revisions

Supporting documents attached to a requirement are not final drafts. Final draft submissions are made by the assigned advocate and accept only PDF and DOCX. Requested formats are enforced exactly: PDF only requires one PDF, DOC/DOCX only requires one DOCX, and both requires one of each. The backend has no delete-draft endpoint. Revision submissions are allowed only through the revision workflow and limit.

### 5.1 Submit Draft

**Method:** `POST`  

**Request body:** preferred multiple-file form:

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

Single-file compatibility form:

```json
{
  "fileName": "lease-draft.pdf",
  "fileType": "application/pdf",
  "fileData": "data:application/pdf;base64,..."
}
```

**Validation:** at least one file; every submitted name must end `.pdf` or `.docx`; requested formats must match; held payment for the advocate is required; submission count cannot exceed initial draft plus revision allowance.

**Success response: `201`:**

```json
{
  "message": "Draft submitted successfully.",
  "revision_number": 1,
  "revision_limit": 2,
  "remaining_revisions": 1
}
```

**Error responses:** `400` missing file, invalid extension, format mismatch, or revision limit; `404 { "message": "Requirement not found." }`; `409 { "message": "A held payment is required before submitting draft files." }`; `500 { "message": "Unable to submit the draft." }`.

DOCX-to-PDF conversion is attempted with LibreOffice. If conversion is unavailable, the original submission continues and generated PDF fields are null.

### 5.2 Get Draft Submissions

**Method:** `GET`  

**Request body:** None.

**Success response: `200`:**

```json
[
  {
    "id": 7,
    "requirement_id": 8,
    "advocate_user_id": 34,
    "file_name": "lease-draft.pdf",
    "file_type": "application/pdf",
    "file_data": "data:application/pdf;base64,...",
    "pdf_file_name": null,
    "pdf_file_type": null,
    "pdf_file_data": null,
    "additional_files": [
      {
        "file_name": "lease-draft.docx",
        "file_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "file_data": "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,..."
      }
    ],
    "revision_number": 1,
    "created_at": "2026-11-25T12:00:00.000Z"
  }
]
```

The current implementation has no separate preview/download API. Mobile preview/download is a UI concern using these returned data fields. A dedicated download endpoint is not implemented.

**Error responses:** `400 { "message": "A valid requirement is required." }`; `404 { "message": "Requirement not found." }`; `403 { "message": "Draft files are available only to the assigned advocate while work is in progress." }`; `500 { "message": "Unable to load draft revisions." }`.

### 5.3 Request Revision

**Method:** `POST`  

**Request body:**

```json
{ "reason": "Please correct the termination clause." }
```

`reason` is mandatory and maximum 1000 characters. A held payment, no pending revision, remaining allowance, and a preceding advocate draft are required.

**Success response: `201`:**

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

**Error responses:** `400` invalid/missing reason or allowance exhausted; `404` held payment/requirement ownership failure; `409` pending request or missing preceding draft; `500 { "message": "Unable to request a revision." }`.

### 5.4 Advocate Revision Decision

**Method:** `POST`  

**Request body:**

```json
{ "decision": "accepted" }
```

Rejection requires a reason:

```json
{ "decision": "rejected", "reason": "The requested change is outside the agreed scope." }
```

**Accepted response: `201`:**

```json
{
  "id": 12,
  "requirement_id": 8,
  "status": "accepted",
  "decided_at": "2026-11-25T13:00:00.000Z",
  "decision_reason": null,
  "refund_amount": 0,
  "marketplace_fee": 0,
  "message": "Revision accepted."
}
```

**Rejected response: `201`:**

```json
{
  "id": 12,
  "requirement_id": 8,
  "status": "rejected",
  "decided_at": "2026-11-25T13:00:00.000Z",
  "decision_reason": "The requested change is outside the agreed scope.",
  "refund_amount": 180,
  "marketplace_fee": 20,
  "message": "Revision rejected. The order is cancelled and refund processing is pending."
}
```

The rejection values are calculated as 90% refund and 10% fee. **Error responses:** `400` invalid decision/reason; `404 { "message": "Revision request not found for this advocate." }`; `409` already decided, expired, held payment unavailable, or refund already exists; `500 { "message": "Unable to decide the revision request." }`.

### 5.5 Cancel Order

**Method:** `POST`  

Cancellation requires an unanswered revision request older than 24 hours, no later draft submission, and no existing refund/cancellation. The client may send an empty JSON object only if its HTTP client requires a body; the backend reads no fields.

**Success response: `201`:**

```json
{
  "status": "cancelled_refund_pending",
  "refund_request_id": 15,
  "refund_amount": 180,
  "message": "Order cancelled successfully. Refund processing is pending."
}
```

Cancellation is 90% refund and 10% marketplace fee. **Error responses:** `400 { "message": "A valid requirement is required." }`; `404 { "message": "Order payment not found." }`; `409` cancellation too early, revision submitted, already cancelled, or refund exists; `500 { "message": "Unable to cancel the order." }`.

### 5.6 Request General Refund

**Method:** `POST`  

**Request body:**

```json
{
  "reason": "The requested changes were not addressed.",
  "comments": "Please review the attached notes."
}
```

`reason` is mandatory. `comments` is optional. A held payment is required.

**Success response: `201`:**

```json
{
  "id": 15,
  "requirement_id": 8,
  "requester_user_id": 21,
  "advocate_user_id": 34,
  "reason": "The requested changes were not addressed.",
  "comments": "Please review the attached notes.",
  "status": "requested",
  "created_at": "2026-11-25T14:00:00.000Z",
  "message": "Refund request created successfully."
}
```

The DB path returns a smaller body containing `id`, `requirement_id`, `status`, and `message`; clients must tolerate both implementation paths. This endpoint creates a request and notifications; it does not itself issue a Razorpay refund.

**Error responses:** `400 { "message": "A requirement and refund reason are required." }`; `404 { "message": "Requirement not found." }`; `409 { "message": "A held payment is required before requesting a refund." }`; `500 { "message": "Unable to create the refund request." }`.

## 6. Messages, Events, Notifications, and Receipt

### 6.1 Get Messages

**Method:** `GET`  

**Request/response:** no request body; success `200`:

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

The controller may append synthetic revision messages. **Errors:** `400` invalid requirement; `404` not found; `403 { "message": "Only the requester or assigned advocate can access this workspace." }`; `500 { "message": "Unable to load marketplace messages." }`.

### 6.2 Send Message

**Method:** `POST`  

**Request body:**

```json
{ "message": "Please review the latest draft." }
```

**Success response: `201`:**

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

**Errors:** `400 { "message": "A valid message is required." }`; `403 { "message": "Only the requester can send marketplace messages." }`; `500 { "message": "Unable to send marketplace message." }`.

### 6.3 Create Workflow Notification

**Method:** `POST`  

**Request body:**

```json
{
  "event": "bidding_accepted",
  "selectedAdvocateIds": [34]
}
```

`selectedAdvocateId` is also read as a compatibility alternative. Implemented event names are `bidding_accepted`, `started_working`, `draft_in_review`, and `payment_received`. `payment_completed` is explicitly rejected even though a dead event definition exists in the controller.

**Success response: `201`:**

```json
{ "message": "Workflow notification created." }
```

**Errors:** `400` invalid event, missing selected advocate, or work before payment; `404 { "message": "Requirement not found." }`; `500 { "message": "Unable to create the workflow notification." }`.

### 6.4 Get Notifications

**Method:** `GET`  

**Request body:** None.

**Success response: `200`:**

```json
[
  {
    "id": 55,
    "requirement_id": 8,
    "type": "payment_completed",
    "title": "Payment Completed",
    "message": "Your payment was completed and is held securely until the draft is approved.",
    "payment_order_id": "order_xxx",
    "payment_amount": 200,
    "payment_method": "Razorpay",
    "requirement_title": "Commercial Lease Agreement",
    "metadata": null,
    "is_read": 0,
    "created_at": "2026-11-25T10:30:00.000Z",
    "can_download_receipt": true
  }
]
```

`can_download_receipt` is true only for qualifying payment notifications and participant/payment state. The backend expires overdue revision requests before loading notifications.

**Error:** `500 { "message": "Unable to load notifications." }`.

### 6.5 Mark Notification Read

**Method:** `PATCH`  

**Request body:** None.

**Success response: `200`:**

```json
{ "message": "Notification marked as read." }
```

**Errors:** `400 { "message": "A valid notification is required." }`; `404 { "message": "Notification not found." }`; `500 { "message": "Unable to mark notification as read." }`.

### 6.6 Download Receipt

**Method:** `GET`  

**Request body:** None.

**Success response: `200`:** Binary PDF with:

```http
Content-Type: application/pdf
Content-Disposition: attachment; filename="marketplace-receipt-8.pdf"
```

**Errors:** `400 { "message": "A valid payment notification is required." }`; `404 { "message": "Receipt not found." }`; `500 { "message": "Unable to generate the payment receipt." }`.

## 7. Wallet

### 7.1 Get Wallet

**Method:** `GET`  

**Request body:** None.

**Success response: `200`:**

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

**Errors:** `401 { "message": "An authenticated user is required." }`; `500 { "message": "Unable to load wallet history." }`.

### 7.2 Withdraw Full Balance

**Method:** `POST`  

**Request body:** The backend ignores the body. The current frontend sends:

```json
{ "confirm": true }
```

**Success response: `201`:**

```json
{
  "message": "Full wallet balance withdrawn successfully.",
  "amount": 400,
  "status": "Completed",
  "reference": "WD-00006"
}
```

The full available balance is withdrawn atomically. **Errors:** `401 { "message": "An authenticated user is required." }`; `409 { "message": "There is no available balance to withdraw." }`; `500` withdrawal/provider error. In live mode, a missing linked account or payment transaction produces a 500 error; this requires backend error normalization before mobile release.

## 8. Admin Routes Not Used by Mobile

These are included for completeness of the 30-route inventory but are not mobile-facing. Every request requires admin JWT; non-admin response is `403 { "message": "Admin access is required." }`.

### 8.1 Admin Users

**Method:** `GET`  

```json
[
  {
    "id": 34,
    "name": "Marketplace user #34",
    "email": null,
    "role": "Advocate",
    "total_drafts": 4,
    "completed_drafts": 2,
    "pending_drafts": 2
  }
]
```

**Error:** `500 { "message": "Unable to load Marketplace users." }`.

### 8.2 Admin Requirements

**Method:** `GET`  

```json
[
  {
    "id": 8,
    "title": "Commercial Lease Agreement",
    "user_id": 21,
    "status": "awaiting_admin_settlement",
    "required_by": "2026-12-15",
    "delivery_time": "18:00",
    "payment_completed": 1,
    "work_started": 1,
    "created_at": "2026-11-25T10:00:00.000Z",
    "bid_count": 3,
    "accepted_amount": 200,
    "payment_id": "pay_xxx",
    "requester_name": "Marketplace user #21"
  }
]
```

**Error:** `500 { "message": "Unable to load Marketplace draft posts." }`.

### 8.3 Admin Workers

**Method:** `GET`  

```json
[
  {
    "id": 4,
    "title": "Commercial Lease Agreement",
    "worker_id": 34,
    "worker_name": "Marketplace user #34",
    "payout_amount": 160,
    "status": "paid_held",
    "created_at": "2026-11-25T10:05:00.000Z",
    "advocate_payout_amount": 160,
    "payment_id": "pay_xxx",
    "payment_status": "paid_held"
  }
]
```

**Error:** `500 { "message": "Unable to load Marketplace workers." }`.

### 8.4 Admin Transactions

**Method:** `GET`  

```json
[
  {
    "id": 4,
    "requirement_id": 8,
    "date": "2026-11-25T10:00:00.000Z",
    "legal_service": "Commercial Lease Agreement",
    "requester_id": 21,
    "advocate_user_id": 34,
    "revision": 2,
    "amount": 200,
    "payment_id": "pay_xxx",
    "order_id": "order_xxx",
    "status": "paid_held",
    "transfer_status": "not_ready",
    "razorpay_refund_id": null,
    "advocate_payout_amount": 160,
    "requester_name": "Marketplace user #21",
    "advocate_name": "Marketplace user #34",
    "payment_method": "Marketplace payment"
  }
]
```

**Error:** `500 { "message": "Unable to load Marketplace transactions." }`.

### 8.5 Admin Settlements

**Method:** `GET`  

```json
[
  {
    "id": 4,
    "requirement_id": 8,
    "gross_amount": 200,
    "commission_amount": 40,
    "advocate_payout_amount": 160,
    "payment_status": "paid_held",
    "requirement_status": "awaiting_admin_settlement",
    "settlement_ready": 1,
    "advocate_name": "Marketplace user #34",
    "refund_request_id": null,
    "refund_reason": null,
    "refund_comments": null,
    "refund_status": null
  }
]
```

`settlement_ready` is numeric `0/1` in the database path and boolean in memory mode. **Error:** `500 { "message": "Unable to load settlement queue." }`.

### 8.6 Admin Advocate Drafts

**Method:** `GET`  

**Request body:** None  

```json
[
  {
    "id": 8,
    "user_id": 21,
    "title": "Commercial Lease Agreement",
    "description": "Prepare a comprehensive commercial lease agreement.",
    "required_by": "2026-12-15",
    "delivery_time": "18:00",
    "revision_attempts": 2,
    "status": "draft_in_review",
    "requester_name": "Marketplace user #21",
    "advocate_user_id": 34,
    "payment_amount": 200,
    "draft_count": 1,
    "created_at": "2026-11-25T10:00:00.000Z"
  }
]
```

**Errors:** `400 { "message": "A valid advocate is required." }`; `500 { "message": "Unable to load advocate drafts." }`.

### 8.7 Admin Settlement Action

**Method:** `POST`  

**Request body:**

```json
{ "action": "release", "confirmed": true }
```

Supported actions: `release`, `approve_refund`, `reject_refund`.

**Release response: `201`:**

```json
{
  "payment_status": "completed",
  "payout_amount": 160,
  "refund_amount": 0,
  "message": "Settlement completed."
}
```

**Cancellation refund response: `201`:**

```json
{
  "payment_status": "cancelled_refunded",
  "refund_amount": 180,
  "marketplace_fee": 20,
  "payout_amount": 0,
  "razorpay_refund_id": "rfnd_xxx",
  "message": "Cancellation refund processed."
}
```

Normal release credits the advocate wallet in DB/test settlement mode. Live provider release behavior differs between this action and `/payment/settle`; backend validation is required before production.

**Error responses:** `400 { "message": "Confirm a valid settlement action." }`; `404` missing settlement/requirement; `409` invalid state, missing refund, or invalid cancellation action; `500 { "message": "Settlement failed. No workflow status was changed." }`.

## 9. Business Rules and Pending Decisions

| Scenario | Current implementation | Calculation |
| --- | --- | --- |
| Normal payment order | Implemented | 20% commission; 80% advocate payout |
| Cancellation after unanswered revision | Implemented | 90% client refund; 10% marketplace fee; no advocate payout |
| Advocate rejects revision | Implemented | 90% client refund; 10% marketplace fee; no advocate payout |
| Admin approves post-draft refund | Implemented but product approval pending | 20% refund; 60% advocate payout; remaining 20% is not explicitly represented as a fee field |
| Admin rejects post-draft refund | Handler action exists | Final financial behavior requires product/backend confirmation |

Notifications are stored for publishing, bids, payments, drafts, revisions, cancellations, refunds, and settlement. Email is implemented for revision and cancellation paths but silently does nothing when SMTP variables are absent. Frontend polling is implemented in `Juristbot-Dev-final`; mobile push delivery is not implemented by these routes.

Pending or unimplemented behavior:

- No Marketplace edit-requirement endpoint.
- No dedicated draft preview/download endpoint.
- `formats.docx` is not accepted by the publish validator unless `formats.doc` is also used; this must be normalized before final contract approval.
- `/payment/settle` requires admin role but queries payment ownership using admin `req.userId`; intended production caller is unresolved.
- `/events` accepts no `payment_completed` event despite the dead event definition.
- Wallet withdrawal ignores `{ "confirm": true }`; body validation is not implemented.
- Admin settlement action and payment settlement apply different provider/ledger paths; production behavior requires end-to-end validation.
- Mobile should not assume the displayed status means “final draft completed”; `draft_in_review` is used for an initial draft awaiting client review.
