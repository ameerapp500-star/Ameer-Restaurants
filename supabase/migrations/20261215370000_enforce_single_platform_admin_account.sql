-- Enforce a single platform administrator account at the database level.
-- The existing administrator remains unchanged; this only prevents a second row.
create unique index if not exists platform_admins_single_account
on private.platform_admins ((true));
