# Buy-Products — Waste into new

A circular-economy application for industrial businesses, built with React, TypeScript, Vinext, GSAP ScrollTrigger, and Supabase/Postgres.

## Run locally

Requires Node 22.13 or newer.

```powershell
npm ci
npm run dev
```

Open the printed local URL (normally http://127.0.0.1:5173).

## What works

- Typography-led landing page with transparent glass navigation and dock.
- Responsive business workspace and persistent browser-only demo data.
- Material submission, search, category/ownership filters and reuse suggestions.
- Purchase requests with selected tonnes, partial stock reservations, buyer-company reviewer accounts, and completion.
- Photographic illustrations for all five categories with a live listing preview. Sellers can replace the illustration with a JPEG, PNG or WebP photo (3 MB maximum).
- Required quality-report PDFs in private Supabase Storage (10 MB maximum).
- Logistics scenarios with address search, entrance pins, a Google Maps preview and simulated fleet allocation.
- Impact analytics with PDF import for self-reported credits, a printable report and JSON export.
- Regional resource grid, review desk, dark/light themes, accent and ambient colors.
- Supabase email/password registration and sign-in when configured.

## Connect Supabase

1. Create a Supabase project and run `supabase/setup.sql` in its SQL Editor.
2. Copy `.env.example` to `.env.local`. Set the project URL and public publishable/anon key. Never put a service-role key in a NEXT_PUBLIC variable.
3. Enable email confirmations, configure the application's exact production URL and permitted auth redirect URLs in Supabase Auth, and set password/rate-limit policies for production.
4. Restart the development server or rebuild the deployment.
5. Deploy `supabase/functions/order-reviewer` using the Supabase CLI (`supabase functions deploy order-reviewer --project-ref YOUR_PROJECT_REF --no-verify-jwt`) or dashboard editor. The function validates user JWTs itself and validates a separate Vault token for cleanup. Built-in server environment variables supply the service role; never expose it in the browser.
6. Run `supabase/migrations/004_reviewer_cleanup.sql` after deploying the function. For another Supabase project, replace the function URL in that file first. It schedules cleanup every minute; RLS blocks access at exactly seven days after completion even when cleanup is delayed.

For the current release, apply [005_marketplace.sql](supabase/migrations/005_marketplace.sql) after 003 and before publishing the frontend. Fresh installations already include 005 in setup.sql. The new client reads the security-invoker marketplace view. Publishing requires condition text, with an optional JPEG, PNG or WebP photo up to 3 MB. Only the seller, accepted buyer and assigned reviewer can see the full pickup address. Businesses can see available listings with reports. Reserved and sold listings are restricted to participants. Keep the client and database upgrade together because the previous client selects restricted columns.

Apply [006_order_details.sql](supabase/migrations/006_order_details.sql) after 005 for existing projects. Fresh installations include it in setup.sql. Orders store the company names and pickup city at request time. Earlier orders use the names available when the migration runs. Full street addresses still follow the marketplace access rules.

For an older deployment, apply `003_purchase_workflow.sql` once before deploying the new frontend, then deploy the function and run `004_reviewer_cleanup.sql`. `setup.sql` includes an idempotent guard for migration 003 on fresh/repeated setup.

Apply [007_reviewer_assignment.sql](supabase/migrations/007_reviewer_assignment.sql) after 006 on existing projects. It handles trusted reviewer metadata set after Auth inserts the login. The order-reviewer function verifies the assignment before reporting success. Existing unlinked logins require individual verification before repair.

Each business account represents one company. The buyer company creates one dedicated reviewer login per accepted order, using a display name, a unique username and a password. The buyer can edit the suggested username before creating the account. Reviewers sign in with the username shown on the order and their password. Existing `review-<order UUID>@review.buy-products.local` logins work with or without the domain. Deploy the updated `order-reviewer` function with its `_shared` module before publishing the frontend to enable custom usernames. Older deployments continue to assign the order-based username. No emails are sent. Share credentials securely with the actual company reviewer. Buyer/supplier accounts cannot themselves inspect, and old global mediator roles no longer authorize inspection. A reviewer is restricted to its assigned order and quality PDF. The account expires seven days after supplier completion and is deleted by the scheduled Auth Admin API cleanup. Audit events and assignment records survive deletion. A supplier decline or failed inspection requires a reason. After a pass, the buyer confirms receipt and the supplier completes the purchase. Failed inspections block completion; cancellation/reinspection is not implemented.

Purchase requests snapshot quantity, unit price and report path. Stock is reserved on acceptance under listing row locks, and completion does not deduct it again. Other buyers can purchase the remaining amount. No payment collection or payment status tracking is implemented. Existing listings without a PDF must have one attached through their owner's listing details before new purchases. Reports are immutable once attached; uploads validate PDF signature in the client and MIME/size/path/ownership in Storage and database policies. This is not malware scanning or independent certification.

Without configuration, Buy-Products clearly labels its workspace as a demo and disables account submission. The demo intentionally permits role exploration and must not be treated as authorization for real data.

### Carbon credit reports

For an existing Supabase project, run [008_credit_reports.sql](supabase/migrations/008_credit_reports.sql) after 007 to enable private, cross-device reporting. Fresh installations include it in setup.sql. The database limits each business to its own records and rejects repeated document fingerprints and registry/reference pairs.

In Impact analytics, choose **Upload report** and select a single issuance PDF (10 MB and 50 pages maximum). Check the suggested quantity or enter the whole number of credits manually. Add the issuer, issuance reference and date, then confirm and save. **Generate report** opens the record list for review, removal and printing to PDF. **Export JSON** includes reported_carbon_credits and leaves issued_carbon_credits null because registry issuance is unverified.

Only the entered details and a SHA-256 file fingerprint are stored. The original PDF stays on the device. Demo records and business records created before the table exists are local to this browser. Clearing site data removes them. On shared devices, browser storage is accessible to other users of the same browser profile. After migration, older browser entries stay local and are labeled in the report. To sync one, remove the browser entry and import its source PDF again.

The total is historical issuance as declared by the business. Text matching can miss scans or misread a label. It cannot validate authenticity, check serial range overlap, detect all retirements or confirm a current balance. Only a registry can establish these facts.

## Demonstration

Open the marketplace without signing in and request 0.25 tonnes of pine sawdust. Use the demo role selector to accept as Supplier, assign an inspector as Buyer, pass as Reviewer, confirm receipt as Buyer, and finish as Supplier. Admin can search the sample orders without changing them. The roles simulate accounts locally and never grant live privileges. Switch roles with the selector instead of signing out. Demo photos stay in browser storage, subject to quota. Quality reports are simulated.

Impact includes completed purchases and sales once per visible order. Diverted kg assumes full reuse and equals completed tonnes multiplied by 1,000. Illustrative emissions sum each order’s tonnes multiplied by its category factor. Orders missing category data are omitted from the emissions estimate.

## Maps

The app uses Google Maps web embeds and direct links by default. To use the [Maps Embed API](https://developers.google.com/maps/documentation/embed/embedding-map), set `NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY` at build time with a browser key restricted to your site origins and the Maps Embed API. Map content needs an internet connection.

### Automatic driving distance

In the local Logistics Lab, enter a public business address or landmark in India, include the city, and choose **Find address**. Select a match for each end of the route. If only a street matches, confirm the entrance on the map. You can also choose **Set pin** directly or paste decimal coordinates in latitude, longitude order. Distance updates automatically. Choose **Run estimation** for fleet costs, trips and emissions.

The free version uses these services.

- City names resolve locally using an India extract from [GeoNames](https://www.geonames.org/export/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), see scripts/build-route-cities.py). City centres give approximate distances.
- Only explicit searches (button or Enter) send address text to [OpenStreetMap Nominatim](https://operations.osmfoundation.org/policies/nominatim/). Never submit personal or confidential information. The local Vite server shares a one-request-per-1.2-seconds limit across tabs and caches up to 100 searches in memory for reuse within one hour. Run one local instance at a time. The server setting ADDRESS_SEARCH_URL can point to a compatible HTTPS search endpoint.
- The pin picker loads OpenStreetMap tiles. Selected coordinates go to [OSRM](https://routing.openstreetmap.de/about.html) for driving distance and Google Maps for the preview. These services require internet access and can choose different roads.

Vite development and preview support address search on localhost or 127.0.0.1. The production Vercel function uses a private Blob store to space searches across instances. Only a timestamp is written to the store. If the limiter is unavailable, search stops and users can still set pins. Public services are intended for occasional use.

To calculate with Google instead, set `NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY` before building. Use a website-restricted browser key with the [Maps JavaScript API and Routes API](https://developers.google.com/maps/documentation/javascript/routes/start) enabled. This option requires a billing-enabled Google project. No Google routing request is made without this key. The map preview is independent of the road distance, so the highlighted route may vary. Only Run estimation computes fleet costs, trips and emissions.

## Important product boundaries

Smart Matching ranks available seller listings against buyer requirements. The category must match, and each optional keyword must occur as a word in the material name or condition. The buyer’s listings, depleted inventory and active orders are excluded. The score uses price (35% × budget/price, capped at full marks), remaining stock (35% × available/requested, capped at full marks) and proximity (30% × 100/(100 + straight-line kilometres between city centres)). Free offers receive full price credit. Unknown distances receive zero proximity credit. Only same-city offers meeting the budget and quantity reach 100%. Ties favour lower price, shorter distance and higher stock. Material suitability still requires inspection. Example requirements appear in the demo only. Logistics accepts Indian locations and displays Google Maps directions. The simulated fleet uses the calculated one-way road distance. Routes are for standard cars and do not account for truck restrictions. The Resource Grid groups visible listings by city. The Resource Grid sends only city names to the map, with India as the default country. Emissions factors are illustrative, exclude transport and processing, and are not independently verified. No carbon credits are issued. Prices are INR, quantities tonnes. The first 500 listings and visible transactions are loaded; pagination should be added before larger deployments. Payments and legally binding transactions are not implemented. Failed quality inspections remain blocked for manual resolution.

## Checks

Run `node --test tests/credits.test.mjs tests/matching.test.mjs` for the reporting and seller ranking checks. In a disposable PostgreSQL instance, run `tests/credits.sql` after the Auth and purchase platform stubs and `supabase/setup.sql` to test duplicates and account isolation.

```powershell
npx tsc --noEmit
node --test --experimental-strip-types tests/domain.test.mjs
npm run build
```

`tests/auth-stub.sql` and `tests/rls.sql` are for a disposable PostgreSQL instance only. The first supplies a minimal Supabase Auth stub; do not apply it to a real project. Run stub, migration, then RLS tests with `psql -v ON_ERROR_STOP=1`.

Security review: `security/DIFFERENTIAL_REVIEW_REPORT.md`. Generated Semgrep and Graphify reports are kept locally and excluded from Git.

## Design and sources

Clash Display and Satoshi are served through Fontshare; system sans-serif fallbacks work when the font service is unavailable. GSAP animations respect reduced-motion preferences and clean up on navigation.

Implementation references: https://supabase.com/docs/reference/javascript/auth-signup and https://gsap.com/docs/v3/Plugins/ScrollTrigger/.

## Deploy to Vercel

Use the Vercel configuration included in this repository. It builds the React workspace and a server function for address lookup. Supabase handles authentication, database permissions and purchases.

- Build command: `npm run build:vercel`
- Output directory: `vercel-dist`
- Framework preset: Other
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public publishable key only)
- Connect a private Vercel Blob store to production for the shared search clock. Keep its credentials server-side. Search requires the production environment and a same-origin request.

Set the production site URL in Supabase Auth URL Configuration after deployment so confirmation emails return to the deployed application. Never upload `.env.local` or database credentials. The `index.html` file is the Vercel build entry; the normal local development command remains `npm run dev`.

## Purchase workflow tests

Run `node --experimental-strip-types --test tests/domain.test.mjs tests/purchases.test.mjs tests/maps.test.mjs tests/driving.test.mjs tests/addresses.test.mjs tests/listings.test.mjs` and `npx tsc --noEmit`. In a **disposable local PostgreSQL database only**, apply `tests/auth-stub.sql`, `tests/purchase-platform-stub.sql`, migrations 001–003 plus 005 and 006, and `tests/purchases.sql` using `psql -v ON_ERROR_STOP=1`. The Storage/Auth stubs are not for a hosted Supabase project. Migration 004 requires hosted Cron, pg_net and Vault; check its job and HTTP results after deployment.
