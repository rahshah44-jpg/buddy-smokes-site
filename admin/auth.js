(() => {
  'use strict';
  const config = window.BuddyAdminConfig;
  if (!window.supabase || !config) return;
  // Tab-scoped storage: no auth state is shared with the public site.
  const client = window.supabase.createClient(config.url, config.key, {
    auth: { storage: window.sessionStorage, storageKey: 'buddy-admin-auth-v1',
      persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
  });
  async function verifyAdmin() {
    // getUser verifies the access token with the Auth server. Membership is a
    // separate DB check enforced by RLS on every moderation request.
    const {data, error} = await client.auth.getUser();
    if (error) {
      if (error.name === 'AuthSessionMissingError' || [400,401,403].includes(error.status))
        return {state:'signed-out'};
      return {state:'unavailable'};
    }
    const user = data?.user;
    if (!user || !user.email_confirmed_at || user.is_anonymous) return {state:'denied'};
    const result = await client.from('site_administrators').select('user_id')
      .eq('user_id', user.id).maybeSingle();
    if (result.error) return {state:'unavailable'};
    return result.data ? {state:'admin', user} : {state:'denied'};
  }
  async function signOut() {
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) throw error;
  }
  window.BuddyAdmin = Object.freeze({client, verifyAdmin, signOut});
})();
