// Authorization code flow with PKCE (single-page application redirect URI). Tokens stay in chrome.storage.session:
// memory only, gone when the browser closes, not readable by content scripts.
import { scopesFor } from './engine.js';

const scopeText = (cfg) => scopesFor(cfg.config).map((s) => 'https://graph.microsoft.com/' + s).concat('openid', 'profile', 'offline_access').join(' ');

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export class SignInNeeded extends Error {}

async function redeem(cfg, fields) {
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clientId, scope: scopeText(cfg), ...fields }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const text = (j.error_description || j.error || 'HTTP ' + r.status).split('\n')[0];
    if (r.status >= 500 || r.status === 429) throw new Error('Token request failed: ' + text);
    throw new SignInNeeded(text);
  }
  const old = (await chrome.storage.session.get('token')).token || {};
  let account = old.account || '';
  try {
    const payload = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(j.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
    account = payload.preferred_username || account;
  } catch { /* the name is only shown in the panel */ }
  const token = { access: j.access_token, refresh: j.refresh_token || old.refresh, expires: Date.now() + (j.expires_in - 300) * 1000, account };
  await chrome.storage.session.set({ token });
  if (account) await chrome.storage.local.set({ account });   // hint for the next silent sign-in, if the browser knows several accounts
  return token;
}

async function authorize(cfg, interactive, prompt, account) {
  const verifier = random(), state = random();
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const redirect = chrome.identity.getRedirectURL();
  const url = `https://login.microsoftonline.com/${encodeURIComponent(cfg.tenantId)}/oauth2/v2.0/authorize?` + new URLSearchParams({
    client_id: cfg.clientId, response_type: 'code', redirect_uri: redirect, scope: scopeText(cfg), state,
    code_challenge: challenge, code_challenge_method: 'S256', ...(prompt && { prompt }), ...(account && { login_hint: account }) });
  let back;
  // Without a window: the page may redirect with JavaScript, so wait for the answer instead of the first loaded page
  try { back = await chrome.identity.launchWebAuthFlow({ url, interactive, ...(!interactive && { abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 15000 }) }); }
  catch (e) { throw new SignInNeeded(e.message); }
  const q = new URL(back).searchParams;
  if (q.get('state') !== state) throw new SignInNeeded('The sign-in answer does not match the request.');
  if (!q.get('code')) throw new SignInNeeded((q.get('error_description') || q.get('error') || 'No code returned.').split('\n')[0]);
  return redeem(cfg, { grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirect, code_verifier: verifier });
}

// Uses the Microsoft session that the browser already has, for example from the Intune admin center
const silent = async (cfg) => authorize(cfg, false, 'none', (await chrome.storage.local.get('account')).account);

export async function signIn(cfg) {
  const { account, pickAccount } = await chrome.storage.local.get(['account', 'pickAccount']);
  if (!pickAccount) {
    try { return await silent(cfg); } catch (e) { if (!(e instanceof SignInNeeded)) throw e; }
  }
  const token = await authorize(cfg, true, pickAccount ? 'select_account' : '', account);
  await chrome.storage.local.remove('pickAccount');
  return token;
}

export async function getToken(cfg, force) {
  const { token } = await chrome.storage.session.get('token');
  if (token && !force && token.expires > Date.now()) return token.access;
  if (token && token.refresh) {
    try { return (await redeem(cfg, { grant_type: 'refresh_token', refresh_token: token.refresh })).access; }
    catch (e) { if (!(e instanceof SignInNeeded)) throw e; }
  }
  return (await silent(cfg)).access;
}
