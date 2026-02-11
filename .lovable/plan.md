

# Fix: Admin Password Reset Flow

## Problems Identified

### 1. Stuck "Loading" State with No Escape
When a user lands on `/admin/reset-password`, the page shows "Link wird überprüft..." indefinitely if:
- The recovery token in the URL hash is invalid or expired
- The `PASSWORD_RECOVERY` event never fires
- The user navigates to this page directly without a valid link

There is no timeout, no error message, and no way to go back.

### 2. Overly Broad Session Check
The current code treats ANY existing session as a valid recovery session:
```typescript
supabase.auth.getSession().then(({ data: { session } }) => {
  if (session) setRecoveryReady(true);  // Too broad!
});
```
This means if someone is already logged in and visits `/admin/reset-password`, they'll see the password change form even though they aren't in a recovery flow.

### 3. Redirect URL Hardcoded to Current Origin
The `redirectTo` in `AdminLogin.tsx` uses `window.location.origin`, which in the preview environment gives `https://68e44b8d-...lovableproject.com`. When the app is published to a custom domain like `speaker-list.lovable.app`, recovery emails requested from one domain will redirect to a different domain. This is a minor concern but worth noting.

---

## Proposed Fixes

### Fix 1: Add timeout and back-to-login link on AdminResetPassword

**File: `src/pages/AdminResetPassword.tsx`**

- Add a timeout (e.g. 10 seconds) after which the loading state changes to an error message: "Der Link ist ungultig oder abgelaufen."
- Add a "Zuruck zum Login" link/button so the user can navigate back to `/admin`
- Track whether the `PASSWORD_RECOVERY` event specifically fired (not just any session)

### Fix 2: Properly detect recovery session vs normal session

Instead of treating any session as recovery-ready, check if the URL hash contains recovery parameters or if the auth event is specifically `PASSWORD_RECOVERY`:

- Listen for `PASSWORD_RECOVERY` event (already done)
- For the `getSession()` fallback, check the URL hash for `type=recovery` before enabling the form
- This prevents already-logged-in users from accidentally resetting their password

### Fix 3: Use published URL when available

Update `AdminLogin.tsx` to prefer the published URL for the redirect, falling back to `window.location.origin`. This ensures the recovery email always links to the correct domain.

---

## Technical Changes

### `src/pages/AdminResetPassword.tsx`

1. Add a `timeoutReached` state with a 10-second timer
2. When timeout is reached and `recoveryReady` is still false, show an error card with:
   - "Der Reset-Link ist ungultig oder abgelaufen."
   - A button to go back to `/admin`
   - A button to request a new reset link
3. Replace the `getSession()` check: only set `recoveryReady` if the URL hash contains `type=recovery`
4. Add a "Zuruck zum Login" link on the password reset form as well

### `src/pages/AdminLogin.tsx`

No functional changes needed -- the dialog and API call work correctly. Optionally, pre-fill the reset email from the login email field for better UX.

---

## Summary of Changes

| File | Change |
|------|--------|
| `src/pages/AdminResetPassword.tsx` | Add timeout, error state, back-to-login link, fix session detection |
| `src/pages/AdminLogin.tsx` | Pre-fill reset email from login email field (minor UX improvement) |

