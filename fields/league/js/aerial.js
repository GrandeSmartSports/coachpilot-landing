// Aerial pictures of the sites, by site key: fields/league/sites/<key>.jpg (1200 by 900), <key>-small.jpg (480 by
// 360) and <key>-thumb.jpg (160 by 120, for list rows; made from the full picture: Lanczos, JPEG quality 70, no
// metadata). USDA NAIP aerial imagery, public domain; each picture's credit line is shown under it. The value is when
// the picture was flown. A site with no entry here shows no picture (its plate in lists). Tapping a picture opens it
// full size. Only pictures checked against the site are listed: Donald Eismann Elementary is left out because the
// newest public picture (Aug 2023) is from before its turf went in; add it back when a newer one is published.
import { esc, icon, closeSheet } from './ui.js';

const DIR = '/fields/league/sites/';
const TAKEN = {
  'allan-yorke-park': 'August 2023',
  'bill-heath-field': 'August 2023',
  'bonney-lake-elementary': 'August 2023',
  'calistoga-community-park': 'August 2023',
  'cedar-view-park': 'August 2023',
  'daffodil-valley-sports-complex': 'August 2023',
  'gratzer-park': 'August 2023',
  'lake-jane-park': 'August 2023',
  'lake-tapps-elementary': 'August 2023',
  'lakeridge-middle-school': 'August 2023',
  'liberty-ridge-elementary': 'August 2023',
  'lions-field': 'August 2023',
  'maple-lawn-elementary': 'August 2023',
  'mcalder-elementary': 'August 2023',
  'mountain-view-middle-school': 'August 2023',
  'north-tapps-middle-school': '2023',
  'sprouts-holler-park': 'August 2023',
  'sumner-middle-school': 'August 2023',
  'tehaleh-heights-elementary': 'August 2023',
  'victor-falls-elementary': 'August 2023',
};

export const aerialKeys = () => Object.keys(TAKEN);

// { full, small, thumb, credit } for a site key, or null when there is no picture.
export function aerial(key) {
  const when = Object.prototype.hasOwnProperty.call(TAKEN, key || '') ? TAKEN[key] : null;
  if (!when) return null;
  return {
    full: `${DIR}${key}.jpg`,
    small: `${DIR}${key}-small.jpg`,
    thumb: `${DIR}${key}-thumb.jpg`,
    credit: `Aerial image: USDA National Agriculture Imagery Program (NAIP), ${when}. Public domain.`,
  };
}

// The picture at the top of a site's card (or a field's Getting in), with its credit line under it.
export function aerialFigure(key, name) {
  const a = aerial(key);
  if (!a) return '';
  return `<figure class="aerial">
    <button class="aerial-pic" data-aerial="${esc(key)}" data-name="${esc(name)}" aria-label="${esc(name)}: see the aerial picture full size">
      <img src="${esc(a.small)}" alt="Aerial picture of ${esc(name)}" width="480" height="360" decoding="async" />
      <span class="zoom">${icon('expand')}</span></button>
    <figcaption class="credit">${esc(a.credit)}</figcaption></figure>`;
}

// A small picture in a list row (the 160 by 120 file, a few KB), or the site plate when there is none; the row's own
// name says what it is.
export function aerialThumb(key) {
  const a = aerial(key);
  return a ? `<img class="thumb" src="${esc(a.thumb)}" alt="" width="160" height="120" loading="lazy" decoding="async" />`
    : `<span class="thumb plate">${icon('site')}</span>`;
}

// Full size, over the page: fit to the screen; a tap on the picture zooms in where it was tapped (drag to look
// around), a second tap fits it again. Close, Escape, a tap beside the picture or the phone's Back closes it (opening it
// adds one step to the history, so Back closes the picture and stays on the page); focus goes back to the picture that
// opened it. When the page closes it (a new page, a sheet), its listeners go with it and the history is left alone.
export function openAerial(key, name, opener = null) {
  const a = aerial(key);
  if (!a) return;
  closeSheet();
  const v = document.createElement('div');
  v.className = 'scrim viewer';
  v.setAttribute('role', 'dialog');
  v.setAttribute('aria-modal', 'true');
  v.setAttribute('aria-label', `${name}: aerial picture`);
  v.innerHTML = `<div class="vbar"><span class="vt">${esc(name)}</span>
      <button class="vclose" id="vclose" aria-label="Close">${icon('close')}</button></div>
    <div class="vpan" id="vpan"><img src="${esc(a.full)}" alt="Aerial picture of ${esc(name)}" width="1200" height="900" /></div>
    <p class="vcredit">${esc(a.credit)}</p>`;
  const pan = v.querySelector('#vpan');
  const img = pan.querySelector('img');
  const step = `aerial-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let open = true;
  const done = ({ refocus = true } = {}) => {
    if (!open) return;
    open = false;
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    v.removeEventListener('dismiss', onDismiss);
    v.remove();
    if (refocus && opener?.isConnected) opener.focus({ preventScroll: true });
  };
  // Close by the person: take back the history step it added (Back then reads as closing it), else just close.
  const close = () => { if (history.state?.aerial === step) history.back(); else done(); };
  const onPop = () => done();
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const onDismiss = () => done({ refocus: false });
  img.addEventListener('click', (e) => {
    const r = img.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    pan.classList.toggle('zoom');
    if (pan.classList.contains('zoom')) {
      pan.scrollLeft = fx * img.offsetWidth - pan.clientWidth / 2;
      pan.scrollTop = fy * img.offsetHeight - pan.clientHeight / 2;
    }
  });
  v.addEventListener('click', (e) => { if (e.target === v || e.target === pan || e.target.closest('#vclose')) close(); });
  v.addEventListener('dismiss', onDismiss);
  document.addEventListener('keydown', onKey);
  history.pushState({ ...(history.state || {}), aerial: step }, '', location.href);
  window.addEventListener('popstate', onPop);
  document.body.append(v);
  v.querySelector('#vclose').focus();
}

// One listener per page: any picture on it opens full size.
export function aerialTaps(page) {
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aerial]');
    if (b) openAerial(b.dataset.aerial, b.dataset.name, b);
  });
}
