-- users.ig_app_scoped_id — the Instagram app-scoped user ID (`/me` `id`), next to
-- `ig_user_id` (the professional account ID, `/me` `user_id`). Meta's data
-- deletion and deauthorize callbacks identify the user by an app-scoped ID, so
-- both callbacks match either column (Meta review 5.4).
--
-- Independent of db/021–022 (location work, PR #121): only adds one nullable
-- column. Safe to apply before or after the code that writes it: the code
-- writes it with a separate, tolerant UPDATE and treats "column does not exist"
-- as "not stored yet" (KV `graph:igapp:` aliases cover the gap until then).

ALTER TABLE users ADD COLUMN IF NOT EXISTS ig_app_scoped_id text UNIQUE;
