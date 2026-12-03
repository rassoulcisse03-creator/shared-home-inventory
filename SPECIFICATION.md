# Shared Home Inventory

Application specification | KIC Advanced Information Network | 3 December 2026 | v1.1 (reviewed and approved)

Change log: v1.1 (3 Dec 2026, approved by MRC) adds the `profiles` table for user labels (§7, §8) and states how the database fills created_by / updated_by (nullable, ON DELETE SET NULL); F02 names must not be blank.

## 1. Purpose and scope
Build a small web application that lets the members of one family keep a shared list of the things stored in their home (fridge, wardrobe, cupboard), so they know what they have without opening every cupboard. The same application must work on a PC and a smartphone. This is a classroom prototype, not a production service.

Core features: authentication, shared inventory, add / view / edit / delete items, filter by storage place.
Optional extensions (only after the core works): expiry warnings, shopping list, AI recipe suggestion from fridge items.
Out of scope: several households, barcode scanning, photos, notifications by email or push, public registration, admin dashboard, offline mode.

## 2. Users and scenarios
- One household only. The developer creates the family accounts (at least two test users) in Supabase Auth. Public sign-up is disabled. All approved users share the same inventory.
- User A (smartphone, in front of the fridge) adds "Milk, 2, Fridge, expires 10 Dec".
- User B (PC) signs in, opens the Fridge filter and sees the milk with its quantity and expiry date.
- User B drinks one milk and changes the quantity from 2 to 1. User A refreshes and sees 1.
- When the milk is finished, any family member deletes the item after confirmation.
- (Optional) A user asks for a recipe idea based on the items in the fridge.

## 3. Technology and development environment
- Design: discussion with an AI assistant; this file is reviewed and approved before implementation.
- Development: VS Code, GitHub Copilot, Git, GitHub.
- Frontend: responsive HTML, CSS and browser JavaScript. No frontend framework.
- Backend: Node.js (LTS) and Express. npm with a lockfile.
- Hosting: one Render Web Service serving both frontend and API over HTTPS.
- Managed backend: Supabase Auth and PostgreSQL with Row Level Security (RLS).
- Optional external AI: OpenAI API, called from the server only.

## 4. System architecture and data flow
- Development flow: specification -> VS Code / Copilot -> Git commit and push -> GitHub -> Render.
- Browser -> Render: loads the frontend and calls the same-origin API over HTTPS.
- Browser -> Supabase Auth: signs in with the public project URL and publishable key; receives an access token.
- Browser -> Render API: sends the access token as a Bearer token. The server verifies it with Supabase Auth.
- Render -> Supabase PostgreSQL: uses the publishable key and the verified user's token. RLS enforces access. No service-role key.
- (Optional) Render -> OpenAI: sends only item names and quantities, never user IDs or emails.

## 5. Functional requirements
- F01 Authentication: email/password sign-in, sign-out, session handling. Signed-out users see only the login screen; protected APIs reject missing or invalid tokens.
- F02 Add item: name (1-100 characters, required, not blank: at least one non-space character), quantity (whole number 0-999, default 1), place (Fridge, Wardrobe or Cupboard, required), expiry date (optional), note (0-200 characters, optional). The server records who created it and when.
- F03 View items: list all household items, sorted by place then name. Show name, quantity, place, expiry date, note, and who last changed it. Filter buttons: All / Fridge / Wardrobe / Cupboard. Refresh button.
- F04 Edit item: any signed-in family member can change any field. The server records who changed it and when.
- F05 Delete item: any signed-in family member can delete an item after a confirmation dialog.
- F06 Expiry warning (optional): items whose expiry date is today or past are highlighted in red; within 3 days, in orange.
- F07 Shopping list (optional): a "To buy" flag on items, and a view showing only flagged items.
- F08 Recipe idea (optional AI): on demand, send the names of Fridge items to the AI and show one simple recipe suggestion, labelled as AI output. If AI is not configured or fails, the rest of the app keeps working.

## 6. User interface
- Login screen: email, password, Sign In, status/error message. No Sign Up button.
- Inventory screen: signed-in user label, Sign Out, filter buttons (All / Fridge / Wardrobe / Cupboard), Refresh, item list, Add Item button.
- Item form (add and edit): name, quantity, place (drop-down), expiry date (date picker), note, Save, Cancel.
- Each item row: Edit and Delete buttons.
- One responsive layout, readable on a phone, touch-friendly buttons.

## 7. Data and API design
Table `items`: id (UUID primary key), name (text), quantity (integer, default 1), place (text, one of 'fridge', 'wardrobe', 'cupboard'), expiry_date (date, nullable), note (text, nullable), created_by (UUID -> auth.users), created_at (timestamptz, default now), updated_by (UUID -> auth.users), updated_at (timestamptz). Database CHECK constraints repeat the validation rules of F02. No passwords stored in this table. Users are shown by a short label, not their email. created_by and updated_by are nullable with ON DELETE SET NULL: if a user is deleted from Supabase Auth, their items are kept and the author is shown as "Unknown". On insert, updated_by and updated_at equal created_by and created_at. The database sets created_by (default auth.uid()) and, on every update, updated_by = auth.uid() and updated_at = now() through a trigger; created_by and created_at cannot be changed by the app. When a user is deleted, the trigger lets ON DELETE SET NULL clear created_by / updated_by and leaves updated_at unchanged.

Table `profiles`: id (UUID primary key -> auth.users), label (text, 1-30 characters, e.g. "Mom"). It holds the short label shown instead of the email. RLS enabled: authenticated users can select all rows; nobody can insert, update or delete through the API. The developer fills it once in the Supabase SQL Editor after creating the users. An item whose author has no profile row is shown as "Unknown".

Endpoints (all except config require authentication):
- GET /api/config: public Supabase settings and whether AI is available.
- GET /api/items?place=fridge: list items (place filter optional).
- POST /api/items: add an item.
- PUT /api/items/:id: edit an item.
- DELETE /api/items/:id: delete an item.
- POST /api/recipe (optional): recipe idea from current Fridge items, read from the database, not from the client.

## 8. Security, privacy and failure handling
- RLS enabled on `items`: authenticated users can select, update and delete all items (shared household); insert only with created_by = auth.uid(); update only with updated_by = auth.uid(); anonymous users have no access. RLS enabled on `profiles`: authenticated users can select only. Public sign-up disabled.
- The server takes the user's identity from the verified token, never from a user ID sent by the browser.
- Validate all input on the server. Display item text as text, not HTML. Return 400 / 401 / 404 / 500 errors without leaking secrets.
- Secrets (OPENAI_API_KEY) live only in local .env (ignored by Git) and in Render environment variables. Only .env.example with placeholders is committed.
- (Optional AI) Send only item names; limit request size; handle timeouts; one request at a time per user.
- Known limit of this prototype: since everyone in the household can edit everything, there is no protection against a family member deleting an item by mistake. Test data only.

## 9. Setup and deployment requirements
1. Create a GitHub repository, clone it in VS Code, add this file as SPECIFICATION.md.
2. Create a Supabase project, apply the reviewed SQL migration (table + RLS), disable public sign-up, create two test users.
3. Copy .env.example to .env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, optional OPENAI_API_KEY and OPENAI_MODEL.
4. npm install, npm start, open the local URL, test.
5. Check that no secret is tracked, commit and push.
6. Render: new Web Service from the repository, build command npm ci, start command npm start, set environment variables, listen on 0.0.0.0 and process.env.PORT.
7. Test on PC and smartphone; record actual results.

## 10. Acceptance criteria
- AC01: a signed-out user cannot read, add, edit or delete items, through the page or a direct API call.
- AC02: two approved test users can sign in and out; there is no way to register publicly.
- AC03: user A adds an item on a phone; user B sees it on a PC after Refresh, with correct place and author.
- AC04: user B edits the quantity of A's item; A sees the new value after Refresh. Either user can delete an item after confirmation.
- AC05: the place filters show only the matching items.
- AC06: invalid input (empty or blank name, negative quantity, unknown place, name over 100 characters) is rejected with a clear message; HTML-like text is shown as plain text.
- AC07: no secret appears in the browser files, the repository or the documentation.
- AC08: (optional features) expiry colours, shopping list and recipe idea work when implemented; when the AI is off or fails, the inventory still works.
- AC09: another developer can recreate the app by following README and DEPLOYMENT.

## 11. Deliverables and change control
- SPECIFICATION.md (this document, approved version).
- Source code, package.json, lockfile, SQL migration, .gitignore, .env.example.
- README.md, USER_GUIDE.md, DEPLOYMENT.md, TEST_REPORT.md (actual results only).
- All stored in GitHub. Any change to requirements or technology is approved by MRC first, and the specification and tests are updated together.

## 12. Implementation handoff
Read SPECIFICATION.md before writing code. Ask about unclear requirements, propose a plan, and wait for approval. Implement the core features (F01-F05) first, explain the manual Supabase and Render setup, then the optional features (F06-F08). Test against the acceptance criteria and report what is not done. Do not change the technology stack or expose secrets.
