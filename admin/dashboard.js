(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const api = window.BuddyAdmin;
  const pageSize = 50;
  let page = 0, epoch = 0, active = false, loading = false, checkInProgress = false;
  function message(text, err = false) {
    $('feedback').textContent = text; $('feedback').classList.toggle('error',err);
  }
  function conceal(text, retry = true) {
    epoch++; active = false; $('dashboard').hidden = true; $('reactions').replaceChildren();
    $('checking').hidden = false; $('sign-out').hidden = true;
    $('auth-message').textContent = text; $('retry-auth').hidden = !retry;
  }
  function redirect(denied = false) {
    conceal('Redirecting to administrator sign in…',false);
    location.replace('login/' + (denied ? '?denied=1' : ''));
  }
  async function check() {
    if (!api) {conceal('Administration is unavailable. Reload the page.');return false;}
    if (checkInProgress) return active;
    checkInProgress = true;
    try {
      const result = await api.verifyAdmin();
      if (result.state === 'signed-out') {redirect();return false;}
      if (result.state === 'denied') {redirect(true);return false;}
      if (result.state !== 'admin') {conceal('Unable to verify administrator access.');return false;}
      const first = !active; active = true;
      $('signed-in').textContent = result.user.email;
      $('checking').hidden = true; $('dashboard').hidden = false; $('sign-out').hidden = false;
      if (first) await load();
      return true;
    } catch {conceal('Unable to verify administrator access.');return false;}
    finally {checkInProgress = false;}
  }
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function reactionCard(row) {
    const card = element('article',undefined,'reaction');
    const heading = element('div',undefined,'reaction-top');
    const identity = element('div');
    identity.append(element('h2',row.display_name),element('p',
      new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(row.created_at)) +
      (row.parent_id ? ' · Reply' : '') + ' · ' + row.likes + ' likes','muted meta'));
    const state = element('span',row.status === 'rejected' ? 'Hidden' : row.status,'status status-'+row.status);
    heading.append(identity,state);
    card.append(heading,element('p',row.message,'reaction-message'));
    const actions = element('div',undefined,'reaction-actions');
    const update = element('button',row.status === 'published' ? 'Hide reaction' : 'Publish reaction',
      'button ' + (row.status === 'published' ? 'danger' : 'ghost'));
    update.type = 'button'; update.addEventListener('click',() => changeStatus(row,update));
    actions.append(update); card.append(actions);
    return card;
  }
  async function load() {
    if (!active || loading) return;
    loading = true; const current = ++epoch;
    $('filter').disabled = true; $('refresh').disabled = true; $('previous').disabled = true; $('next').disabled = true;
    $('reactions').replaceChildren(); message('Loading reactions…');
    try {
      let query = api.client.from('audience_reactions').select('id,display_name,message,parent_id,status,likes,created_at',{count:'exact'})
        .order('created_at',{ascending:false}).order('id',{ascending:false});
      if ($('filter').value !== 'all') query = query.eq('status',$('filter').value);
      const {data,error,count} = await query.range(page*pageSize,(page+1)*pageSize-1);
      if (current !== epoch || !active) return;
      if (error) throw error;
      if (!data.length && page > 0) {page--; loading = false; await load(); return;}
      const fragment = document.createDocumentFragment();
      for (const row of data) fragment.append(reactionCard(row));
      $('reactions').replaceChildren(fragment);
      message(count ? count+' reaction'+(count === 1 ? '' : 's') : 'No reactions match this filter.');
      $('pagination').hidden = !(count > pageSize);
      $('page-number').textContent = 'Page '+(page+1)+' of '+Math.max(1,Math.ceil(count/pageSize));
      $('previous').disabled = page === 0; $('next').disabled = (page+1)*pageSize >= count;
    } catch {
      if (current === epoch && active) message('Could not load reactions. Try refreshing.',true);
    } finally {
      loading = false;
      if (current === epoch && active) {$('filter').disabled = false;$('refresh').disabled = false;}
    }
  }
  async function changeStatus(row,button) {
    if (!active || button.disabled) return;
    const next = row.status === 'published' ? 'rejected' : 'published';
    button.disabled = true;
    try {
      // Check again before mutation. The DB policy independently enforces permission.
      if (!(await check())) return;
      const {data,error} = await api.client.from('audience_reactions').update({status:next})
        .eq('id',row.id).eq('status',row.status).select('id,status').maybeSingle();
      if (error || !data) throw error || new Error('No matching row');
      await load();
      if (active) message(next === 'rejected' ? 'Reaction hidden from the public website.' : 'Reaction published.');
    } catch {if (active) message('Could not change the reaction. Refresh and try again.',true);}
    finally {button.disabled = false;}
  }
  $('retry-auth').addEventListener('click',check);
  $('refresh').addEventListener('click',async () => {if (await check()) await load();});
  $('filter').addEventListener('change',() => {page = 0;load();});
  $('previous').addEventListener('click',() => {if (page>0 && !loading) {page--;load();}});
  $('next').addEventListener('click',() => {if (!loading) {page++;load();}});
  $('sign-out').addEventListener('click',async () => {
    conceal('Signing out…',false);
    try {await api.signOut();redirect();} catch {conceal('Sign out failed. Close this tab to clear the local session.');}
  });
  if (api) {
    api.client.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') redirect();
      else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') setTimeout(check,0);
    });
    document.addEventListener('visibilitychange',() => {if (document.visibilityState === 'visible') check();});
    setInterval(() => {if (document.visibilityState === 'visible') check();},60000);
  }
  check();
})();
