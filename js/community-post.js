/* Detail view for member ports and discussions. Official detail pages remain unchanged. */
async function showCommunityPost(main, id) {
  main.classList.add('cm-room');
  const path = `posts/${encodeURIComponent(id)}`;
  try {
    const [account, initial] = await Promise.all([communityApi('me'), communityApi(path)]);
    const { post } = initial;
    const port = post.kind === 'port', signedIn = Boolean(account.member?.username);
    document.title = `${post.title} — PortArena Community`;
    const button = (label, id, extra = '') => `<button class="btn ghost small" type="button" id="${id}" ${extra}>${label}</button>`;
    main.innerHTML = `<section class="g-hero" ${port ? `style="--bg-img:url('${esc(post.screenshots[0] || post.cover)}')"` : ''}>
      <div class="g-hero-inner">
        ${port ? `<div class="g-icon"><img alt="" src="${esc(post.cover)}"></div>` : ''}
        <div class="g-head"><div class="badges"><span class="badge cyan">${port ? `Community ${post.category === 'Mod' ? 'mod' : 'port'}` : 'Community discussion'}</span>
          ${port ? `<span class="badge">${esc(post.price)}</span><span class="badge">${esc(post.genre)}</span>` : ''}</div>
          <h1>${esc(post.title)}</h1><div class="cm-author"><span class="muted small">Posted by @${esc(post.author.username)} · ${cmDate(post.created)}</span>${memberHTML(post.author)}</div>
          <div class="cm-actions">${port ? '<a class="btn primary" href="#downloads">Download links</a>' : ''}<a class="btn ghost" href="#comments">Comments</a>${button('Share', 'cm-share')}
          ${signedIn ? button('Report post', 'cm-report') : ''}</div>
          <p class="small muted" role="status" id="cm-share-status"></p>
        </div>
      </div></section>
      <div class="g-wrap"><div class="g-main">
        <section class="panel"><h2>${port ? 'About this port' : 'Discussion'}</h2><p class="cm-copy">${esc(post.body)}</p></section>
        ${port && post.screenshots.length ? `<section class="panel"><h2>Screenshots</h2><div class="shots">${post.screenshots.map((src, i) =>
          `<button class="shot" type="button" data-shot="${i}" aria-label="Open screenshot ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>`).join('')}</div></section>` : ''}
        ${port && post.videos.length ? `<section class="panel"><h2>Gameplay videos</h2>${post.videos.map((vid, i) =>
          `<button class="trailer" type="button" data-video="${esc(vid)}" aria-label="Play video ${i + 1}"><img src="https://i.ytimg.com/vi/${esc(vid)}/hqdefault.jpg" alt="" loading="lazy"><span class="play" aria-hidden="true">▶</span></button>`).join('')}</section>` : ''}
        ${port && post.notes ? `<section class="panel"><h2>Additional information</h2><p class="cm-copy">${esc(post.notes)}</p></section>` : ''}
        ${port ? `<section class="panel" id="downloads"><h2>Download links</h2><p class="muted">These external links were submitted by a member. PortArena does not verify the files. Only download from sources you trust.</p>
          <div class="dl-list">${post.downloads.map((link, i) => `<div class="dl"><div class="dl-info"><strong>${esc(link.label || `Download ${i + 1}`)}</strong><br><span class="muted small">${esc(new URL(link.url).hostname)}</span></div>
            <a class="btn primary" href="${esc(link.url)}" rel="noopener noreferrer ugc nofollow" target="_blank">Open link ${i + 1} ↗</a></div>`).join('')}</div></section>` : ''}
        <section class="panel" id="comments"><div class="cm-tabs"><span class="cm-tab on">Comments <span class="cm-tab-count" id="cm-comment-count"></span></span></div>
          ${signedIn ? `<form class="cm-join" id="cm-comment"><div class="cm-join-head">${avatarHTML(account.member)}<label class="cm-join-label"><span id="cm-comment-label">Join the discussion</span><textarea name="body" required minlength="2" maxlength="2000" rows="3" placeholder="Share your thoughts, ask a question or report a problem"></textarea></label></div>
            <div class="cm-actions cm-join-actions"><button class="btn ghost" type="button" id="cm-cancel-reply" hidden>Cancel reply</button><span role="status"></span><button class="btn primary" type="submit">Post comment</button></div></form>` : `<div class="cm-join cm-join-guest"><p><strong>Join the discussion</strong></p><p class="muted small">Reading comments is open to everyone. Sign in to comment, reply, like and rate.</p>${cmGate(account, `game.html?id=${id}`, 'Sign in to comment')}</div>`}
          <div class="c-list" id="cm-comments"></div><button class="btn ghost" type="button" id="cm-more" hidden>Load older comments</button><p class="small cm-error" id="cm-comments-error" role="status"></p>
        </section>
      </div><aside class="g-side"><section class="panel"><h2>Community feedback</h2>
        <div class="cm-actions">${signedIn ? button('Like', 'cm-like', 'aria-pressed="false"') : ''}<span id="cm-like-count"></span></div>
        ${port ? `<p id="cm-rating-count" class="muted"></p>${signedIn ? `<div class="my-stars" aria-label="Your rating">${[1,2,3,4,5].map(n =>
          `<button type="button" data-rate="${n}" aria-label="Rate ${n} out of 5" aria-pressed="false">★</button>`).join('')}</div><p class="muted small" id="cm-your-rating"></p>` : ''}` : ''}
        ${signedIn ? '' : `<div>${cmGate(account, `game.html?id=${id}`, 'Sign in to like and rate')}</div>`}<p role="status" class="small" id="cm-feedback"></p></section>
        ${port ? `<section class="panel"><h2>Compatibility</h2><dl class="info"><dt>Classification</dt><dd>${esc(post.category || 'Port')}</dd><dt>Platform</dt><dd>${esc(post.platform)}</dd>${post.emulator ? `<dt>Emulator or runtime</dt><dd>${esc(post.emulator)}</dd>` : ''}<dt>Version</dt><dd>${esc(post.version)}</dd><dt>Price</dt><dd>${esc(post.price)}</dd></dl></section>` : ''}
      </aside></div>
      ${signedIn ? `<dialog class="cm-dialog" id="cm-report-dialog" aria-labelledby="cm-report-title"><h2 id="cm-report-title">Report content</h2>
        <form class="cm-form" id="cm-report-form"><label>Reason <select name="reason" required><option value="">Choose a reason</option>${['Malicious link or file','Spam or duplicate','Harassment or inappropriate content','Other'].map(r => `<option>${r}</option>`).join('')}</select></label>
          <div class="cm-actions"><button type="submit" class="btn primary">Send report</button><button type="button" class="btn ghost" id="cm-report-close">Close</button><span role="status"></span></div></form></dialog>` : ''}
      ${port && post.screenshots.length ? '<dialog class="lightbox" id="cm-lightbox" aria-label="Screenshot"><button class="lb-btn lb-close" type="button" aria-label="Close">✕</button><img alt=""></dialog>' : ''}`;
    let data = initial, page = 0, reply = null, report = null, items = initial.comments;
    const form = $('#cm-comment');
    function paintFeedback() {
      $('#cm-like-count').textContent = `${cmNumber(data.post.likes)} likes`;
      const like = $('#cm-like');
      if (like) { like.textContent = data.liked ? 'Liked' : 'Like'; like.setAttribute('aria-pressed', String(data.liked)); }
      if (port) {
        $('#cm-rating-count').textContent = data.post.votes ? `${data.post.rating.toFixed(1)} / 5 · ${cmNumber(data.post.votes)} ratings` : 'Not rated yet';
        document.querySelectorAll('[data-rate]').forEach(btn => {
          btn.classList.toggle('on', Number(btn.dataset.rate) <= data.rating);
          btn.setAttribute('aria-pressed', String(Number(btn.dataset.rate) === data.rating));
        });
        if (signedIn) $('#cm-your-rating').textContent = data.rating ? `You rated this ${data.rating}/5. Select the same star to clear.` : 'Select a star to rate this port.';
      }
    }
    function paintComments() {
      $('#cm-comment-count').textContent = `(${cmNumber(data.post.comments)})`;
      $('#cm-comments').innerHTML = items.map(c => `<article class="c ${c.parent ? 'cm-reply' : ''}" id="comment-${c.id}">
        <div class="c-meta">${memberHTML(c.author)}<time datetime="${new Date(c.created).toISOString()}">${cmDate(c.created)}</time></div>
        <p class="cm-copy">${esc(c.body)}</p>${signedIn ? `<div class="cm-actions">${c.parent ? '' : `<button type="button" class="btn ghost small" data-reply="${c.id}">Reply</button>`}
        <button type="button" class="btn ghost small" data-report="${c.id}">Report</button></div>` : ''}</article>`).join('') || '<p class="muted">No comments yet.</p>';
      $('#cm-more').hidden = !data.more;
    }
    function setReply(id) {
      reply = id;
      const author = items.find(c => c.id === id)?.author.username;
      $('#cm-comment-label').textContent = author ? `Reply to @${author}` : 'Join the discussion';
      $('#cm-cancel-reply').hidden = !id;
    }
    paintFeedback(); paintComments();
    let feedbackBusy = false;
    async function feedback(op, payload) {
      if (feedbackBusy) return;
      feedbackBusy = true;
      const status = $('#cm-feedback');
      try {
        status.textContent = 'Saving…';
        await communityApi(`${path}/${op}`, payload);
        const current = await communityApi(path);
        data = { ...data, post: current.post, liked: current.liked, rating: current.rating };
        paintFeedback(); status.textContent = 'Saved.';
      } catch (error) { status.textContent = error.message; }
      finally { feedbackBusy = false; }
    }
    $('#cm-like')?.addEventListener('click', () => feedback('like', { active: !data.liked }));
    document.querySelectorAll('[data-rate]').forEach(btn => btn.addEventListener('click', () => {
      const n = Number(btn.dataset.rate);
      feedback('rate', { rating: n === data.rating ? 0 : n });
    }));
    if (form) {
      bindCmForm(form, async (fields, status) => {
        const parent = reply;
        if (parent !== null) {
          const { comment } = await communityApi(`${path}/comment`, { parent, body: fields.get('body') });
          const at = items.findLastIndex(c => c.id === parent || c.parent === parent);
          if (at !== -1) items.splice(at + 1, 0, comment);
          data.post.comments++;
        } else {
          await communityApi(`${path}/comment`, { parent: null, body: fields.get('body') });
          data = await communityApi(path); page = 0; items = data.comments;
        }
        form.reset(); setReply(null); paintComments(); status.textContent = 'Posted.';
      });
      $('#cm-cancel-reply').addEventListener('click', () => setReply(null));
      const dialog = $('#cm-report-dialog'), reportForm = $('#cm-report-form');
      function openReport(comment) {
        report = comment;
        reportForm.reset(); reportForm.querySelector('[role=status]').textContent = '';
        $('#cm-report-title').textContent = comment ? 'Report comment' : 'Report post';
        reportForm.querySelector('[type=submit]').hidden = false;
        dialog.showModal();
      }
      $('#cm-report').addEventListener('click', () => openReport(null));
      $('#cm-report-close').addEventListener('click', () => dialog.close());
      bindCmForm(reportForm, async (fields, status) => {
        await communityApi(`${path}/report`, { comment: report, reason: fields.get('reason') });
        status.textContent = 'Report sent for review.';
        reportForm.querySelector('[type=submit]').hidden = true;
      });
      $('#cm-comments').addEventListener('click', e => {
        const btn = e.target.closest('[data-reply], [data-report]');
        if (!btn) return;
        if (btn.dataset.reply) {
          setReply(Number(btn.dataset.reply)); form.elements.body.focus();
        } else openReport(Number(btn.dataset.report));
      });
    }
    $('#cm-more').addEventListener('click', async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const next = await communityApi(`${path}?page=${page + 1}`);
        $('#cm-comments-error').textContent = '';
        page++;
        const known = new Set(items.map(c => c.id));
        items = items.concat(next.comments.filter(c => !known.has(c.id)));
        data = next;
        paintFeedback(); paintComments();
      } catch (error) { $('#cm-comments-error').textContent = error.message; }
      finally { btn.disabled = false; }
    });
    $('#cm-share').addEventListener('click', async () => {
      const url = new URL(`game.html?id=${id}`, location.href).href;
      const status = $('#cm-share-status');
      try {
        if (navigator.share) await navigator.share({ title: post.title, url });
        else { await navigator.clipboard.writeText(url); status.textContent = 'Post link copied.'; }
      } catch (error) {
        if (error.name !== 'AbortError') { status.replaceChildren(); const link = document.createElement('a'); link.href = url; link.textContent = url; status.append('Share this link: ', link); }
      }
    });
    const lightbox = $('#cm-lightbox');
    lightbox?.querySelector('.lb-close').addEventListener('click', () => lightbox.close());
    document.querySelectorAll('[data-shot]').forEach(btn => btn.addEventListener('click', () => {
      const img = lightbox.querySelector('img'); img.src = post.screenshots[Number(btn.dataset.shot)];
      img.alt = `Screenshot ${Number(btn.dataset.shot) + 1}`; lightbox.showModal();
    }));
    document.querySelectorAll('[data-video]').forEach((btn, i) => btn.addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.className = 'cm-embed';
      frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(btn.dataset.video)}?autoplay=1`;
      frame.title = `${post.title} video ${i + 1}`; frame.allow = 'autoplay; encrypted-media; picture-in-picture'; frame.allowFullscreen = true;
      btn.replaceWith(frame);
    }));
  } catch (error) {
    main.innerHTML = `<section class="empty-page"><h1>Community post</h1><p>${esc(error.message)}</p><a href="community.html">← Community home</a></section>`;
  }
}
