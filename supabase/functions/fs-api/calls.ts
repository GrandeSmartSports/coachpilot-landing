// Every call the field scheduler's pages can make, and how each becomes one fs_api function call.
// A call not listed here does not exist. Arguments come from the page by name (the function's parameter without
// "p_"), except the session token and the request number, which the router fills in itself.

export type ArgType = "text" | "uuid" | "date" | "jsonb";
export type Arg = { name: string; type: ArgType; from?: "token" | "rq" | "code" };
export type Call = { fn: string; args: Arg[]; write?: boolean; signedOut?: boolean };

const token: Arg = { name: "p_token", type: "text", from: "token" };
const rq: Arg = { name: "p_request", type: "uuid", from: "rq" };
const a = (name: string, type: ArgType = "text"): Arg => ({ name: "p_" + name, type });

export const CALLS: Record<string, Call> = {
  // signed out (sign-in, design section 7). start_sign_in is answered by the router itself (auth.ts).
  start_sign_in: { fn: "start_sign_in", args: [a("email"), { name: "p_code", type: "text", from: "code" }], signedOut: true },
  finish_sign_in: { fn: "finish_sign_in", args: [a("email"), a("code"), a("person", "uuid")], signedOut: true },

  // anyone signed in
  me: { fn: "me", args: [token] },
  sign_out: { fn: "sign_out", args: [token] },
  sign_out_everywhere: { fn: "sign_out_everywhere", args: [token] },

  // the board side: reads
  board_status: { fn: "board_status", args: [token] },
  fields_list: { fn: "fields_list", args: [token, a("chip")] },
  field_board: { fn: "field_board", args: [token, a("field", "uuid")] },
  site_page: { fn: "site_page", args: [token, a("site", "uuid")] },
  owners_board: { fn: "owners_board", args: [token] },
  needs_list: { fn: "needs_list", args: [token, a("chip")] },
  owner_contacts: { fn: "owner_contacts", args: [token] },
  edit_form: { fn: "edit_form", args: [token, a("kind"), a("id", "uuid")] },
  // the board pass (fs/db/205): Overview, the Fields tab, To do, the league's policies, a site's open problems, the
  // day each certificate was entered
  league_overview: { fn: "league_overview", args: [token] },
  fields_page: { fn: "fields_page", args: [token] },
  todo_list: { fn: "todo_list", args: [token] },
  league_policies: { fn: "league_policies", args: [token] },
  site_problems: { fn: "site_problems", args: [token, a("site", "uuid")] },
  cert_dates: { fn: "cert_dates", args: [token] },
  // divisions on fields (fs/db/207): every field in use with its facts and each division's recommendation and any
  // person's choice; one field's divisions with its change list
  field_views: { fn: "field_views", args: [token] },
  field_divisions: { fn: "field_divisions", args: [token, a("field", "uuid")] },

  // the board side: edits (each with a request number, so a repeated tap changes nothing twice)
  edit_field: { fn: "edit_field", args: [token, rq, a("field", "uuid"), a("changes", "jsonb")], write: true },
  edit_gear: { fn: "edit_gear", args: [token, rq, a("field", "uuid"), a("item"), a("changes", "jsonb")], write: true },
  edit_site: { fn: "edit_site", args: [token, rq, a("site", "uuid"), a("changes", "jsonb")], write: true },
  edit_owner: { fn: "edit_owner", args: [token, rq, a("owner", "uuid"), a("changes", "jsonb")], write: true },
  set_permit: { fn: "set_permit", args: [token, rq, a("permit", "uuid"), a("changes", "jsonb")], write: true },
  add_certificate: {
    fn: "add_certificate", write: true,
    args: [token, rq, a("owner", "uuid"), a("from", "date"), a("to", "date"), a("delivered", "date"), a("file")],
  },
  set_certificate: { fn: "set_certificate", args: [token, rq, a("cert", "uuid"), a("changes", "jsonb")], write: true },
  set_insured_name: { fn: "set_insured_name", args: [token, rq, a("name", "uuid"), a("changes", "jsonb")], write: true },
  add_insured_name: {
    fn: "add_insured_name", write: true,
    args: [token, rq, a("policy", "uuid"), a("legal_name"), a("owner", "uuid"), a("site", "uuid")],
  },
  add_need: { fn: "add_need", args: [token, rq, a("need", "jsonb")], write: true },
  work_need: { fn: "work_need", args: [token, rq, a("need", "uuid"), a("action"), a("note"), a("changes", "jsonb")], write: true },
  add_owner_contact: { fn: "add_owner_contact", args: [token, rq, a("owner", "uuid"), a("contact", "jsonb")], write: true },
  edit_owner_contact: { fn: "edit_owner_contact", args: [token, rq, a("contact", "uuid"), a("changes", "jsonb")], write: true },
  // one division on one field (no, p, g, both, or rec: back to recommended), and a whole field back to recommended
  set_fit: { fn: "set_fit", args: [token, rq, a("field", "uuid"), a("division", "uuid"), a("choice")], write: true },
  clear_fits: { fn: "clear_fits", args: [token, rq, a("field", "uuid")], write: true },

  // the Scheduler's people tools
  sign_out_person: { fn: "sign_out_person", args: [token, rq, a("person", "uuid")], write: true },
  help_sign_in: { fn: "help_sign_in", args: [token, rq, a("person", "uuid"), { name: "p_code", type: "text", from: "code" }], write: true },
};

// The plain error words the database raises; anything else reaches the page as "failed".
export const ERRORS = new Set([
  "sign_in", "not_allowed", "not_found", "bad_change", "bad_value", "nothing_to_change", "say_why", "say_what",
  "say_something", "pick_a_kind", "pick_a_date", "pick_someone", "not_crew", "not_open", "still_open", "pick_an_owner",
  "bad_chip", "bad_kind", "bad_action", "bad_code", "wrong_code",
]);
