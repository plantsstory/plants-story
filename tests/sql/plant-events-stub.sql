-- Stubs for the 12-19 plant events test (20261219600000_plant_events.sql). Nothing beyond plants-stub.sql,
-- plants-admin-stub.sql and plants-reports-stub.sql is needed (the earlier plant files run first); this file only
-- adds a third member for the "someone else" cases.
insert into auth.users values ('00000000-0000-0000-0000-00000000000c');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000c', 'C', 'c', null);
