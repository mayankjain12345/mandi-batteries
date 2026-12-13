# R9 PRD

## Problem statement
R9 is a recycling marketplace (a mandi for recyclable material; batteries only for now). R9 sits in the middle of every deal: suppliers list stock, buyers raise requests to R9, admin verifies/approves/matches. Built in 4 phases. Real app for real suppliers and buyers.

HARD PRIVACY RULE (whole product): a buyer must never learn a supplier's name, address, phone, email, pincode, exact location or expected price, and suppliers never see buyers. Enforced on the server with role-checked endpoints and separate response models.

## Personas
- Supplier: scrap dealer / collector / aggregator / OEM, mostly on a phone.
- Buyer: factory or agent.
- Admin: R9 team (08.mayankjain@gmail.com), mostly desktop.

## Architecture
- FastAPI + MongoDB (motor) + React (CRA/craco, Tailwind). All routes under `/api`; OpenAPI at `/api/openapi.json`.
- Backend files: `server.py` (wiring, indexes), `core.py` (config, models), `auth.py`, `orgs.py`, `admin.py`, `emailer.py`, `constants.py`, `data/pincodes.json`.
- Auth: email + 6-digit code (Emergent-managed Resend), opaque session token (hash stored, 30 days) sent as `Authorization: Bearer`.
- Admin role is computed from `ADMIN_EMAILS` env on every request (no admin sign-up).
- Collections: `users`, `sessions`, `otp_codes`, `organisations` (kind supplier|buyer, status pending|verified|rejected, lat/lng), `status_history` (generic entity_type/entity_id), `internal_notes` (generic entity_type/entity_id).
- Response models: `OwnOrgOut` (supplier/buyer own record, no lat/lng/user_id/notes/history) vs `AdminOrgOut`.
- Pincode data: GeoNames India postal codes (CC BY 4.0), 19,238 six-digit pincodes + 403 three-digit prefix centroids as fallback; unknown prefix is rejected.

## Env (backend/.env)
- `ADMIN_EMAILS` comma list of admin emails.
- `TEST_MODE` ("true"/"false"), `TEST_EMAILS`, `TEST_ADMIN_EMAILS`, `TEST_CODE`: test logins. Turn `TEST_MODE` off before real users.
- `EMERGENT_EMAIL_KEY`, `EMAIL_FROM_NAME`, `OTP_SECRET`.

## Implemented
### Phase 1 (13 Dec 2026)
- Landing page with Sell / Buy / Sign in.
- Email one-time-code sign-in: 10 min expiry, single use, 5 wrong tries, 45s resend wait, 8 codes/hour; persistent session; logout.
- Role choice (supplier/buyer), one email = one role once registered.
- Supplier and buyer registration with validation: GSTIN/PAN format, PAN-in-GSTIN match flag (stored), mobile, pincode lookup with lat/lng stored.
- Home with pending / rejected (reason + fix and resubmit) / verified states; profile view/edit (GST/PAN change returns to pending).
- Admin: dashboard, verification queue, supplier and buyer records (search, status/type/city filters), detail with format checks, verify/reject with reason, status history (who/when), internal notes.
- Role guards on frontend routes and backend (401 unauthenticated, 403 wrong role).

### Phase 2 (13 Dec 2026)
- Backend files added: `listings.py`, `assistant.py`, `reference.py`, `storage.py`, `public.py`. Collections: `listings`, `photos`, `conversations`, `counters`.
- Listings with never-reused lot IDs (R9-BAT-000123), statuses draft/in_review/live/reserved/sold/rejected/taken_down, status history on every change.
- Private fields (pickup location, expected price) for supplier + admin only; indicative price range admin only.
- "Add stock" assistant (Claude Sonnet 5.5, Universal Key): English/Hindi/Hinglish, one question at a time, tool-call field saving, resumable, retry on error, English card.
- Photos in Emergent Object Storage, EXIF/GPS stripped, served by opaque ID through auth-checked routes, max 8.
- Supplier My listings (tabs, edit, delete draft, resubmit, no longer available). Admin review queue, all listings with filters, edit, approve (blocked if supplier unverified), reject, take down, reserve, sold, relist.
- Public stock: `GET /api/public/stock`, `/api/public/stock/{lot_id}`, `/api/public/photos/{id}` with allowlist models; only live lots of verified suppliers. Landing page, `/stock/:lotId`, buyer and supplier home previews.
- 15 sample lots (`is_sample: true`, 4 sample supplier orgs, Delhi NCR), idempotent seed; admin "Remove all sample stock" deletes only `is_sample` records.
- Redesign for Indian SMB trade users; stepped registration; "Now serving Delhi NCR" messaging (registration open to any Indian pincode).
- DATA SAFETY RULE: never drop, wipe or bulk-delete; clean up only own test records by exact ID.

### Phase 3 (13 Dec 2026)
- Backend `buyer.py`. Collections `requests` (R9-REQ ids; status new/matching/offer_sent/confirmed/closed; `matched_listing_ids` reserved for Phase 4) and `requirements` (R9-NEED ids; open/closed).
- Verified buyers: live stock nearest band first; band computed on the server only from the buyer's registered location; no API takes a pincode or coordinates for distance. Filters: type, sub-type, brand, min quantity, condition, band, title search.
- Buyer lot page: indicative price range or "Price on request", band, buyer-safe lot history. Raise request, post requirement, My requests, cancel New request / close requirement.
- Buyer address or pincode change returns the account to pending.
- Admin: Open requests / Open requirements on dashboard, read-only requests list and detail.
- Public `/stock` full list. Assistant language fix (script note per message). Animated landing page with industry photos (WebP in `frontend/public/img`), CSS-only motion, reduced-motion support.

### Phase 4 (13 Dec 2026)
- Backend `alloc.py` (all quantity checks; atomic compare-and-set on the lot so two requests cannot take the same quantity) and `pipeline.py` (admin pipeline, matching, requirements board, notes, record activity, sample requests). Collection `allocations`.
- Request stages: new, matching, offer_sent, confirmed, closed, cancelled. Buyer words: Received, Finding stock, Offer sent, Confirmed, Closed, Cancelled. Buyer sees one coverage total and the admin's message only.
- Suggest lots: same battery type (admin can widen), requested lot first, then nearest to the request's delivery location; greedy fill; shortfall shown; lots without the request's unit listed as "needs manual check".
- Confirm allocation: fully taken lots become Reserved, partly taken lots stay Live with reduced quantity for buyers, public and supplier. Closing a Confirmed request sells allocations; cancelling or releasing gives quantity back.
- Supplier history wording never mentions buyers or requests ("Reserved through R9").
- Requirements board: Open, Sourcing, Fulfilled, Closed; filters, search, candidate live lots, notes.
- Internal notes on requests, requirements, listings and organisations (admin only).
- Buyer lot `source`: fixed map scrap_dealer -> "Scrap trade", collector/aggregator -> "Collection network", oem -> empty; admin can hide it per lot.
- Sample buyer with 3 sample requests and 2 sample requirements (`is_sample`); removal action covers them.

### Sessions fix (13 Dec 2026)
- Sessions were already stored in MongoDB (hashed token, 30 days) and the token in localStorage. Added: rolling renewal on activity, client keeps the session through network errors / 5xx / proxy 401s and retries, landing page stays viewable when signed in with role-aware Sell / Buy actions, app logo links to the landing page.

## Backlog
### P0 (next phases)
- Phase 3: buyer sees live stock nearest first (distance band only), search, raise requests, post requirements.
- Phase 4: admin requests pipeline, matching across multiple lots, internal notes on requests.
### P1
- Email users when their verification status changes.
- Pagination on admin lists beyond 200 records.
- GST state code vs chosen state check for admin.
### P2
- Admin management of the admin list from the UI.

## Pre-go-live work (13 Dec 2026)
- Public pages show no stock counts (landing link, filter chips, "See all stock", public stock list). Admin counts unchanged.
- Confirming an allocation: admin picks the next stage (Matching or Offer sent), default Matching.
- Four test accounts and their records removed by exact ID (`/app/scripts/remove_test_accounts.py`): users 4, organisations 3, listings 48, photo records 43, assistant chats 48, requests 75, requirements 23, allocations 35, notes 35, history 570, sessions 206. Sample and real records unchanged; 15 sample lots live at full quantity.
- Kept on purpose: 11 released allocation records flagged `is_sample` (test requests against sample lots) and 6 history lines on sample lots made by test accounts. Stored photo files cannot be deleted (object storage has no delete); they are unreachable without their records.
- Deployment check: no blockers. Test logins switched off in code path: they need TEST_MODE=true AND TEST_LOGINS_ENABLED=yes (unset). Saved TEST_MODE value still reads true and should be set to false via the keys card. Other warning:, unprojected listing queries (fine at current size).
- The fixed test code is no longer in any file; tests read `TEST_CODE` from the environment.
- Backlog: projections/limits on public and matching queries; decide whether to purge the 11 leftover released allocation rows and 6 history lines.
