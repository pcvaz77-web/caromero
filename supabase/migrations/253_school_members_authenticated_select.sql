-- The application reads school_members after authentication to resolve the
-- signed-in user's school memberships. RLS remains responsible for limiting
-- which membership rows an authenticated user can see.
grant select on table public.school_members to authenticated;
