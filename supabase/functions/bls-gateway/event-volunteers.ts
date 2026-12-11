// Event volunteer counts (review key "event-volunteers-2027"), asked by the Secretary on Dec 10, 2026: how many volunteers
// each division needs at the winter warm ups and evaluations. Page: go.blslittleleague.org/bls/event-volunteers/.
// Answers are saved in bls_review_responses (keyed by review and name, like the website review form) and a summary goes
// to website@. Pure functions, no Deno or database calls, so tests/bls-event-volunteers.test.mjs runs this file in Node.
// The page carries the same lists in its <script id="ev-config"> block; the test checks the two match.

export const EV_REVIEW = "event-volunteers-2027";
export const EV_URL = "https://go.blslittleleague.org/bls/event-volunteers/";
export const EV_LOGO = "https://go.blslittleleague.org/bls/assets/bls-logo.png";
export const EV_OTHER = "other"; // "Someone else" on the page: types a name, sees both sports

export type Sport = "baseball" | "softball";
export type EvEvent = { key: string; sport: Sport; kind: "warmup" | "eval"; title: string; date: string; place: string; time: string };
export type EvPerson = { key: string; name: string; title: string; group: "Baseball" | "Softball" | "League"; sports: Sport[] };
export type EvAnswer = { count: string; roles: string[]; other?: string; note?: string };
export type EvData = { who: string; events: Record<string, EvAnswer>; general: string };

export const EV_COUNTS: [string, string][] = [
  ["0", "None"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["8", "8"], ["10+", "10 or more"],
];
// Welcome table is not a role here: the Safety Officer runs it at every event.
export const EV_ROLES: Record<"warmup" | "eval", [string, string][]> = {
  warmup: [
    ["station-coach", "Station coach"], ["station-helper", "Station helper"], ["group-leader", "Group leader"],
    ["pitch-catch", "Pitching and catching help"], ["equipment", "Equipment"], ["setup", "Setup and cleanup"], ["other", "Other"],
  ],
  eval: [
    ["evaluator", "Evaluator (scores players)"], ["pitcher", "Pitches to hitters"], ["fungo", "Hits grounders and fly balls"],
    ["catcher", "Catcher"], ["timer", "Base running timer"], ["group-leader", "Group leader"], ["score-sheets", "Collects score sheets"],
    ["setup", "Setup and cleanup"], ["other", "Other"],
  ],
};
const TBD = "Time to come";
export const EV_EVENTS: EvEvent[] = [
  { key: "bb-warmup", sport: "baseball", kind: "warmup", title: "Baseball Winter Warm Up", date: "Sat, Jan 30, 2027", place: "Allan Yorke Park Field 5 (AY5)", time: TBD },
  { key: "sb-warmup", sport: "softball", kind: "warmup", title: "Softball Winter Warm Up", date: "Sat, Jan 30, 2027", place: "Donald Eismann Elementary turf (DEE)", time: TBD },
  { key: "bb-evals", sport: "baseball", kind: "eval", title: "Baseball Evaluations", date: "Sat, Feb 6, 2027", place: "Diamond Sports Training Center", time: TBD },
  { key: "sb-evals", sport: "softball", kind: "eval", title: "Softball Evaluations", date: "Date still being set, likely Sun, Feb 7, 2027", place: "Donald Eismann Elementary turf (DEE)", time: TBD },
  { key: "bb-makeup", sport: "baseball", kind: "eval", title: "Baseball Evaluations Makeup", date: "Mon, Feb 8, 2027", place: "Allan Yorke Park Field 5 (AY5)", time: TBD },
];
const BB: Sport[] = ["baseball"], SB: Sport[] = ["softball"], BOTH: Sport[] = ["baseball", "softball"];
export const EV_PEOPLE: EvPerson[] = [
  { key: "jeremy-olsen", name: "Jeremy Olsen", title: "VP of Baseball", group: "Baseball", sports: BB },
  { key: "derrick-finnegan", name: "Derrick Finnegan", title: "Tee Ball player agent", group: "Baseball", sports: BB },
  { key: "megan-seibert", name: "Megan Seibert", title: "Coach Pitch player agent", group: "Baseball", sports: BB },
  { key: "greg-potts", name: "Greg Potts", title: "AA player agent", group: "Baseball", sports: BB },
  { key: "matt-kriesel", name: "Matt Kriesel", title: "Minors (AAA) player agent", group: "Baseball", sports: BB },
  { key: "josh-naset", name: "Josh Naset", title: "Majors player agent", group: "Baseball", sports: BB },
  { key: "jacob-thomas", name: "Jacob Thomas", title: "Juniors and Seniors player agent", group: "Baseball", sports: BB },
  { key: "luke-kress", name: "Luke Kress", title: "VP of Softball", group: "Softball", sports: SB },
  { key: "zach-thibodeau", name: "Zach Thibodeau", title: "AA and Coach Pitch player agent", group: "Softball", sports: SB },
  { key: "ramey-harguess", name: "Ramey Harguess", title: "Majors player agent", group: "Softball", sports: SB },
  { key: "jason-guertin", name: "Jason Guertin", title: "League Player Agent", group: "League", sports: BOTH },
];

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
export const evPerson = (who: string) => EV_PEOPLE.find((p) => p.key === who) || null;
export const evSports = (who: string): Sport[] => evPerson(who)?.sports || (who === EV_OTHER ? BOTH : []);
export const evEventsFor = (who: string) => { const s = evSports(who); return EV_EVENTS.filter((e) => s.includes(e.sport)); };
export const evCountLabel = (c: string) => (EV_COUNTS.find((x) => x[0] === c) || ["", ""])[1];
export const evRoleLabel = (kind: "warmup" | "eval", r: string) => (EV_ROLES[kind].find((x) => x[0] === r) || ["", r])[1];
// "VP of Baseball", "Softball Majors player agent", "League Player Agent" (the page shows the same).
export const evTitle = (p: EvPerson) => p.group === "League" || p.title.includes(p.group) ? p.title : `${p.group} ${p.title}`;
// "Ramey Harguess (Softball Majors player agent)"; someone else is just the typed name.
export const evWhoLine = (name: string, who: string) => { const p = evPerson(who); return p ? `${p.name} (${evTitle(p)})` : name; };

// Keeps only what the page can send: events for the person's sport, a count from the list, roles from that event's list
// (in list order, no repeats), the Other role text only when Other is picked, notes clipped. Everything else is dropped.
export function evClean(raw: any, who: string): EvData {
  const out: EvData = { who, events: {}, general: clip(raw?.general, 4000).trim() };
  for (const ev of evEventsFor(who)) {
    const a = raw?.events?.[ev.key];
    if (!a || typeof a !== "object") continue;
    const count = EV_COUNTS.some((x) => x[0] === a.count) ? String(a.count) : "";
    const picked = Array.isArray(a.roles) ? a.roles.map(String) : [];
    const roles = EV_ROLES[ev.kind].map((x) => x[0]).filter((k) => picked.includes(k));
    const other = roles.includes("other") ? clip(a.other, 200).replace(/\s+/g, " ").trim() : "";
    const note = clip(a.note, 1000).trim();
    if (!count && !roles.length && !note) continue;
    const ans: EvAnswer = { count, roles };
    if (other) ans.other = other;
    if (note) ans.note = note;
    out.events[ev.key] = ans;
  }
  return out;
}

// The whole check for one submit. Same name rule as the website review form (two letters or more after tidying);
// a name picked from the list is saved as the list spells it, so coming back with the same name updates the same row.
export function evCheck(body: any): { name: string; data: EvData } | { error: string } {
  const who = String(body?.data?.who || "");
  const p = evPerson(who);
  if (!p && who !== EV_OTHER) return { error: "Please tap your name first." };
  const name = p ? p.name : clip(body?.name, 80).replace(/\s+/g, " ").trim();
  if (name.length < 2) return { error: "Please enter your name first." };
  const data = evClean(body?.data, who);
  if (!Object.keys(data.events).length && !data.general) return { error: "Nothing to send yet. Tap a number for at least one event or add a note." };
  return { name, data };
}

const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const countLine = (c: string) => !c ? "No number given" : c === "0" ? "None needed" : c === "1" ? "1 volunteer" : `${evCountLabel(c)} volunteers`;

// The notice to website@: one block per event the person was shown, answered or not, then the general note.
export function evEmail(name: string, data: EvData): { subject: string; text: string; html: string } {
  const who = evWhoLine(name, data.who);
  const F = "-apple-system,Helvetica,Arial,sans-serif";
  const text: string[] = [`Event volunteers from ${who}`, ""];
  const blocks: string[] = [];
  for (const ev of evEventsFor(data.who)) {
    const a = data.events[ev.key];
    const roles = a ? a.roles.map((r) => r === "other" && a.other ? `Other: ${a.other}` : evRoleLabel(ev.kind, r)) : [];
    const head = a ? countLine(a.count) : "Not answered";
    text.push(ev.title, `${ev.date}, ${ev.place}`, `  ${head}`);
    if (roles.length) text.push(`  Roles: ${roles.join(", ")}`);
    if (a?.note) text.push(`  Notes: ${a.note}`);
    text.push("");
    blocks.push(`<tr><td style="padding:14px 0;border-top:1px solid #e2e5e8">
  <div style="font:700 16px/1.3 ${F};color:#00013a">${esc(ev.title)}</div>
  <div style="margin-top:2px;font:400 13px/1.4 ${F};color:#6b7279">${esc(ev.date)}, ${esc(ev.place)}</div>
  <div style="margin-top:8px;font:800 18px/1.3 ${F};color:${a ? "#cd163f" : "#6b7279"}">${esc(head)}</div>
  ${roles.length ? `<div style="margin-top:4px;font:400 15px/1.45 ${F};color:#1f2326"><b>Roles:</b> ${esc(roles.join(", "))}</div>` : ""}
  ${a?.note ? `<div style="margin-top:4px;font:400 15px/1.45 ${F};color:#1f2326;white-space:pre-wrap"><b>Notes:</b> ${esc(a.note)}</div>` : ""}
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

// For review_report on this key: per event, how many people answered, the volunteers asked for (10 or more counts as 10
// and sets plus), and how many people picked each role.
export function evTotals(rows: { name: string; data: any }[]) {
  const out: Record<string, { title: string; answered: number; volunteers: number; plus: boolean; roles: Record<string, number> }> = {};
  for (const ev of EV_EVENTS) out[ev.key] = { title: ev.title, answered: 0, volunteers: 0, plus: false, roles: {} };
  for (const r of rows) {
    for (const ev of EV_EVENTS) {
      const a = r?.data?.events?.[ev.key];
      if (!a) continue;
      const t = out[ev.key];
      if (a.count) { t.answered++; t.volunteers += a.count === "10+" ? 10 : Number(a.count) || 0; if (a.count === "10+") t.plus = true; }
      for (const k of Array.isArray(a.roles) ? a.roles : []) { const l = evRoleLabel(ev.kind, k); t.roles[l] = (t.roles[l] || 0) + 1; }
    }
  }
  return out;
}
