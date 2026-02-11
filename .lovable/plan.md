

# Fix: Password Reset Redirect to Correct Domain

## Problem

The password reset email link currently goes through the authentication verify endpoint, which redirects users. Two issues:

1. **The redirect URL from the email points to the Lovable preview domain** (`68e44b8d-...lovableproject.com`) rather than the actual standalone website the end-users will use
2. **The redirect URL may not be in the allowed list**, causing the system to show a default login page instead of your app's reset password page

## Root Cause

In `AdminLogin.tsx`, the redirect is set as:
```
redirectTo: window.location.origin + '/admin/reset-password'
```

This captures whatever domain the admin happens to be on when they request the reset -- which during development is the Lovable preview URL, not the production domain.

## Solution

### Step 1: Configure Allowed Redirect URLs

The project's authentication system needs to know which URLs are allowed for redirects. This requires adding your production domain to the allowed redirect URL list via the backend configuration.

Once you publish and connect a custom domain (e.g., `yourdomain.com`), we need to ensure `https://yourdomain.com/admin/reset-password` is in the allowed redirect URLs.

### Step 2: Update the Redirect URL Logic

Update `AdminLogin.tsx` to always use the correct production URL rather than `window.location.origin`. Two approaches:

**Option A (Recommended):** Use `window.location.origin` but ensure the allowed redirect URLs include all valid domains (preview + production). This way it works in both environments automatically.

**Option B:** Hardcode the production domain or use an environment variable. This is less flexible but guarantees the correct domain.

Since `window.location.origin` actually works correctly (it captures the current domain), the real fix is ensuring the **allowed redirect URLs** in the auth configuration include your app's domain.

### Step 3: What Needs to Change

**No code changes are needed** -- the current `window.location.origin` approach is correct. The issue is configuration:

1. **Publish the project** to get a stable URL (e.g., `yourapp.lovable.app` or a custom domain)
2. **Add the published URL** to the allowed redirect URLs in the auth configuration

For immediate testing in the preview environment, the preview URL (`https://68e44b8d-...lovableproject.com`) should already work since Lovable Cloud automatically allows it.

### Step 4: Verify the Email Template

The recovery email is sent through Lovable Cloud's email hook system. The link in the email goes to:
```
https://[supabase-url]/auth/v1/verify?token=...&type=recovery&redirect_to=https://[your-domain]/admin/reset-password
```

After verification, the system appends the access token to the redirect URL hash, and the `AdminResetPassword.tsx` page picks it up via `onAuthStateChange` listening for the `PASSWORD_RECOVERY` event.

## Action Items

| Action | Who | Status |
|--------|-----|--------|
| Publish the project to get a stable URL | You | Needed |
| Connect a custom domain (optional) | You | Optional |
| Auth redirect URLs are auto-configured by Lovable Cloud | Automatic | Should work |
| Test the full flow on the published URL | You | After publishing |

## Important Note

The "lovable-login page" you're seeing is likely Lovable Cloud's default auth redirect page that appears when the redirect URL isn't properly matched. Once the project is **published** and accessed from its published URL (not the preview), the flow should work correctly because:

1. `window.location.origin` will capture the published domain
2. Lovable Cloud auto-allows published project URLs for auth redirects
3. The `/admin/reset-password` route and page are already correctly implemented

## Summary

No code changes needed. The fix is operational: **publish the project** so the auth system recognizes the domain as allowed for redirects. The current code with `window.location.origin` is the correct approach.

