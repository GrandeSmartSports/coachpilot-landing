// Sign-in by emailed code (design section 7). The router makes the six digits here, the database keeps only their
// hash (fs_api.start_sign_in), and the code goes out at once through the league mail driver, never through the
// message queue. The page gets the same answer whether or not the email is on file.

import type { LeagueMessage } from "../_shared/league-mail.ts";

// Six digits, every value equally likely (rejection sampling on a 32 bit random number).
export function sixDigits(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return String(buf[0] % 1_000_000).padStart(6, "0");
  }
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The sign-in email: the league's name on top, the code, one line. No product name, no link to follow.
export function codeMessage(to: string, code: string, league = "BLS Little League"): LeagueMessage {
  const text = [
    league, "Field scheduler", "",
    `Your sign-in code is ${code}.`,
    "Type it on the sign-in screen. It works for 15 minutes.",
    "", "If you did not ask for a code, you can ignore this email.",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6efe0;font-family:-apple-system,Helvetica,Arial,sans-serif;color:#00013a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe0;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#fffdf7;border-radius:14px;overflow:hidden;box-shadow:0 8px 24px rgba(0,1,58,.12)">
<tr><td style="background:#00013a;padding:18px 22px;color:#f6efe0"><div style="font:700 19px/1.2 Georgia,serif">${esc(league)}</div>
<div style="font:600 11px/1.4 -apple-system,Helvetica,Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:rgba(246,239,224,.75)">Field scheduler</div></td></tr>
<tr><td style="height:5px;background:#cd163f"></td></tr>
<tr><td style="padding:24px 22px 8px;font:500 15px/1.5 -apple-system,Helvetica,Arial,sans-serif">Your sign-in code</td></tr>
<tr><td style="padding:0 22px"><div style="font:700 38px/1.1 Menlo,Consolas,monospace;letter-spacing:.18em;color:#00013a">${esc(code)}</div></td></tr>
<tr><td style="padding:14px 22px 24px;font:400 14px/1.5 -apple-system,Helvetica,Arial,sans-serif;color:#4b4f6b">Type it on the sign-in screen. It works for 15 minutes.<br>If you did not ask for a code, you can ignore this email.</td></tr>
</table></td></tr></table></body></html>`;
  return { to: [to], subject: `Fields sign-in code: ${code}`, text, html, headers: { "X-Auto-Response-Suppress": "All" } };
}
