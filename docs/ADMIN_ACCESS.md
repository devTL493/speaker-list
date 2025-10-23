# Admin Access Setup (Step by Step)

This guide walks you through creating your first admin user entirely from the Supabase dashboard. There is currently **no sign-up form inside the app**, so you will create the account directly in Supabase and then grant it the `admin` role.

## 1. Create the user account in Supabase

1. Log into the [Supabase dashboard](https://app.supabase.com) and open your project.
2. Go to **Authentication → Users**.
3. Click **Add user** (or **Invite user** if you prefer Supabase to send the invite email).
4. Enter the email address that should become the admin and set a temporary password. Toggle **Auto confirm user?** if you want the account to be active immediately.
5. Click **Add user**. Supabase will create the account and take you back to the user list.

> 💡 If the user already exists (for example, you imported them from elsewhere), you can skip this step and simply note their email address.

## 2. Copy the user ID

1. Still under **Authentication → Users**, click the row for the email you just created.
2. Copy the **User ID** (a UUID such as `123e4567-e89b-12d3-a456-426614174000`). You will need it for the SQL statement.

## 3. Grant the `admin` role via SQL

1. In the same Supabase project, open the **SQL Editor** from the left navigation.
2. Click **New query** and paste the statement below, replacing `YOUR_USER_ID` with the UUID you copied in step 2:

```sql
insert into public.user_roles (user_id, role)
values ('YOUR_USER_ID', 'admin');
```

3. Press **Run**. You should see a confirmation that 1 row was inserted. (If the row already exists, Supabase will show an error stating the role is duplicated—you can ignore it because the user is already an admin.)

## 4. Verify the role assignment

1. Go back to **Authentication → Users**, open the user again, and confirm the **User ID** matches what you inserted.
2. Optionally, open the **Table editor → user_roles** table and ensure a row exists for that `user_id` with the `admin` role.
3. Once your front-end provides an admin-only area, sign in with the email/password you set above—the app will treat this account as an admin because the row now exists.

If you need to add more admins later, repeat the same steps for each additional email address.
