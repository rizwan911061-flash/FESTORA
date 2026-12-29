# FESTORA 2.0 — Supabase migration status

This archive preserves the uploaded FESTORA project and adds a secure Firebase-token verification Edge Function starter.

## Important: this is not yet a completed migration

The existing browser scripts still use Firestore for event registration, event management, and parts of profile-menu registration history. Do not assume those operations now write to Supabase. The Edge Function is a starter and is not wired into the current UI yet.

## Supabase objects expected by the starter

1. `public.profiles` table with columns: `firebase_uid` (text, primary key), `full_name`, `username`, `role`, `campus`, `phone`, `interests`, `bio`, `photo_path`, `updated_at`.
2. Existing `public.registrations` table with `firebase_uid`, `event_id`, `event_title`, `student_name`, `student_email`, `status`, `created_at`.
3. Private Storage bucket `profile-photos` (photo upload action is not implemented in this starter yet).

## Edge Function secrets

Deploy `supabase/functions/festora-api` as an Edge Function named `festora-api`. Set these secrets in Supabase:

- `FIREBASE_PROJECT_ID=festora-230d3`
- `SUPABASE_URL` (your project URL)
- `SUPABASE_SERVICE_ROLE_KEY` (server-side secret only; never put this in browser JavaScript or commit it)

The function verifies Firebase ID tokens before accessing Supabase with the service-role key. Do not expose the service-role key to the frontend.

## Before enabling this in production

- Create and verify the `profiles` table and its unique key.
- Deploy the function and test Firebase token verification.
- Wire the UI to call the function for profile and registration reads/writes.
- Implement authenticated profile-photo upload and signed/controlled reads.
- Migrate event registration writes and admin event workflows, then test Firestore security rules and Supabase policies.

Until these steps are completed, Firebase/Firestore remains the active backend for the existing features.
