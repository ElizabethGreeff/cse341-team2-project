# Feature Set 1: Core Authentication

**Specification version:** 2.0  
**Status:** Reviewed; ready for implementation  
**Feature area:** Authentication and authorization

## 1. Goal

Provide account registration, sign-in, sign-out, session-based authentication, and role-based access control for Kizuna Rail. Public registration creates customer accounts only. Administrators receive the `admin` role through a trusted setup process, never from a public form.

The feature provides reusable page and API middleware. The Admin Dashboard is the initial admin-protected page. API middleware behavior is specified and must be testable independently.

## 2. Scope

- Mongoose models for users and roles.
- Idempotently ensure standard roles exist during database initialization/import.
- Register, login, and logout page/form routes.
- Bcrypt password hashing and safe session lifecycle.
- Load the authenticated identity into `req.user` and `res.locals.user`.
- Reusable page/API authentication and role middleware.
- An admin-only dashboard.
- Automated tests and local plus deployed Render verification.

## 3. Data model and collections

Use Mongoose models backed by MongoDB `roles` and `users` collections. Schema modules reside in `src/models/schemas/`.

### 3.1 Role

| Field | Type | Constraints |
| --- | --- | --- |
| `name` | String | Required, trimmed, unique; only `customer` or `admin` |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

### 3.2 User

| Field | Type | Constraints |
| --- | --- | --- |
| `displayName` | String | Required, trimmed, non-empty; maximum 100 characters |
| `username` | String | Required, trimmed, lowercase, unique; 3-32 characters; letters, digits, `_`, `-` only |
| `email` | String | Required, trimmed, lowercase, unique; valid email; maximum 254 characters |
| `passwordHash` | String | Required; bcrypt hash only |
| `role` | ObjectId | Required reference to a `Role` document |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Do not return `passwordHash` or plaintext passwords to the browser, include them in a session, or log them. Login lookups may retrieve the hash internally only for password verification.

### 3.3 Role assignment and initialization

- Public registration always assigns the existing `customer` role.
- A submitted `role`, `roleId`, or equivalent field is ignored or rejected and never influences account privileges.
- `admin` assignment is restricted to a trusted database/setup process; no public admin-creation endpoint exists.
- Run the role initializer more than once in tests and verify no duplicate roles or destructive user changes.

## 4. Session and request identity

After login, `req.session.user` contains only the following fields:

```json
{
  "id": "MongoDB user id as a string",
  "displayName": "User-facing name",
  "username": "normalized username",
  "email": "normalized email",
  "role": "customer"
}
```

`role` is the role name, not a Mongoose document. Do not put the password, password hash, or full user/role documents in the session. Session middleware must set `req.user` from `req.session.user` and assign the same safe identity to `res.locals.user`.

On successful login, regenerate the session ID before saving the authenticated user to prevent session fixation. On logout, destroy the session and clear the session cookie. A session regeneration or destruction failure must not be reported as a successful state change.

### Cookie and session-store requirements

- Session cookie: `HttpOnly`, `SameSite=Lax` or stricter, and `Secure` in production.
- Session lifetime: one hour of inactivity; activity may renew the inactivity window, matching the current application behavior.
- Production: require a `SESSION_SECRET` containing at least 32 cryptographically random bytes, supplied through Render environment configuration, and use a persistent session store. Do not deploy the development fallback secret or Express's default in-memory store.
- Use a MongoDB-backed session store or another approved persistent store. Set session expiration/cleanup so expired sessions are removed.
- When deployed behind Render's HTTPS proxy, configure Express to recognize the trusted proxy so secure cookies work. Do not trust arbitrary client-provided forwarded-protocol headers.
- When a user's role is changed by a trusted operator, invalidate that user's active sessions or require reauthentication so an old session cannot retain former privileges.

### 5.1 Registration

#### `GET /register`

| User | Status and behavior |
| --- | --- |
| Signed out | `200`; render registration form and CSRF token |
| Signed in as customer | `302`; redirect to `/` |
| Signed in as admin | `302`; redirect to `/admin` |

#### `POST /register`

Form fields: `displayName`, `username`, `email`, `password`, `confirmPassword`, and a valid CSRF token.

| Condition | Status and behavior |
| --- | --- |
| Valid new account | `302`; redirect to `/login?registered=1`; create a customer account |
| Missing/invalid field or password mismatch | `400`; render registration form with a safe error |
| Missing/invalid CSRF token | `403`; render registration form with a safe error |
| Duplicate username or email | `400`; render form with the same generic duplicate-account message; do not identify which value is already in use |
| Registration rate limit exceeded | `429`; render a generic retry message and set `Retry-After` |
| Unexpected database error | `500`; render generic error; log details server-side only |

### 5.2 Login

#### `GET /login`

| User | Status and behavior |
| --- | --- |
| Signed out | `200`; render login form and CSRF token |
| Signed in as customer | `302`; redirect to `/` |
| Signed in as admin | `302`; redirect to `/admin` |

When `registered=1` is present, display a registration-success notice. The query parameter is informational only and never authenticates the visitor.

#### `POST /login`

Form fields: `email`, `password`, and a valid CSRF token.

| Condition | Status and behavior |
| --- | --- |
| Valid customer credentials | `302`; establish session and redirect to `/` |
| Valid admin credentials | `302`; establish session and redirect to `/admin` |
| Missing email/password | `400`; render login form with a safe error |
| Missing/invalid CSRF token | `403`; render login form with a safe error |
| Unknown email or incorrect password | `401`; render the same generic `Invalid email or password.` error for both |
| Login rate limit exceeded | `429`; render a generic retry message and set `Retry-After` |
| Unexpected database/session error | `500`; render generic error without internal details |

### 5.3 Logout

#### `POST /logout`

An authenticated session requires a valid CSRF token. If there is no authenticated session, the route may clear a stale cookie and redirect without changing authenticated state. There is no `GET /logout` route.

| Condition | Status and behavior |
| --- | --- |
| Session destroyed and cookie cleared | `302`; redirect to `/` |
| No authenticated session | `302`; redirect to `/` |
| Authenticated session with missing/invalid CSRF token | `403`; render a generic forbidden error |
| Session destruction fails | `500`; render a generic error; do not claim logout succeeded |

The navigation logout form must use POST and include the CSRF token.

### 5.4 Admin dashboard

#### `GET /admin`

| User | Status and behavior |
| --- | --- |
| Authenticated admin | `200`; render the dashboard with “Welcome to the Admin Dashboard” |
| Signed out | `302`; redirect to `/login` |
| Authenticated customer or other non-admin | `403`; render the standard forbidden page |

## 6. Middleware contracts

Authentication middleware lives in `src/middleware/auth.js` Authorization is based on the safe `req.user` identity loaded from the session.

### `requireApiLogin()`

- Authenticated user: call `next()`.
- Unauthenticated user: stop the chain and return HTTP `401` with JSON:

```json
{ "error": "Authentication required" }
```

### `requirePageLogin()`

- Authenticated user: call `next()`.
- Unauthenticated user: HTTP `302` redirect to `/login`.

### `requireApiRole(role)`

- Unauthenticated user: HTTP `401`, `{ "error": "Authentication required" }`.
- Authenticated user lacking the requested role: HTTP `403`, `{ "error": "Forbidden" }`.
- Authenticated user with the requested role: call `next()`.

### `requirePageRole(role)`

- Unauthenticated user: HTTP `302` redirect to `/login`.
- Authenticated user lacking the requested role: HTTP `403`, render the standard forbidden page.
- Authenticated user with the requested role: call `next()`.

The requested role is a role name such as `admin` or `customer`. A missing, malformed, or unrecognized session role must never grant access. API middleware must not expose session contents or role internals.

## 7. User experience and navigation

| State | `/register` and `/login` | `/admin` | Protected API |
| --- | --- | --- | --- |
| Signed out | Forms available | Redirect to `/login` | `401` JSON |
| Customer | Redirect to `/` | `403` forbidden page | Login-only middleware permits; admin-role middleware returns `403` JSON |
| Admin | Redirect to `/admin` | Dashboard `200` | Login-only and admin-role middleware permit |

The shared navigation displays only safe user information. Signed-in users see their display name and a POST logout form. Only admins see the Admin link. Signed-out users see Login and Register links. Do not include the user's email or role ID in visible navigation.

## 9. Test plan

### Models and initialization

1. Validate required user fields, username/email normalization and constraints, password hash presence, and role reference.
2. Verify role values are restricted to `customer` and `admin`; database unique indexes reject duplicate role names, usernames, and emails.
3. Run initialization/import twice and confirm exactly one of each standard role exists.
4. Confirm initialization does not delete existing users or roles.
5. Verify user lookup populates the role only as needed for login and that public/session representations omit `passwordHash`.

### Registration and login

1. Signed-out `GET /register` and `GET /login` return `200` forms with valid CSRF tokens.
2. Valid registration returns `302` to `/login?registered=1`; verify normalized values, bcrypt hash, customer role, and no active session.
3. Submit an admin role field during registration; verify it cannot create an admin.
4. Test missing values, invalid email, username format/length, password below 8 characters, password over 72 UTF-8 bytes, and mismatch; verify `400`, safe errors, and no password echo. Missing/invalid CSRF returns `403`.
5. Test duplicate username/email and a simulated unique-index race; verify `400` and the same generic duplicate message.
6. Test valid customer/admin login redirects, minimal session shape, changed session ID, and CSRF behavior.
7. Test missing login fields (`400`), invalid CSRF (`403`), wrong password and unknown email (`401` with identical error), database/session failure (`500` generic), and rate limiting (`429` with `Retry-After`).
8. Verify no login or registration response includes a password, password hash, or internal exception.

### Logout and middleware

1. POST logout with a valid token clears/destroys the session and redirects; the previous cookie can no longer reach `/admin`.
2. Test logout with no session and logout session-store failure; verify the specified redirect or `500` behavior.
3. Verify GET `/logout` does not mutate authentication state.
4. For `requireApiLogin()`: signed-out is `401` JSON with exact error key/body; signed-in calls `next()`.
5. For `requireApiRole('admin')`: signed-out is `401`; customer is `403` JSON; admin calls `next()`.
6. For `requirePageLogin()`: signed-out redirects to `/login`; signed-in calls `next()`.
7. For `requirePageRole('admin')`: signed-out redirects; customer receives `403` page; admin calls `next()`.
8. Verify missing or malformed roles are denied.

### Admin route and navigation

1. Signed-out `GET /admin` redirects to `/login`; customer receives `403`; admin receives `200` with the required welcome text.
2. Signed-in customer/admin visits to login/register redirect to `/` and `/admin` respectively.
3. Verify navigation shows Login/Register when signed out, display name/logout when signed in, and Admin link only for admins.
4. Verify CSRF tokens are present and accepted on each auth POST form; missing or invalid tokens receive `403`.

### Local and Render deployment expectations

1. Run automated tests against the isolated test database and relevant lint checks.
2. Locally, configure MongoDB and `SESSION_SECRET`; verify register, customer/admin login, dashboard authorization, logout, CSRF failures, and rate-limit behavior.
3. On the deployed Render test/staging application, verify the auth page/form routes and `/admin` behavior using dedicated test accounts only.
4. Confirm Render environment contains a secret with at least 32 cryptographically random bytes and the database URI without committing either to source control; verify HTTPS cookies have `Secure`, `HttpOnly`, and the configured SameSite attribute.
5. Confirm the persistent session survives a normal application restart/redeploy until its expiry, and logout invalidates it.
6. Confirm the deployed database has both standard roles before registration, and test registration/login against the deployed MongoDB database without creating real customer accounts.
7. Do not run the current full `db:import` against a live Render database solely to seed roles; it replaces starter collections and clears confirmations. Use the idempotent, role-only initializer or a verified isolated staging database.