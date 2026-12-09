// Where the page finds the field scheduler's function, and the page version it sends with every call.
// On this machine (the local preview) the function answers on the same address as the page.
export const PAGE_VERSION = 1;
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const API_URL = LOCAL ? '/functions/v1/fs-api' : 'https://geigvuysptjvvqanumld.supabase.co/functions/v1/fs-api';
export const LOGO = '/bls/assets/bls-logo.png';
