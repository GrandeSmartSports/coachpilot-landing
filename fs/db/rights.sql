-- The rights step. The runner (scripts/fs-db.mjs) applies this after every numbered file, in the same
-- transaction, with {{api_role}} replaced by the setting FS_API_ROLE: the database role the fs-api
-- function's key maps to. Lines below the marker are the design's two rights blocks, in order
-- (design-draft.md block 10, then field-master-design.md block 10), with only the role name swapped.
-- design blocks below
revoke all on schema fs from public, anon, authenticated, {{api_role}};
revoke all on all tables in schema fs from public, anon, authenticated, {{api_role}};
revoke all on all functions in schema fs from public, anon, authenticated, {{api_role}};
revoke all on schema fs_api from public, anon, authenticated;
revoke all on all functions in schema fs_api from public, anon, authenticated;
grant usage on schema fs_api to {{api_role}};
grant execute on all functions in schema fs_api to {{api_role}};
alter default privileges in schema fs revoke all on tables from public, anon, authenticated, {{api_role}};
alter default privileges in schema fs_api revoke execute on functions from public, anon, authenticated;
revoke all on all tables in schema fs from public, anon, authenticated, {{api_role}};
revoke all on all functions in schema fs from public, anon, authenticated, {{api_role}};
revoke all on all functions in schema fs_api from public, anon, authenticated;
grant execute on all functions in schema fs_api to {{api_role}};
