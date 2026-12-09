// A local stand-in for the league mailbox: tests and the local preview only. Nothing leaves the machine; every
// message is kept in memory so a test (or the preview's sign-in helper) can read the code it carried.

import { leagueFrom, type LeagueMailer, type LeagueMessage, type SendResult } from "../_shared/league-mail.ts";

export type FakeMailer = LeagueMailer & { sent: LeagueMessage[]; lastCode: (to: string) => string | null; down: boolean };

export function fakeMail(user = "scheduler@blslittleleague.org"): FakeMailer {
  const sent: LeagueMessage[] = [];
  const m: FakeMailer = {
    from: leagueFrom(user),
    sent,
    down: false,
    send(msg: LeagueMessage): Promise<SendResult> {
      if (m.down) return Promise.resolve({ ok: false, error: "mail_down" });
      sent.push(msg);
      return Promise.resolve({ ok: true, id: "fake-" + sent.length });
    },
    lastCode(to: string) {
      for (let i = sent.length - 1; i >= 0; i--) {
        if (sent[i].to.map((x) => x.toLowerCase()).includes(to.toLowerCase())) {
          const c = /\b(\d{6})\b/.exec(sent[i].subject);
          if (c) return c[1];
        }
      }
      return null;
    },
  };
  return m;
}
