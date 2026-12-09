// The router's rpc over the in-memory database: the same one-function-per-call shape as the live REST call
// (supabase/functions/fs-api/rpc-postgrest.ts). Each call runs as the API role, as live, so the rights step is
// part of every test and every preview tap: a function the role may not run fails here first.
const NAME = /^[a-z_][a-z0-9_]{0,62}$/;

export function pgliteRpc(pg, apiRole) {
  if (!NAME.test(apiRole || '')) throw new Error('pgliteRpc needs a plain role name');
  return async (fn, args) => {
    if (!NAME.test(fn) || args.some((a) => !NAME.test(a.name) || !/^(text|uuid|date|jsonb)$/.test(a.type))) {
      throw Object.assign(new Error('bad_call'), { code: 'XX000' });
    }
    const sql = `select fs_api.${fn}(${args.map((a, i) => `${a.name} => $${i + 1}::${a.type}`).join(', ')}) as r`;
    const params = args.map((a) => (a.value == null ? null : a.type === 'jsonb' ? JSON.stringify(a.value) : a.value));
    return pg.transaction(async (tx) => {
      await tx.exec(`set local role ${apiRole}`);
      try {
        return (await tx.query(sql, params)).rows[0].r;
      } catch (e) {
        throw Object.assign(new Error(e.message), { code: e.code });
      }
    });
  };
}
