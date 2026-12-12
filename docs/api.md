# FoodBridge API reference

The API runs at `http://localhost:3000` by default. Use [Swagger UI](http://localhost:3000/apis) to make requests against a running server. See the [backend README](../food-bridge/README.md) for setup.

## Requests and responses

- Send `Authorization: Bearer <token>` on protected routes. `Authenticated` in the tables allows any account role.
- Send JSON with `Content-Type: application/json` when an endpoint takes a body. Path IDs and ID fields in request bodies are UUIDs.
- Paged routes accept `page` (default `1`, minimum `1`) and `limit` (default `10`, range `1–100`). Query filters are optional unless marked required.
- Successful donation and food category requests wrap the resource in `{"success":true,"data":…}`. Their lists add `meta` with `page`, `limit`, and `total`. A `204` response has an empty body.
- Volunteer, membership, reservation, assignment, and delivery record list routes return `{data, meta}` with `page`, `limit`, `total`, and `totalPages` in `meta`. Other successful routes return the payload directly.
- Common error codes are `400` for invalid input, `401` for invalid credentials or a missing or invalid bearer token, `403` for insufficient permissions, `404` for a missing resource, and `409` for a conflict with existing data or a workflow state. Errors use Nest's `statusCode` and `message` response fields. Validation errors can return an array of messages.

## Health and accounts

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `GET /` | Public | 200 | Returns the text `Hello World!`. |
| `POST /auth/register/donor` | Public | 201 | Send `name`, `email`, `phone`, `password`, and `address`. Returns `message`, `user`, and `profile`. |
| `POST /auth/register/ngo` | Public | 201 | Send the donor registration fields plus `regNo`. Returns `message`, `user`, and `profile`. Verification starts at `PENDING`. |
| `POST /auth/register/volunteer` | Public | 201 | Send `name`, `email`, `phone`, `password`, and `address`. Returns `message`, `user`, and `profile`. |
| `POST /auth/login` | Public | 201 | Send `emailOrPhone` and `password`. The response body is the JWT string. |
| `GET /auth/about-me` | Authenticated | 200 | Returns the current account and its role-specific profile, when present. |
| `DELETE /auth/account` | Authenticated | 200 | Soft-deletes the current user account and returns a message. |
| `PATCH /auth/donor-profile` | `DONOR` | 200 | Optional `name`, `email`, `phone`, and `address`. |
| `PATCH /auth/ngo-profile` | `NGO` | 200 | Optional `name`, `email`, `phone`, `address`, and `regNo`. |
| `PATCH /auth/volunteer-profile` | `VOLUNTEER` | 200 | Optional `name`, `email`, `phone`, `address`, and `availability`. |

Registration requires a valid email and a password of at least 8 characters and at most 72 UTF-8 bytes. Email, phone, and NGO registration number conflicts return `409`. The registration path determines the role. Save `user.id` from the registration response for actions that need the account UUID.

Closing an account revokes its bearer-token access. Account deletion returns `409` for an NGO with a live reservation or a volunteer with a live collection assignment.

## Administration and donor organizations

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `DELETE /admin/users/{userId}` | `ADMIN` | 200 | Soft-deletes the specified user account and returns a message. |
| `PATCH /admin/ngos/{userId}/toggle-verification` | `ADMIN` | 200 | Switches NGO verification between `PENDING` and `VERIFIED`. Returns `message`, `userId`, and `verificationStatus`. |
| `POST /organizations/donors/{userId}/approve` | `ADMIN` | 200 | Send `{}` to approve the donor's existing organization or create one. Send an `organizationId` to approve and join an existing donor organization. Returns `userId` and `organization`. |

Approval links the donor's earlier donations that have no organization. A request to move a donor to a different organization returns `409`.

## Food categories

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `POST /food-categories` | `ADMIN` | 201 | Send `name` (2–100 characters after trimming). Creates an active category. |
| `GET /food-categories` | Authenticated | 200 | Paged list of active and inactive categories, ordered by name. |
| `GET /food-categories/{id}` | Authenticated | 200 | Returns a category by ID. |
| `PATCH /food-categories/{id}` | `ADMIN` | 200 | Optional `name` and boolean `isActive`. |
| `DELETE /food-categories/{id}` | `ADMIN` | 204 | Deletes a category. A category used by a donation returns `409`. |

## Donor catalogue

Each route in this section requires a `DONOR` account in an approved donor organization. All members of that organization can manage its donations.

| Method and path | Code | Input and result |
| --- | --- | --- |
| `POST /donations` | 201 | Creates a `DRAFT`. See the body fields below. |
| `GET /donations` | 200 | Paged list. Filter by `categoryId` or donation `status`. |
| `GET /donations/{id}` | 200 | Returns an organization donation by ID. |
| `PATCH /donations/{id}` | 200 | Any subset of the create fields. The donation must be `DRAFT` or `AVAILABLE` and have no active reservation. |
| `POST /donations/{id}/publish` | 200 | Transitions a valid `DRAFT` with an active category to `AVAILABLE`. |
| `POST /donations/{id}/cancel` | 200 | Transitions an `AVAILABLE` donation with no active reservation to `CANCELLED`. |
| `DELETE /donations/{id}` | 204 | Soft-deletes a `DRAFT` or `AVAILABLE` donation with no reservation history. |

Create requires all of these fields.

| Field | Requirement |
| --- | --- |
| `categoryId` | UUID of an active category. |
| `title` | String, 3–150 characters after trimming. |
| `quantity` | Positive decimal string with up to 8 digits before the decimal point and up to 2 digits after it. `MEALS` and `BOXES` require a whole-number value. |
| `unit` | `MEALS`, `BOXES`, `KG`, or `LITRES`. |
| `pickupAddress` | Non-empty string after trimming. |
| `area` | Non-empty string, at most 100 characters after trimming. |
| `availableFrom`, `pickupDeadline`, `declaredUseByAt` | ISO 8601 timestamps. Use an explicit offset or UTC `Z`. The pickup deadline must be in the future, after `availableFrom`, and at or before `declaredUseByAt`. |

## Donation discovery for verified NGOs

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `GET /donations/available` | Verified `NGO` | 200 | Paged list ordered by earliest pickup deadline and then by ID. Optional `categoryId` and `area` filters. The area filter matches part of the name, ignoring case. |
| `GET /donations/available/{id}` | Verified `NGO` | 200 | Returns an available donation by UUID. Records that are no longer eligible for reservation return `404`. |

Both routes return published donations with an active food category and a future pickup deadline, including donations whose pickup window starts later. Each donation includes `id`, `categoryId`, `title`, `quantity`, `unit`, `pickupAddress`, `area`, `availableFrom`, `pickupDeadline`, `declaredUseByAt`, and `status`. Use the donation ID to create a reservation.

## Volunteers and schedules

Volunteer IDs are the UUIDs of their user accounts.

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `GET /volunteers/me` | `VOLUNTEER` | 200 | Returns the current volunteer's profile. |
| `PATCH /volunteers/me` | `VOLUNTEER` | 200 | Optional `name`, `phone`, and `address`. |
| `DELETE /volunteers/me` | `VOLUNTEER` | 200 | Soft-deletes the current volunteer's account and profile. |
| `PATCH /volunteers/me/availability` | `VOLUNTEER` | 200 | Send `availability` as `AVAILABLE` or `UNAVAILABLE`. |
| `GET /volunteers/me/schedule` | `VOLUNTEER` | 200 | Returns the current volunteer's schedule as an array. |
| `PUT /volunteers/me/schedule` | `VOLUNTEER` | 200 | Send `slots` to replace the schedule. Send `{"slots":[]}` to clear it. |
| `GET /volunteers` | `NGO`, `ADMIN` | 200 | Paged list. Optional `availability` filter. |
| `GET /volunteers/available` | `NGO`, `ADMIN` | 200 | Send required query `day` (0–6) and optional `time` (`HH:mm`). Returns an array of available volunteers with matching slots. |
| `GET /volunteers/{id}` | `NGO`, `ADMIN` | 200 | Returns a volunteer profile by user UUID. |
| `GET /volunteers/{id}/schedule` | `NGO`, `ADMIN` | 200 | Returns a volunteer's schedule by user UUID. |
| `DELETE /volunteers/{id}` | `ADMIN` | 200 | Soft-deletes the volunteer's account and profile. |

A schedule accepts up to 28 slots. Each slot has an integer `dayOfWeek` from 0 (Sunday) through 6 (Saturday), plus `startTime` and `endTime` in 24-hour `HH:mm` format. Each slot ends after it starts. Slots on the same day can meet at a boundary and must otherwise be separate. Availability searches that specify a time include the start of a slot and exclude its end.

## NGO volunteer memberships

NGOs and volunteers read their own memberships. Administrators can read all memberships.

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `POST /ngo-volunteers` | Verified `NGO` | 201 | Send `volunteerId` to invite a volunteer. A prior declined or removed membership can be invited again. |
| `GET /ngo-volunteers` | `NGO`, `VOLUNTEER`, `ADMIN` | 200 | Paged list. Optional membership `status` filter. |
| `GET /ngo-volunteers/{id}` | `NGO`, `VOLUNTEER`, `ADMIN` | 200 | Returns a membership by membership UUID. |
| `POST /ngo-volunteers/{id}/accept` | `VOLUNTEER` | 200 | Accepts the volunteer's own open invitation and sets it to `ACTIVE`. |
| `POST /ngo-volunteers/{id}/decline` | `VOLUNTEER` | 200 | Declines the volunteer's own open invitation. |
| `DELETE /ngo-volunteers/{id}` | `NGO`, `VOLUNTEER` | 200 | Sets the caller's invited or active membership to `REMOVED` if it has no offered or accepted assignment. |

## Reservations and collection assignments

NGOs read their own reservations and assignments. Donors can read reservations for their approved organization's donations and their own older donations without an organization. Volunteers read their own assignments. Administrators can read all reservations and assignments.

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `POST /reservations` | Verified `NGO` | 201 | Send `donationId` to reserve an `AVAILABLE` donation before its pickup deadline. |
| `GET /reservations` | `NGO`, `DONOR`, `ADMIN` | 200 | Paged list. Optional reservation `status` filter. |
| `GET /reservations/{id}` | `NGO`, `DONOR`, `ADMIN` | 200 | Returns a reservation by ID. |
| `POST /reservations/{id}/cancel` | `NGO` | 200 | Send a non-empty `reason` (up to 500 characters). Cancels the caller's `RESERVED` or `ASSIGNED` reservation and its live assignment. |
| `POST /reservations/{id}/assignments` | Verified `NGO` | 201 | Send `membershipId` and optional `notes` (up to 500 characters). Offers the caller's reserved collection to an available volunteer with an active membership before the pickup deadline. |
| `GET /assignments` | `NGO`, `VOLUNTEER`, `ADMIN` | 200 | Paged list. Optional assignment `status` filter. |
| `GET /assignments/{id}` | `NGO`, `VOLUNTEER`, `ADMIN` | 200 | Returns an assignment by ID. |
| `POST /assignments/{id}/cancel` | `NGO` | 200 | Cancels the caller's offered or accepted assignment before pickup and returns its reservation to `RESERVED`. |
| `POST /assignments/{id}/accept` | `VOLUNTEER` | 200 | Accepts the caller's open offer before the pickup deadline and sets the reservation to `ASSIGNED`. |
| `POST /assignments/{id}/decline` | `VOLUNTEER` | 200 | Declines the caller's open offer so the NGO can offer the collection again. |
| `POST /assignments/{id}/pickup` | `VOLUNTEER` | 200 | Records pickup for the caller's accepted assignment between `availableFrom` and the pickup deadline. Sets the donation and reservation to `PICKED_UP`. |

Use the ID from [donation discovery](#donation-discovery-for-verified-ngos) to create a reservation. Cancelling a reservation returns its donation to `AVAILABLE` before the pickup deadline and marks it `EXPIRED` once the deadline has passed. A background sweep expires overdue uncollected donations and their live reservations and cancels their open assignments.

## Delivery records and NGO reporting

| Method and path | Access | Code | Input and result |
| --- | --- | --- | --- |
| `GET /delivery-records` | `NGO`, `VOLUNTEER`, `ADMIN` | 200 | Paged list. Optional `status`, `reservationId`, and `assignmentId`. Administrators can also filter by `needsReview=true` or `needsReview=false`. |
| `GET /delivery-records/{id}` | `NGO`, `VOLUNTEER`, `ADMIN` | 200 | Reads one delivery record by UUID. |
| `POST /delivery-records/assignments/{assignmentId}/report` | `VOLUNTEER` | 201 | After pickup, send `deliveredQuantity` as a positive decimal string with up to 2 decimal places and `recipientName` as a non-empty string up to 150 characters. The quantity must be at most the donated quantity, with whole numbers for meals and boxes. Returns the record, including its ID and `REPORTED` status. |
| `POST /delivery-records/{id}/confirm` | `NGO` | 200 | Confirms a `REPORTED` record that belongs to the caller's reservation. A report submitted after the declared use-by time returns `409`. |
| `POST /delivery-records/{id}/dispute` | `NGO` | 200 | Send a non-empty `reason` (up to 500 characters). Moves the caller's `REPORTED` delivery to `DISPUTED`. |
| `POST /delivery-records/{id}/resolve` | `ADMIN` | 200 | For a disputed or late report, send `decision` as `CONFIRM` or `REJECT` and a non-empty `reason` (up to 500 characters). Confirmation requires the verified `deliveredAt` timestamp with an offset. |
| `GET /reports/ngo` | `NGO` | 200 | Returns an aggregate report for the caller's NGO. |

An NGO reads delivery records for its reservations. Volunteers read records they reported, and administrators can read all records. Review fields include `reviewedById`, `reviewedAt`, `reviewReason`, and `requiresAdminReview`. For admin confirmation, `deliveredAt` must fall on or after pickup and at or before both the declared use-by time and the report time. For older collections without a recorded pickup time, the assignment's acceptance time is used when available.

Confirmation sets the donation and reservation to `DELIVERED` and the assignment to `COMPLETED`. Admin rejection sets the delivery record to `REJECTED`, the donation and reservation to `FAILED`, and the assignment to `CANCELLED`. The NGO report includes reservation counts by status, active volunteers, pending invitations, live assignments, reported and disputed delivery counts, and confirmed quantities grouped by donation unit.

## Workflow values

Use the exact uppercase values in requests and filters. These are the sets declared by the backend.

| Field or resource | Values |
| --- | --- |
| Donor organization | `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED` |
| NGO verification | `PENDING`, `VERIFIED`, `REJECTED` |
| Volunteer availability | `AVAILABLE`, `UNAVAILABLE` |
| NGO volunteer membership | `INVITED`, `ACTIVE`, `DECLINED`, `REMOVED` |
| Donation | `DRAFT`, `AVAILABLE`, `RESERVED`, `PICKED_UP`, `DELIVERED`, `CANCELLED`, `EXPIRED`, `FAILED` |
| Reservation | `RESERVED`, `ASSIGNED`, `PICKED_UP`, `DELIVERED`, `CANCELLED`, `EXPIRED`, `FAILED` |
| Assignment | `OFFERED`, `ACCEPTED`, `DECLINED`, `CANCELLED`, `COMPLETED` |
| Delivery record | `REPORTED`, `CONFIRMED`, `DISPUTED`, `REJECTED` |
