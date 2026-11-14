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
| `GET` | `/marketplace/wallet` | Get advocate wallet and payout history |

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

## Messages

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/marketplace/requirements/:id/messages` | List workspace messages |
| `POST` | `/marketplace/requirements/:id/messages` | Send a workspace message |

```json
{ "message": "Please review the latest draft." }
```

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
