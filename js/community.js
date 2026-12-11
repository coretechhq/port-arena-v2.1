/* Community hub, member directory, profile editor and publisher. */
(async () => {
  setupSearch();
  const root = $('#community');
  const params = new URLSearchParams(location.search);
  const view = params.get('view'), username = params.get('member');
  const imageTypes = 'image/png,image/jpeg,image/webp';
  function banner(kicker, title, description, actions = '') {
    return `<section class="cm-banner"><span class="eyebrow">${kicker}</span><h1>${title}</h1>${description}<div class="cm-actions">${actions}</div></section>`;
  }
  const section = (name, contents) => `<section class="section"><div class="section-head"><h2>${name}</h2></div>${contents}</section>`;
  const empty = message => `<p class="empty">${message}</p>`;
  const back = '<a class="btn ghost" href="community.html">← Community home</a>';
  const queueRow = (post, i) => `<li><a class="cm-row" href="game.html?id=${post.id}">
    <span class="cm-rank">${i + 1}</span><img class="cm-row-cover" src="${esc(post.cover)}" alt="" loading="lazy">
    <span class="cm-row-main"><strong>${esc(post.title)}</strong>
    <span class="muted small">${esc(post.category || 'Port')} · ${esc(post.platform)} · @${esc(post.author.username)}</span></span>
    <span class="cm-row-stats"><span><b>${cmNumber(post.likes)}</b> likes</span><span>${post.votes ? `<b>${post.rating.toFixed(1)}</b> ★ (${cmNumber(post.votes)})` : 'Not rated'}</span><span><b>${cmNumber(post.comments)}</b> comments</span></span></a></li>`;
  const ports = (list, message) => list.length ? `<ol class="cm-queue">${list.map(queueRow).join('')}</ol>` : empty(message);
  // Tabs switch between lists on the page; every list is rendered up front.
  const tabs = items => `<div class="cm-tabs" role="tablist">${items.map(([key, label], i) =>
    `<button type="button" class="cm-tab${i ? '' : ' on'}" role="tab" aria-selected="${i ? 'false' : 'true'}" data-tab="${key}">${label}</button>`).join('')}</div>${items.map(([key,, html], i) =>
    `<div class="cm-tabpanel" data-panel="${key}"${i ? ' hidden' : ''}>${html}</div>`).join('')}`;
  const summary = post => `<article class="panel cm-discussion"><a href="game.html?id=${post.id}">${esc(post.title)}</a>
    <span class="muted small">${post.kind === 'port' ? 'Port submission' : 'Discussion'} · ${cmDate(post.created)} · ${cmNumber(post.likes)} likes · ${cmNumber(post.comments)} comments</span></article>`;
  const fields = form => Object.fromEntries(new FormData(form));
  // Return targets after sign-in; mirrors the server allow-list.
  const safeNext = value => /^(?:community\.html(?:\?view=(?:publish|edit)(?:&kind=discussion)?)?|game\.html\?id=c-[a-f0-9-]{36})$/.test(value || '') ? value : '';
  const next = safeNext(params.get('next'));
  try {
    const account = await communityApi('me');
    const me = account.member;
    if (username) {
      const { member, posts, likes, latest } = await communityApi(`members/${encodeURIComponent(username.toLowerCase())}`);
      root.innerHTML = banner('Member profile', esc(member.displayName), `<div class="cm-author">${memberHTML(member)}</div>
        <p class="cm-copy">${esc(member.bio || 'No biography yet.')}</p><p>Joined ${cmDate(member.joined)} · ${cmNumber(posts)} posts · ${cmNumber(likes)} likes received</p>`, back +
        (member.username === me?.username ? ' <a class="btn primary" href="community.html?view=edit">Edit profile</a>' : ''))
        + section('Latest posts', latest.length ? latest.map(summary).join('') : empty('This member hasn’t posted yet.'));
      return;
    }
    if (view === 'signin') {
      root.innerHTML = banner('Community', 'Sign in or create an account', '<p>Use your email or username with a password. Your email is never shown to other members.</p>', back)
        + `<div class="cm-forms cm-signin">
          <section class="panel"><h2>Sign in</h2><form class="cm-form" id="cm-login">
            <label>Email or username <input name="login" required maxlength="254" autocomplete="username"></label>
            <label>Password <input name="password" type="password" required maxlength="200" autocomplete="current-password"></label>
            <div class="cm-actions"><button class="btn primary" type="submit">Sign in</button><span role="status"></span></div>
          </form></section>
          <section class="panel"><h2>Create an account</h2><form class="cm-form" id="cm-register">
            <label>Username <input name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" autocomplete="username"></label>
            <label>Email <input name="email" type="email" required maxlength="254" autocomplete="email"></label>
            <label>Password (at least 8 characters) <input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label>
            <div class="cm-actions"><button class="btn primary" type="submit">Create account</button><span role="status"></span></div>
          </form></section>
        </div>`
        + (account.google ? `<p><a class="btn ghost" href="auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}">Continue with Google</a></p>` : '');
      bindCmForm($('#cm-login'), async data => {
        await communityApi('login', { login: data.get('login'), password: data.get('password') });
        location.href = next || 'community.html';
      });
      bindCmForm($('#cm-register'), async data => {
        await communityApi('register', { username: data.get('username'), email: data.get('email'), password: data.get('password') });
        location.href = next || 'community.html';
      });
      return;
    }
    if (view === 'members') {
      const q = params.get('q') || '', page = Math.min(100000, Math.max(0, Number.parseInt(params.get('page'), 10) || 0));
      const result = await communityApi(`members?q=${encodeURIComponent(q)}&page=${page}`);
      const pageLink = n => `community.html?view=members&amp;q=${encodeURIComponent(q)}&amp;page=${n}`;
      root.innerHTML = banner('Community', 'Browse members', '<p>Find port creators and other members of PortArena.</p>', back)
        + `<form class="panel cm-form cm-forms" method="get" action="community.html"><input type="hidden" name="view" value="members">
          <label>Find by display name or username<input type="search" name="q" maxlength="50" value="${esc(q)}"></label><div><button class="btn primary">Search</button></div></form>
          <div class="panel cm-list">${result.members.map(memberHTML).join('') || '<p class="muted">No members found.</p>'}</div>
          <div class="cm-actions">${page ? `<a class="btn ghost" href="${pageLink(page - 1)}">← Previous</a>` : ''}
          ${result.more ? `<a class="btn ghost" href="${pageLink(page + 1)}">Next →</a>` : ''}</div>`;
      return;
    }
    if (view === 'edit' || view === 'publish') {
      const editing = view === 'edit';
      const title = editing ? (me?.username ? 'Edit your profile' : 'Create your username') : 'Post your own port';
      const here = `community.html?view=publish${params.get('kind') === 'discussion' ? '&kind=discussion' : ''}`;
      const intro = editing && !me?.username ? 'Pick a username. Other members see it with your posts and comments. You only need to do this once.'
        : editing ? 'Choose what other members see. Your email is kept private.'
        : 'Share a game port or start a discussion. Only share links you have permission to distribute.';
      root.innerHTML = banner('Community', title, `<p>${intro}</p>`, back);
      if (!me || (!editing && !me.username)) {
        root.insertAdjacentHTML('beforeend', `<div class="panel">${cmGate(account, next || (editing ? '' : here))}</div>`);
        return;
      }
      root.insertAdjacentHTML('beforeend', editing ? `<div class="panel cm-forms">
        ${me.avatar ? avatarHTML(me) : ''}<form class="cm-form" id="cm-profile">
          <div class="cm-pair"><label>Username <input name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" value="${esc(me.username)}" autocomplete="username"></label>
          <label>Display name <input name="displayName" required maxlength="50" value="${esc(me.displayName)}"></label></div>
          <label>Short biography <textarea name="bio" maxlength="480" rows="4">${esc(me.bio)}</textarea></label>
          <label>Profile picture (optional) <input type="file" name="avatar" accept="${imageTypes}"></label>
          ${me.avatar ? '<label><span><input name="removeAvatar" type="checkbox"> Remove current picture</span></label>' : ''}
          <div class="cm-actions"><button class="btn primary" type="submit">Save profile</button><span role="status"></span></div>
        </form></div>` : `<div class="panel cm-forms"><form class="cm-form" id="cm-publish">
          <fieldset class="cm-fields">
            <legend class="cm-legend">What are you posting?</legend>
            <div class="cm-choice">
              <label><input type="radio" name="kind" value="port" checked><span><b>Port or mod</b><small>Share a game port or mod with download links</small></span></label>
              <label><input type="radio" name="kind" value="discussion"><span><b>Discussion</b><small>Start a conversation on any topic</small></span></label>
            </div>
          </fieldset>
          <label id="cm-title-label"><span>Game title</span><input name="title" minlength="2" maxlength="110" required></label>
          <label>Description <textarea name="body" minlength="3" maxlength="6000" rows="5" required></textarea></label>
          <fieldset class="cm-fields" id="cm-port-fields">
            <legend class="cm-legend">Port details</legend>
            <div class="cm-pair"><label>Type <select name="category"><option>Port</option><option>Mod</option></select></label>
            <label>Genre <select name="genre" required><option value="">Choose a genre</option><option>Action</option><option>Action RPG</option><option>Adventure</option><option>Arcade</option><option>Casual</option><option>Fighting</option><option>Horror</option><option>Platformer</option><option>Puzzle</option><option>Racing</option><option>Role Playing</option><option>Shooter</option><option>Simulation</option><option>Sports</option><option>Strategy</option><option>Other</option></select></label></div>
            <div class="cm-pair"><label>Version <input name="version" maxlength="60" required placeholder="e.g. 1.2"></label>
            <label>Emulator or runtime <select name="emulator" required><option value="">Choose one</option><option>PPSSPP</option><option>Dolphin</option><option>DuckStation</option><option>PCSX2</option><option>melonDS</option><option>Lime3DS</option><option>Winlator</option><option>Other emulator</option><option value="none">Not an emulator (native port)</option></select></label></div>
            <label id="cm-platform-label">Platform compatibility <input name="platform" maxlength="200" placeholder="e.g. Android 13 or later"><small>Required for native ports. Optional when using an emulator.</small></label>
            <p class="cm-price">Price: <b>Free</b>. Ports must be free to share.</p>
            <label>Game cover image <input name="cover" type="file" accept="${imageTypes}" required></label>
            <label>Gameplay screenshots (up to 5) <input name="screenshots" type="file" accept="${imageTypes}" multiple></label>
            <label>Download links (one per line, up to 10: <code>Label | https://example.com/file</code>) <textarea name="downloads" required maxlength="10000" rows="3" placeholder="Main download | https://example.com/game.apk"></textarea></label>
            <label>YouTube videos (optional, one link per line, up to 5) <textarea name="videos" maxlength="10000" rows="2"></textarea></label>
            <label>Additional information (optional) <textarea name="notes" maxlength="3000" rows="4" placeholder="Installation steps, device requirements or known issues"></textarea></label>
          </fieldset>
          <div class="cm-actions"><button class="btn primary" type="submit">Publish post</button><span role="status"></span></div>
        </form></div>`);
      if (editing) bindCmForm($('#cm-profile'), async data => {
        const file = data.get('avatar');
        const { member } = await communityApi('profile', { username: data.get('username'), displayName: data.get('displayName'), bio: data.get('bio'),
          avatar: file.size ? await uploadImage(file, 256, 260000) : null, removeAvatar: data.has('removeAvatar') });
        location.href = next || memberUrl(member);
      });
      else {
        const form = $('#cm-publish'), portFields = $('#cm-port-fields');
        // Native ports (not an emulator) must state their platform; emulator ports may leave it blank.
        const sync = () => {
          const port = form.elements.kind.value === 'port';
          portFields.hidden = portFields.disabled = !port;
          $('#cm-title-label span').textContent = port ? 'Game title' : 'Discussion title';
          const native = form.elements.emulator.value === 'none';
          form.elements.platform.required = port && native;
        };
        if (params.get('kind') === 'discussion') form.elements.kind.value = 'discussion';
        sync();
        form.addEventListener('change', sync);
        bindCmForm(form, async (data, status) => {
          const payload = fields(form);
          if (payload.kind === 'port') {
            status.textContent = 'Preparing images…';
            const files = data.getAll('screenshots').filter(file => file.size);
            if (files.length > 5) throw new Error('Choose up to 5 screenshots.');
            payload.cover = await uploadImage(data.get('cover'), 1280, 1500000);
            payload.screenshots = [];
            for (const file of files) payload.screenshots.push(await uploadImage(file, 1280, 1500000));
          }
          status.textContent = 'Publishing…';
          const { id } = await communityApi('posts', payload);
          location.href = `game.html?id=${id}`;
        });
      }
      return;
    }
    const { latest, popular, rated, discussions, active, stats, topMembers } = await communityApi('community');
    const mine = me?.username ? await communityApi(`members/${encodeURIComponent(me.username)}`) : null;
    const icons = {
      users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.8.9 2.8 2.8 3 5.2"/>',
      check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/>',
      bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
      folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
    };
    const meter = m => {
      const unlimited = m.limit <= 0;
      const pct = unlimited ? 0 : Math.min(100, Math.round(m.used / m.limit * 100));
      return `<div class="cm-meter"><div class="cm-meter-head"><svg class="cm-meter-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[m.icon]}</svg><span>${m.label}</span></div>
        <div class="cm-meter-value"><b>${cmNumber(m.used)}</b>${unlimited ? '' : `<span>${pct}% of ${cmNumber(m.limit)} ${m.unit}</span>`}</div>
        ${unlimited ? '' : `<div class="cm-meter-track" role="meter" aria-label="${m.label}" aria-valuemin="0" aria-valuemax="${m.limit}" aria-valuenow="${m.used}"><span style="width:${pct}%"></span></div>`}</div>`;
    };
    const meters = [
      { label: 'Accounts created', icon: 'users', used: stats.accounts, limit: 0 },
      { label: 'Users who posted a port', icon: 'check', used: stats.posters, limit: stats.accounts, unit: 'accounts' },
      { label: 'Active users (last 7 days)', icon: 'bolt', used: stats.active, limit: stats.accounts, unit: 'accounts' },
      { label: 'Ports posted', icon: 'folder', used: stats.submissions, limit: 0 },
    ];
    const memberActions = me?.username
      ? `<a class="btn primary" href="community.html?view=publish">+ Post your own port</a><a class="btn ghost" href="${memberUrl(me)}">My profile</a>`
      : cmGate(account, 'community.html?view=publish', 'Sign in to post');
    const stat = (label, value) => `<div class="stat"><b>${cmNumber(value)}</b><span>${label}</span></div>`;
    const auth = params.get('auth');
    root.innerHTML = banner('PortArena / Community', 'Community', '<p>Browsing and downloads are free and need no account. Create an account or sign in when you want to post, comment or rate.</p>',
      `${memberActions}<a class="btn ghost" href="community.html?view=members">Browse members</a>${me ? '<button type="button" class="btn ghost" id="cm-logout">Sign out</button>' : ''}`)
      + (auth === 'failed' || auth === 'cancelled' ? `<p role="status" class="cm-error">${auth === 'failed' ? 'Google sign-in could not be completed. Start again and try once more.' : 'Google sign-in was cancelled.'}</p>` : '')
      + `<p id="cm-status" role="status" class="cm-error"></p><div class="cm-layout"><div>
       ${section('Community ports', tabs([
         ['latest', 'Latest', ports(latest, 'No community ports yet. Be the first to share one.')],
         ['popular', 'Popular', ports(popular, 'Ports with likes or comments will appear here.')],
         ['rated', 'Top rated', ports(rated, 'Rated community ports will appear here.')],
       ]))}
       ${section('Community posts', `${me?.username ? '<p><a class="btn ghost" href="community.html?view=publish&amp;kind=discussion">+ Start a discussion</a></p>' : ''}
         ${discussions.length ? discussions.map(summary).join('') : empty('No discussions yet.')}`)}
      </div><aside>
        ${mine ? `<section class="panel"><h2>Your account</h2><p class="muted small">Joined ${cmDate(mine.member.joined)}</p><div class="cm-stats">${stat('Posts', mine.posts)}${stat('Likes received', mine.likes)}</div><p><a class="btn ghost" href="${memberUrl(me)}">View profile</a></p></section>` : ''}
        <section class="panel"><h2>Recently active members</h2><div class="cm-list">${active.map(memberHTML).join('') || '<p class="muted">No recent member activity.</p>'}</div></section>
        <section class="panel"><h2>Community statistics</h2><div class="cm-meters">${meters.map(meter).join("")}</div>
<p class="muted small">Counted from PortArena accounts and posts. An account counts once a username is chosen. Active means the account was used in the last 7 days. Country is not tracked.</p><h3>Top posters</h3><div class="cm-list">${topMembers.map(m => `<div class="cm-top">${memberHTML(m)}<span class="muted small">${cmNumber(m.posts)} posts</span></div>`).join('') || '<p class="muted">No posts yet.</p>'}</div></section>
      </aside></div>`;
    root.querySelectorAll('.cm-tab').forEach(tab => tab.addEventListener('click', () => {
      root.querySelectorAll('.cm-tab').forEach(t => { const on = t === tab; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); });
      root.querySelectorAll('.cm-tabpanel').forEach(p => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
    }));
    $('#cm-logout')?.addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      const button = e.currentTarget;
      try { await communityApi('logout', {}); location.href = 'community.html'; }
      catch (error) { $('#cm-status').textContent = error.message; button.disabled = false; }
    });
  } catch (error) { root.innerHTML = `<section class="panel"><h1>Community</h1><p class="cm-error">${esc(error.message)}</p>${back}</section>`; }
})();
