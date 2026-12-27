(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const msg = (text, isError = false) => { $('login-message').textContent = text; $('login-message').classList.toggle('error', isError); };
  const form = $('login-form');
  const passwordForm = $('password-form');
  // Capture the action before Supabase consumes invitation / recovery links.
  const action = new URLSearchParams(location.hash.slice(1)).get('type');
  let passwordMode = action === 'invite' || action === 'recovery';
  if (!window.supabase || !window.BuddyAdminConfig) { msg('Sign in is temporarily unavailable. Reload the page.', true); return; }
  const config = window.BuddyAdminConfig;
  const client = window.supabase.createClient(config.url, config.key, {
    auth: {storage: window.sessionStorage, storageKey: 'buddy-admin-auth-v1', persistSession: true,
      autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit'}
  });
  let busy = false;
  async function verify() {
    const {data, error} = await client.auth.getUser();
    if (error) return {state: (error.name === 'AuthSessionMissingError' || [400,401,403].includes(error.status)) ? 'signed-out' : 'unavailable'};
    const user = data?.user;
    if (!user || !user.email_confirmed_at || user.is_anonymous) return {state:'denied'};
    const result = await client.from('site_administrators').select('user_id').eq('user_id',user.id).maybeSingle();
    if (result.error) return {state:'unavailable'};
    return {state:result.data ? 'admin' : 'denied'};
  }
  async function clearSession() {
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) throw error;
  }
  function showLogin(text, error = false) {
    passwordMode = false; passwordForm.hidden = true; form.hidden = false;
    $('login-heading').textContent = 'Administrator sign in';
    $('login-caption').textContent = 'Authorized team members only.';
    msg(text, error);
  }
  async function route() {
    const result = await verify();
    if (result.state === 'admin') {
      if (passwordMode) {
        form.hidden = true; passwordForm.hidden = false;
        $('login-heading').textContent = 'Set your administrator password';
        $('login-caption').textContent = 'Use a unique password of at least 12 characters.';
        msg('');
      } else location.replace('../');
    } else if (result.state === 'denied') {
      await clearSession();
      showLogin('This account is not authorized for administration.', true);
    } else if (result.state === 'unavailable') {
      form.hidden = false; msg('Unable to verify access. Try again in a moment.', true);
    } else {
      showLogin(passwordMode ? 'This setup link is invalid or expired. Ask the site owner for a new link.' :
        (new URLSearchParams(location.search).has('denied') ? 'This account is not authorized for administration.' : ''), passwordMode);
    }
  }
  client.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') passwordMode = true;
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); if (busy) return;
    busy = true; $('login-submit').disabled = true; $('forgot').disabled = true;
    msg('Signing in…');
    try {
      const email = $('email').value.trim(); const password = $('password').value;
      const {error} = await client.auth.signInWithPassword({email,password});
      $('password').value = '';
      if (error) {msg('Sign in failed. Check your credentials and try again.', true);return;}
      await route();
    } catch {msg('Unable to verify your account. Please try again.', true);}
    finally {busy = false; $('login-submit').disabled = false; $('forgot').disabled = false;}
  });
  $('forgot').addEventListener('click', async () => {
    if (busy || !$('email').reportValidity()) return;
    busy = true; $('forgot').disabled = true; $('login-submit').disabled = true;
    try {
      const {error} = await client.auth.resetPasswordForEmail($('email').value.trim(), {redirectTo: new URL('./',location.href).href});
      if (error) msg('Unable to request a password reset. Try again later or contact the site owner.', true);
      else msg('If this account is eligible, a password-reset email will arrive shortly.');
    } catch {msg('Unable to request a reset. Try again later.', true);}
    finally {busy = false; $('forgot').disabled = false; $('login-submit').disabled = false;}
  });
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault(); if (busy) return;
    const password = $('new-password').value;
    if (password.length < 12 || password !== $('confirm-password').value) {msg('Passwords must match and contain at least 12 characters.',true);return;}
    busy = true; $('password-submit').disabled = true;
    try {
      if ((await verify()).state !== 'admin') {msg('Administrator access could not be verified.',true);return;}
      const {error} = await client.auth.updateUser({password});
      if (error) {msg('Password could not be saved. Try a different password or request a new link.',true);return;}
      $('new-password').value = ''; $('confirm-password').value = '';
      passwordMode = false; location.replace('../');
    } catch {msg('Unable to save the password. Try again.',true);}
    finally {busy = false; $('password-submit').disabled = false;}
  });
  $('cancel-reset').addEventListener('click',async () => {
    try {await clearSession();location.replace('./');} catch {msg('Sign out failed. Close this tab to clear the local session.',true);}
  });
  route().catch(() => {form.hidden = false;msg('Unable to verify access. Please try again.',true);});
})();
