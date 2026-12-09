// The live rpc: one fs_api function call through the project's REST endpoint, with the function's own database
// key (FS_DB_KEY). fs_api must be in the project's exposed schemas (docs/fs/runbook.md); the key's role is the only
// one granted execute on fs_api (fs/db/rights.sql). Errors keep the database's code and message, so the router can
// retry a lost race and turn a raised word ("not_allowed") into the page's error.

import type { Rpc, RpcArg } from "./core.ts";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export function postgrestRpc(url: string, key: string, fetchImpl: Fetch = fetch, timeoutMs = 20_000): Rpc {
  const base = url.replace(/\/+$/, "") + "/rest/v1/rpc/";
  return async (fn: string, args: RpcArg[]) => {
    const body: Record<string, unknown> = {};
    for (const a of args) body[a.name] = a.value;
    const res = await fetchImpl(base + encodeURIComponent(fn), {
      method: "POST",
      headers: {
        apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json",
        "Content-Profile": "fs_api", "Accept-Profile": "fs_api"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let j: any = null;
    try { j = text ? JSON.parse(text) : null; } catch { j = null; }
    if (!res.ok) {
      const e = new Error(String(j?.message || `rest_${res.status}`)) as Error & { code?: string };
      e.code = String(j?.code || res.status);
      throw e;
    }
    return j;
  };
}
