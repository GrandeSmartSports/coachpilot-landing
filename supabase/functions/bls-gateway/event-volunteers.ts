// Event volunteer counts (review key "event-volunteers-2027"), asked by the Secretary on Dec 10, 2026: what help the
// winter warm ups and evaluations need. Coach, Dec 11: the VPs answer for their own sport (Jeremy for baseball, Luke for
// softball), Ramey (President) can answer too and sees all five events, and "Someone else" types a name and sees all five.
// Each event asks four things: ask for specific positions or a general sign up, how many coaches, how many table and admin
// helpers (running the table, paperwork, keeping groups moving; check-in is Daneen's welcome table), and a notes box.
// Page: go.blslittleleague.org/bls/event-volunteers/.
// Answers are saved in bls_review_responses (keyed by review and name, like the website review form) and a summary goes
// to website@. Pure functions, no Deno or database calls, so tests/bls-event-volunteers.test.mjs runs this file in Node.
// The page carries the same lists in its <script id="ev-config"> block; the test checks the two match.

export const EV_REVIEW = "event-volunteers-2027";
export const EV_URL = "https://go.blslittleleague.org/bls/event-volunteers/";
export const EV_LOGO = "https://go.blslittleleague.org/bls/assets/bls-logo.png";
export const EV_OTHER = "other"; // "Someone else" on the page: types a name, sees both sports
// Only this build says this (send.js checks the live gateway for it before the email can go out).
export const EV_NOTHING = "Nothing to send yet. Tap an answer for at least one event or add a note.";
// A few people answer this. More than this many saves in an hour looks like a bot: answers are still saved, but the
// notice email to website@ is skipped so the league Gmail quota (family reminders and confirmations) is not used up.
export const EV_NOTICE_HOURLY = 40;

export type Sport = "baseball" | "softball";
export type EvEvent = { key: string; sport: Sport; title: string; date: string; place: string; time: string };
export type EvPerson = { key: string; name: string; title: string; sports: Sport[] };
export type EvAnswer = { ask: string; coaches: string; table: string; note?: string };
export type EvData = { who: string; events: Record<string, EvAnswer>; general: string };

export const EV_ASK: [string, string][] = [["positions", "Specific positions"], ["general", "General sign up"]];
export const EV_COUNTS: [string, string][] = [
  ["0", "None"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["8", "8"], ["10+", "10 or more"],
];
const TBD = "Time to come";
export const EV_EVENTS: EvEvent[] = [
  { key: "bb-warmup", sport: "baseball", title: "Baseball Winter Warm Up", date: "Sat, Jan 30, 2027", place: "Allan Yorke Park Field 5 (AY5)", time: TBD },
  { key: "sb-warmup", sport: "softball", title: "Softball Winter Warm Up", date: "Sat, Jan 30, 2027", place: "Donald Eismann Elementary turf (DEE)", time: TBD },
  { key: "bb-evals", sport: "baseball", title: "Baseball Evaluations", date: "Sat, Feb 6, 2027", place: "Diamond Sports Training Center", time: TBD },
  { key: "sb-evals", sport: "softball", title: "Softball Evaluations", date: "Date still being set, likely Sun, Feb 7, 2027", place: "Donald Eismann Elementary turf (DEE)", time: TBD },
  { key: "bb-makeup", sport: "baseball", title: "Baseball Evaluations Makeup", date: "Mon, Feb 8, 2027", place: "Allan Yorke Park Field 5 (AY5)", time: TBD },
];
const BOTH: Sport[] = ["baseball", "softball"];
export const EV_PEOPLE: EvPerson[] = [
  { key: "jeremy-olsen", name: "Jeremy Olsen", title: "VP of Baseball", sports: ["baseball"] },
  { key: "luke-kress", name: "Luke Kress", title: "VP of Softball", sports: ["softball"] },
  { key: "ramey-harguess", name: "Ramey Harguess", title: "President", sports: BOTH },
];

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
const pick = (list: [string, string][], v: unknown) => (list.some((x) => x[0] === v) ? String(v) : "");
export const evPerson = (who: string) => EV_PEOPLE.find((p) => p.key === who) || null;
export const evSports = (who: string): Sport[] => evPerson(who)?.sports || (who === EV_OTHER ? BOTH : []);
export const evEventsFor = (who: string) => { const s = evSports(who); return EV_EVENTS.filter((e) => s.includes(e.sport)); };
export const evCountLabel = (c: string) => (EV_COUNTS.find((x) => x[0] === c) || ["", ""])[1];
export const evAskLabel = (a: string) => (EV_ASK.find((x) => x[0] === a) || ["", ""])[1];
// "Jeremy Olsen (VP of Baseball)", "Ramey Harguess (President)"; someone else is just the typed name.
export const evWhoLine = (name: string, who: string) => { const p = evPerson(who); return p ? `${p.name} (${p.title})` : name; };

// Keeps only what the page can send: events the person sees, the ask style and the two counts from their lists, notes
// clipped. Everything else is dropped, including the number, roles and Other text an earlier build of the page sent.
export function evClean(raw: any, who: string): EvData {
  const out: EvData = { who, events: {}, general: clip(raw?.general, 4000).trim() };
  for (const ev of evEventsFor(who)) {
    const a = raw?.events?.[ev.key];
    if (!a || typeof a !== "object") continue;
    const ans: EvAnswer = { ask: pick(EV_ASK, a.ask), coaches: pick(EV_COUNTS, a.coaches), table: pick(EV_COUNTS, a.table) };
    const note = clip(a.note, 1000).trim();
    if (!ans.ask && !ans.coaches && !ans.table && !note) continue;
    if (note) ans.note = note;
    out.events[ev.key] = ans;
  }
  return out;
}

// The whole check for one submit. Same name rule as the website review form (two letters or more after tidying);
// a name picked from the list is saved as the list spells it, so coming back with the same name updates the same row.
// "Someone else" may not type a listed name: it would land on that person's row and replace their answers.
export function evCheck(body: any): { name: string; data: EvData } | { error: string } {
  const who = String(body?.data?.who || "");
  const p = evPerson(who);
  if (!p && who !== EV_OTHER) return { error: "Please tap your name first." };
  const name = p ? p.name : clip(body?.name, 80).replace(/\s+/g, " ").trim();
  if (name.length < 2) return { error: "Please enter your name first." };
  if (!p && EV_PEOPLE.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { error: "That name is in the list. Tap Change, then tap the name." };
  const data = evClean(body?.data, who);
  if (!Object.keys(data.events).length && !data.general) return { error: EV_NOTHING };
  return { name, data };
}

// A new send from the same name updates the saved answers answer by answer: an answer in this send replaces the saved
// one, and a blank answer or an event left out keeps what was saved (so a few taps from another phone do not wipe the
// rest). "None" is how someone takes back a number; the other ask style replaces the first. A choice cleared on the page
// is not cleared here. The general note is kept unless this send has a new one.
export function evMerge(prev: any, next: EvData): EvData {
  if (!prev || typeof prev !== "object" || prev.who !== next.who) return next;
  const old = evClean(prev, next.who);
  const events: Record<string, EvAnswer> = {};
  for (const ev of evEventsFor(next.who)) {
    const n = next.events[ev.key], o = old.events[ev.key];
    if (!n || !o) { const a = n || o; if (a) events[ev.key] = a; continue; }
    const a: EvAnswer = { ask: n.ask || o.ask, coaches: n.coaches || o.coaches, table: n.table || o.table };
    const note = n.note || o.note;
    if (note) a.note = note;
    events[ev.key] = a;
  }
  return { who: next.who, events, general: next.general || old.general };
}

const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NO = "No answer";
const askLine = (a: string) => evAskLabel(a) || NO;
const countLine = (c: string) => evCountLabel(c) || NO;

// The notice to website@: one block per event the person was shown, answered or not, then the general note.
export function evEmail(name: string, data: EvData): { subject: string; text: string; html: string } {
  const who = evWhoLine(name, data.who);
  const F = "-apple-system,Helvetica,Arial,sans-serif";
  const text: string[] = [`Event volunteers from ${who}`, ""];
  const blocks: string[] = [];
  const row = (k: string, v: string, dim: boolean) => `<div style="margin-top:4px;font:400 15px/1.45 ${F};color:#1f2326"><b>${k}:</b> <span style="${dim ? "color:#6b7279" : "font-weight:800;color:#cd163f"}">${esc(v)}</span></div>`;
  for (const ev of evEventsFor(data.who)) {
    const a = data.events[ev.key];
    text.push(ev.title, `${ev.date}, ${ev.place}`);
    if (!a) text.push("  Not answered");
    else {
      text.push(`  Ask for help: ${askLine(a.ask)}`, `  Coaches: ${countLine(a.coaches)}`, `  Table and admin help: ${countLine(a.table)}`);
      if (a.note) text.push(`  Notes: ${a.note}`);
    }
    text.push("");
    blocks.push(`<tr><td style="padding:14px 0;border-top:1px solid #e2e5e8">
  <div style="font:700 16px/1.3 ${F};color:#00013a">${esc(ev.title)}</div>
  <div style="margin-top:2px;font:400 13px/1.4 ${F};color:#6b7279">${esc(ev.date)}, ${esc(ev.place)}</div>
  ${!a ? `<div style="margin-top:8px;font:800 16px/1.3 ${F};color:#6b7279">Not answered</div>`
    : `<div style="margin-top:6px">${row("Ask for help", askLine(a.ask), !a.ask)}${row("Coaches", countLine(a.coaches), !a.coaches)}${row("Table and admin help", countLine(a.table), !a.table)}</div>
  ${a.note ? `<div style="margin-top:4px;font:400 15px/1.45 ${F};color:#1f2326;white-space:pre-wrap"><b>Notes:</b> ${esc(a.note)}</div>` : ""}`}
</td></tr>`);
  }
  if (data.general) text.push("Anything else:", data.general, "");
  text.push(`Sent from ${EV_URL}`);
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#ffffff"><div style="max-width:600px;margin:0 auto;padding:18px">
<img src="${EV_LOGO}" width="56" height="56" border="0" alt="BLSLL" style="display:block;width:56px;height:56px;margin:0 0 8px">
<div style="font:700 13px/1.3 ${F};color:#cd163f">Bonney Lake Sumner Little League</div>
<div style="height:3px;line-height:3px;font-size:0;background:#cd163f;margin:10px 0 14px">&nbsp;</div>
<div style="font:800 22px/1.2 ${F};color:#00013a">Event volunteers</div>
<div style="margin-top:4px;font:400 15px/1.4 ${F};color:#5f6b7a">From <strong style="color:#1a1f26">${esc(who)}</strong></div>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin-top:10px">${blocks.join("")}</table>
${data.general ? `<p style="margin:16px 0 0;font:700 13px/1.3 ${F};letter-spacing:.12em;text-transform:uppercase;color:#6b7279">Anything else</p><p style="margin:6px 0 0;font:400 15px/1.45 ${F};color:#1f2326;white-space:pre-wrap">${esc(data.general)}</p>` : ""}
<p style="margin:22px 0 0;font:400 13px/1.4 ${F};color:#6b7279">Sent from <a href="${EV_URL}" style="color:#1452a0">${EV_URL.replace("https://", "")}</a></p>
</div></body></html>`;
  return { subject: `Event volunteers: ${who}`, text: text.join("\n"), html };
}

// For review_report on this key, per event: each person's answers, listed by person (ask style, coaches, table and admin
// help, notes). Numbers are not added up: a VP's number and Ramey's or Someone else's number for the same event can cover
// the same people, so a sum would not be a head count. An answer saved by an earlier build with only the old number and
// roles is not listed. A pick no longer on the list (with a note or a new-shape answer) is listed as "Earlier page"; its
// old fields are not shown. None should exist; nothing was live.
type EvBy = { name: string; title: string; ask: string; coaches: string; table: string; note?: string };
const byTitle = (who: string) => evPerson(who)?.title || (who === EV_OTHER ? "Someone else" : `Earlier page (${who || "no pick"})`);
export function evTotals(rows: { name: string; data: any }[]) {
  const out: Record<string, { title: string; answered: number; by: EvBy[] }> = {};
  for (const ev of EV_EVENTS) out[ev.key] = { title: ev.title, answered: 0, by: [] };
  for (const r of rows) {
    const who = String(r?.data?.who || "");
    for (const ev of EV_EVENTS) {
      const a = r?.data?.events?.[ev.key];
      if (!a || typeof a !== "object") continue;
      const by: EvBy = { name: String(r.name || ""), title: byTitle(who), ask: askLine(String(a.ask || "")), coaches: countLine(String(a.coaches || "")), table: countLine(String(a.table || "")) };
      const note = typeof a.note === "string" ? a.note.trim() : "";
      if (by.ask === NO && by.coaches === NO && by.table === NO && !note) continue;
      if (note) by.note = note;
      out[ev.key].answered++;
      out[ev.key].by.push(by);
    }
  }
  return out;
}
