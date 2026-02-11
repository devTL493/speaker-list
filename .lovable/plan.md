

# Password Recovery Implementation

## Context

The project has **two separate authentication systems**, each needing a different recovery approach:

| System | Auth Method | Recovery Approach |
|--------|------------|-------------------|
| Admin login (`/admin`) | Supabase Auth (email + password) | Standard email-based password reset |
| Event participants (`/event/:id`) | Custom passphrase (bcrypt hash, no email) | Host can reset a participant's passphrase |

---

## Part 1: Admin Password Reset (Email-Based)

### Flow

1. User clicks "Passwort vergessen?" on the admin login page
2. User enters their email address
3. System sends a password reset email via Supabase Auth
4. User clicks the link in the email, which redirects to `/admin/reset-password`
5. User enters and confirms a new password
6. User is redirected to admin login

### Changes

**1. Update `src/pages/AdminLogin.tsx`**
- Add a "Passwort vergessen?" link below the login button
- Add a dialog/form state for entering the reset email
- Call `supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/admin/reset-password' })`

**2. Create `src/pages/AdminResetPassword.tsx`**
- New page at route `/admin/reset-password`
- Listens for `PASSWORD_RECOVERY` event via `supabase.auth.onAuthStateChange`
- Shows a form with `PasswordWithConfirmation` component (reusing existing component)
- Calls `supabase.auth.updateUser({ password })` to set the new password
- Redirects to `/admin` on success

**3. Update `src/App.tsx`**
- Add route: `/admin/reset-password` pointing to `AdminResetPassword`

---

## Part 2: Event Participant Passphrase Reset (Host Action)

Since event participants authenticate with a name + passphrase (no email), traditional password recovery is impossible. Instead, a **host can reset any participant's passphrase**.

### Flow

1. Host sees a "reset passphrase" option next to each participant in the host controls
2. Host clicks it, enters a new passphrase for that participant
3. The database function updates the participant's passphrase hash
4. The participant can now sign back in with their name + the new passphrase

### Changes

**1. Create database function `reset_participant_passphrase`**
- Parameters: `p_event_id`, `p_session_token`, `p_participant_id`, `p_new_passphrase`
- Verifies the caller is a host via `verify_host_by_token`
- Updates the `passphrase_hash` on the target participant
- Requires the new passphrase to be at least 4 characters

**2. Update `src/components/HostControls.tsx`**
- Add a "Passwort zurücksetzen" button/dialog per participant
- Shows a small form to enter a new passphrase
- Calls the `reset_participant_passphrase` RPC

---

## Technical Details

### Database Migration

```sql
CREATE OR REPLACE FUNCTION public.reset_participant_passphrase(
  p_event_id uuid,
  p_session_token text,
  p_participant_id uuid,
  p_new_passphrase text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reset passphrases';
  END IF;

  -- Validate passphrase
  IF p_new_passphrase IS NULL OR length(trim(p_new_passphrase)) < 4 THEN
    RAISE EXCEPTION 'Passphrase must be at least 4 characters';
  END IF;

  -- Verify participant exists in this event
  IF NOT EXISTS (
    SELECT 1 FROM participants
    WHERE id = p_participant_id AND event_id = p_event_id
  ) THEN
    RAISE EXCEPTION 'Participant not found in this event';
  END IF;

  -- Update passphrase hash
  UPDATE participants
  SET passphrase_hash = crypt(p_new_passphrase, gen_salt('bf', 10))
  WHERE id = p_participant_id AND event_id = p_event_id;
END;
$$;
```

### New Files
- `src/pages/AdminResetPassword.tsx` - Password reset page for admins

### Modified Files
- `src/pages/AdminLogin.tsx` - Add "Passwort vergessen?" link + reset email form
- `src/App.tsx` - Add `/admin/reset-password` route
- `src/components/HostControls.tsx` - Add participant passphrase reset UI

### No Additional Secrets Required
- `RESEND_API_KEY` is already configured
- Supabase Auth handles password reset emails natively (no edge function needed)

