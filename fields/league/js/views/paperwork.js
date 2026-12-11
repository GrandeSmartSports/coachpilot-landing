// Paperwork pieces, shown only on Season setup and in an owner's folded Paperwork: requests, certificates,
// additional insureds, the league's policies and the stored needs. Each says when it was last updated (the date the
// record carries, or "Date not on file") and links to where the truth lives.
import { esc, icon, pill, dateWords, outLink, stampWords } from '../ui.js';
import { DATA_CENTER } from '../config.js';

const PERMIT_LEVEL = { approved: 'green', asked: 'amber', to_confirm: 'amber', denied: 'red', cancelled: 'grey', what_if: 'grey' };
const NAME_LEVEL = { to_decide: 'amber', add: 'amber', requested: 'navy', approved: 'navy', delivered: 'green', rejected: 'red', not_needed: 'grey' };
const notOnFile = 'Date not on file';

export const source = (url, words) => `<p class="src">Source: ${url ? outLink(url, words) : 'not on file'}</p>`;
export const dataCenter = () => source(DATA_CENTER, 'Little League Data Center');

// One request: its status since the day it last changed.
export const requestRow = (p, canEdit) => `<button class="listrow" ${canEdit ? `data-permit="${esc(p.id)}"` : 'disabled'}>
  <span class="body"><span class="t">${esc(p.title || 'Request')}${p.request_ref ? ` <span class="m">#${esc(p.request_ref)}</span>` : ''}</span>
  <span class="m">${pill(PERMIT_LEVEL[p.status], p.word)} ${esc(p.status_on ? `since ${dateWords(p.status_on)}` : notOnFile)}</span>
  ${p.covers ? `<span class="m">${esc(p.covers)}</span>` : ''}${p.next_step ? `<span class="m">Next: ${esc(p.next_step)}</span>` : ''}</span>
  ${canEdit ? `<span class="go">${icon('go')}</span>` : ''}</button>`;

// An owner's certificates: the cover in words, then each certificate with the day it was delivered (or, not delivered
// yet, the day it was entered: fs_api.cert_dates). No certificate: "Date not on file".
export const certBlock = (o, entered = new Map()) => {
  const ins = o.insurance;
  const certs = ins.certs || [];
  const when = (c) => (c.delivered_on ? `delivered ${dateWords(c.delivered_on)}`
    : entered.get(c.id) ? `not delivered, entered ${dateWords(entered.get(c.id))}` : `not delivered · ${notOnFile}`);
  return `<button class="listrow" data-ins="${esc(o.id)}">
    <span class="body"><span class="t">${pill(ins.level, ins.text)}</span>
    ${certs.map((c) => `<span class="m">${esc(dateWords(c.covers_from))} to ${esc(dateWords(c.covers_to))}: ${esc(when(c))}</span>`).join('')
      || `<span class="m">No certificate on file${ins.needed ? '' : ', none needed'} · ${notOnFile}</span>`}</span>
    <span class="go">${icon('go')}</span></button>`;
};

// The newest date an additional insured carries (its pill already says which step it is).
export const nameDate = (n) => dateWords(n.delivered_on || n.approved_on || n.requested_on) || notOnFile;

export const nameRow = (n, canEdit, { owner = false } = {}) => `<button class="listrow" data-name="${esc(n.id)}" ${canEdit ? '' : 'disabled'}>
  <span class="body"><span class="t">${esc(n.legal_name)}</span>
  <span class="m">${pill(NAME_LEVEL[n.status], n.word)} ${esc(nameDate(n))}${owner ? ` · ${esc(n.owner ? n.owner.name : 'not matched to an owner')}` : ''}</span></span>
  ${canEdit ? `<span class="go">${icon('go')}</span>` : ''}</button>`;

export const policyRow = (p) => `<div class="listrow"><span class="body"><span class="t">${esc(p.text)}</span>
  <span class="m">${esc(p.names)} additional insureds listed, ${esc(p.added)} added, ${esc(p.to_do)} to decide · $${esc((p.fee_cents / 100).toFixed(0))} each</span></span></div>`;

// A stored need, read only: its title, its note (and closing note), where, its status, the day it was due (never
// "Overdue": nobody can close it here, so that word would only grow staler) and its last change.
const LAST = { added: 'Added', doing: 'Marked Doing', done: 'Done', dropped: 'Dropped', open_again: 'Opened again', note: 'Note', due: 'Due date set', assigned: 'Assigned', edited: 'Edited' };
export const needRow = (n) => `<div class="listrow need-ro"><span class="body">
  <span class="t">${esc(n.title)}</span>
  ${n.note ? `<span class="m note-text">${esc(n.note)}</span>` : ''}${n.closed_note ? `<span class="m note-text">${esc(n.closed_note)}</span>` : ''}
  ${n.where ? `<span class="m">${esc(n.where)}</span>` : ''}
  <span class="m">Need ${esc(n.ref)} · ${esc(n.word)}${n.due_on ? ` · Due ${esc(dateWords(n.due_on))}` : ''} · ${esc(n.last ? `${LAST[n.last.what] || 'Updated'} ${stampWords(n.last.at)}` : notOnFile)}</span></span></div>`;
