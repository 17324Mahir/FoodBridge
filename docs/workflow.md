# Donation and delivery workflow

## 1. Prepare accounts

- Register donors, NGOs, and volunteers at the corresponding `POST /auth/register/*` endpoints and sign in with `POST /auth/login`.
- An admin approves each donor at `POST /organizations/donors/{userId}/approve`. Send `{}` to create an organization. Supply an existing `organizationId` to add a donor to that organization. Approval links the donor's earlier donations to the organization.
- An admin verifies the NGO with `PATCH /admin/ngos/{userId}/toggle-verification`. The route toggles between `PENDING` and `VERIFIED`. An admin also creates the categories donors use.
- The verified NGO invites a volunteer at `POST /ngo-volunteers`. The volunteer accepts at `POST /ngo-volunteers/{id}/accept` and sets their availability at `PATCH /volunteers/me/availability`.

## 2. Publish and reserve food

1. A donor creates a draft with `POST /donations`. The draft specifies a category, quantity and unit, pickup location and window, and declared use-by time.
2. An approved donor publishes the draft at `POST /donations/{id}/publish`. Donors in the same approved organization can manage the organization's donations.
3. A verified NGO browses `GET /donations/available`, then reserves the full donation using `POST /reservations` with its `donationId`. The NGO can reserve in advance and the pickup deadline must still be in the future.

## 3. Collect and deliver

1. The NGO offers an assignment at `POST /reservations/{id}/assignments` using the ID of an active, available volunteer membership.
2. The assigned volunteer accepts at `POST /assignments/{id}/accept` and records pickup at `POST /assignments/{id}/pickup` during the stated pickup window.
3. The volunteer reports delivery at `POST /delivery-records/assignments/{assignmentId}/report`. Supply the recipient name and delivered quantity.
4. The NGO finds its pending reports at `GET /delivery-records?status=REPORTED`. It confirms at `POST /delivery-records/{id}/confirm` or disputes at `POST /delivery-records/{id}/dispute`. Confirmation marks the donation and reservation delivered and completes the assignment.
5. The NGO calls `GET /reports/ngo` for reservation counts, volunteer and assignment counts, and the sum of confirmed quantities per unit.

## Review exceptions

- A background sweep expires overdue uncollected donations and their reservations. It cancels open assignments for those reservations. Once pickup is recorded, the collection continues through delivery reporting and review.
- An admin finds disputed and late reports at `GET /delivery-records?needsReview=true` and records a decision and reason at `POST /delivery-records/{id}/resolve`. Confirm only after verifying the delivery time falls within the allowed window. Reject when delivery cannot be verified within that window.
- FoodBridge records the reviewer, reason, and review time. Rejected deliveries remain visible to the NGO and reporting volunteer and contribute no quantity to the confirmed totals.

See the [API reference](api.md) for route roles, request fields, and status values.
