/* Game detail page: backdrop, screenshots, downloads, local rating and comments, similar ports. */

(async function () {
  setupSearch();
  const rawId = new URLSearchParams(location.search).get('id');
  const main = $('#game');
  if (rawId?.startsWith('c-')) return showCommunityPost(main, rawId);
  const id = Number(rawId);
  const games = await loadGames();
  const game = games.find((g) => g.id === id);

  if (!game) {
    main.innerHTML = '<section class="empty-page"><h1>Port not found</h1><p><a href="index.html">← Back to all ports</a></p></section>';
    return;
  }

  document.title = `${game.title} — PortArena`;
  const mean = meanRating(games);
  const file = mainFile(game);
  const direct = game.downloads.filter(isDirectFile);
  // No direct file: list the page links (share or shortener pages) instead.
  const pageLinks = direct.length ? [] : game.downloads.filter((d) => d && d.url);
  const shots = game.screenshots;
  const ratedVotes = game.votes > 0 && game.rating;
  const worksTotal = game.works ? game.works.yes + game.works.no : 0;
  const worksPct = worksTotal ? Math.round((100 * game.works.yes) / worksTotal) : null;
  const ratingKey = `portarena:rating:${game.id}`;
  const commentsKey = `portarena:comments:${game.id}`;

  main.innerHTML = `
    <section class="g-hero" style="--bg-img:url('${esc(shots[0] || game.icon)}')">
      <div class="g-hero-inner">
        <div class="g-icon"><img src="${esc(game.icon)}" alt=""></div>
        <div class="g-head">
          <div class="badges">
            ${game.edition ? `<span class="badge cyan">${esc(game.edition)}</span>` : ''}
            <span class="badge">${esc(game.genre)}</span>
            ${game.version ? `<span class="badge">${esc(game.version)}</span>` : ''}
          </div>
          <h1>${esc(game.title)}</h1>
          ${game.developer ? `<p class="g-dev">by ${esc(game.developer)}</p>` : ''}
          <div class="g-rating">
            ${ratedVotes
              ? `${starsHTML(game.rating)}<b>${game.rating.toFixed(1)}</b><span class="muted">${game.votes} ratings on APKVision</span>`
              : '<span class="muted">Not rated yet</span>'}
          </div>
          <div class="g-actions">
            ${file ? downloadButton(file, 'btn primary big', 'Download' + (file.size ? ' · ' + esc(file.size) : '')) : ''}
            ${game.youtube ? '<a class="btn ghost big" href="#trailer">▶ Trailer</a>' : ''}
            <a class="btn ghost big" href="#comments">Rate & comment</a>
          </div>
        </div>
      </div>
    </section>

    <div class="g-wrap">
      <div class="g-main">
        ${game.youtube ? `
        <section class="panel" id="trailer">
          <h2>Trailer</h2>
          <button class="trailer" type="button" data-yt="${esc(game.youtube)}" aria-label="Play trailer">
            <img src="https://i.ytimg.com/vi/${esc(game.youtube)}/hqdefault.jpg" alt="" loading="lazy" decoding="async">
            <span class="play" aria-hidden="true">▶</span>
          </button>
        </section>` : ''}

        ${shots.length ? `
        <section class="panel">
          <h2>Screenshots <span class="muted count">${shots.length}</span></h2>
          <div class="shots">
            ${shots.map((src, i) => `<button type="button" class="shot" data-index="${i}" aria-label="Open screenshot ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></button>`).join('')}
          </div>
        </section>` : ''}

        <section class="panel">
          <h2>About</h2>
          <div class="desc">${game.description.length
            ? game.description.map((p) => `<p>${esc(p)}</p>`).join('')
            : '<p class="muted">No description provided.</p>'}</div>
        </section>

        <section class="panel" id="downloads">
          <h2>Downloads</h2>
          ${direct.length || pageLinks.length ? `<div class="dl-list">
            ${direct.map((d) => `
            <div class="dl">
              <span class="dl-type">${esc(d.type || 'FILE')}</span>
              <div class="dl-info">
                <strong>${esc(d.version || d.type)}${d.edition ? ' · ' + esc(d.edition) : ''}</strong>
                <span>${esc(d.size || 'Size unknown')}</span>
              </div>
              ${downloadButton(d, 'btn primary', 'Download file')}
            </div>`).join('')}
            ${pageLinks.map((d) => `
            <div class="dl">
              <span class="dl-type">${esc(d.type || 'LINK')}</span>
              <div class="dl-info">
                <strong>${esc(d.version || d.type || 'Download')}${d.edition ? ' · ' + esc(d.edition) : ''}</strong>
                <span>${esc(d.size || 'Opens the download page')}</span>
              </div>
              ${downloadButton(d, 'btn primary', 'Open download page')}
            </div>`).join('')}
          </div>` : '<p class="muted">Link not available on this site.</p>'}
        </section>

        ${game.notes.length ? `
        <section class="panel">
          <h2>Install notes</h2>
          <div class="notes">${game.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>
        </section>` : ''}

        <section class="panel" id="comments">
          <div class="panel-head">
            <h2>Comments & bug reports</h2>
            <button class="btn ghost small" type="button" id="report-bug">🐞 Report a bug</button>
          </div>
          <form id="comment-form" class="comment-form">
            <div class="row">
              <input name="name" maxlength="40" placeholder="Your name (optional)" aria-label="Your name">
              <select name="type" aria-label="Post type">
                <option value="comment">Comment</option>
                <option value="bug">Bug report</option>
              </select>
            </div>
            <textarea name="text" rows="3" maxlength="600" required
              placeholder="Share your experience or tips. For bugs: device, Android version, and steps to reproduce."></textarea>
            <div class="row between">
              <span class="muted small" id="form-msg"></span>
              <button class="btn primary" type="submit">Post</button>
            </div>
          </form>
          <div id="c-list" class="c-list"></div>
          <p class="muted small">Comments and ratings are saved in this browser.</p>
        </section>
      </div>

      <aside class="g-side">
        <section class="panel">
          <h2>Stats</h2>
          <div class="stat-grid">
            <div class="stat"><b>${ratedVotes ? game.rating.toFixed(1) : '—'}</b><span>Rating</span></div>
            <div class="stat"><b>${game.votes || 0}</b><span>Votes</span></div>
            <div class="stat"><b>${worksPct !== null ? worksPct + '%' : '—'}</b><span>Reported working</span></div>
            <div class="stat"><b>${direct.length}</b><span>Files</span></div>
          </div>
        </section>

        <section class="panel">
          <h2>Your rating</h2>
          <div class="my-stars" id="my-stars">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}" aria-pressed="false">★</button>`).join('')}
          </div>
          <p class="muted small" id="my-rating-text"></p>
        </section>

        <section class="panel">
          <h2>Details</h2>
          <dl class="info">
            ${infoRow('Developer', game.developer)}
            ${infoRow('Genre', game.genre)}
            ${infoRow('Version', game.latestVersion || game.version)}
            ${infoRow('Released', game.date)}
            ${infoRow('Requires', game.os)}
            ${infoRow('Languages', game.languages.slice(0, 4).join(', ') + (game.languages.length > 4 ? '…' : ''))}
          </dl>
        </section>
      </aside>
    </div>

    <section class="section" id="similar">
      <div class="section-head"><h2>More ${esc(game.genre)} ports</h2></div>
      <div class="grid" id="similar-grid"></div>
    </section>

    <dialog id="lightbox" class="lightbox">
      <button class="lb-btn lb-close" type="button" aria-label="Close">✕</button>
      ${shots.length > 1 ? '<button class="lb-btn lb-prev" type="button" aria-label="Previous screenshot">‹</button>' : ''}
      <img id="lb-img" alt="">
      ${shots.length > 1 ? '<button class="lb-btn lb-next" type="button" aria-label="Next screenshot">›</button>' : ''}
    </dialog>`;

  bindTrailer();
  bindScreenshots();
  bindRating();
  bindComments();
  renderSimilar();

  function infoRow(label, value) {
    return value ? `<dt>${label}</dt><dd>${esc(value)}</dd>` : '';
  }

  function bindTrailer() {
    const btn = $('.trailer');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(btn.dataset.yt)}?autoplay=1`;
      frame.title = `${game.title} trailer`;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture';
      frame.allowFullscreen = true;
      btn.replaceWith(frame);
    });
  }

  function bindScreenshots() {
    const dialog = $('#lightbox');
    const img = $('#lb-img');
    let index = 0;
    const show = (i) => {
      index = (i + shots.length) % shots.length;
      img.src = shots[index];
      img.alt = `${game.title} screenshot ${index + 1}`;
    };
    document.querySelectorAll('.shot').forEach((btn) => btn.addEventListener('click', () => {
      show(Number(btn.dataset.index));
      dialog.showModal();
    }));
    $('.lb-close', dialog).addEventListener('click', () => dialog.close());
    $('.lb-prev', dialog)?.addEventListener('click', () => show(index - 1));
    $('.lb-next', dialog)?.addEventListener('click', () => show(index + 1));
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') show(index + 1);
      if (e.key === 'ArrowLeft') show(index - 1);
    });
  }

  function bindRating() {
    let mine = store.get(ratingKey, 0);
    const paint = () => {
      document.querySelectorAll('[data-star]').forEach((btn) => {
        const on = Number(btn.dataset.star) <= mine;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.star) === mine));
      });
      $('#my-rating-text').textContent = mine
        ? `You rated this ${mine}/5. Click the same star again to clear.`
        : 'Tap a star to rate this port.';
    };
    document.querySelectorAll('[data-star]').forEach((btn) => btn.addEventListener('click', () => {
      const n = Number(btn.dataset.star);
      mine = mine === n ? 0 : n;
      store.set(ratingKey, mine);
      paint();
    }));
    paint();
  }

  function bindComments() {
    const form = $('#comment-form');
    const msg = $('#form-msg');
    const list = $('#c-list');

    const paint = () => {
      const items = store.get(commentsKey, []);
      list.innerHTML = items.length
        ? items.slice().reverse().map((c) => `
          <article class="c${c.type === 'bug' ? ' is-bug' : ''}">
            <div class="c-meta">
              <span class="c-name">${esc(c.name)}</span>
              ${c.type === 'bug' ? '<span class="badge bug">Bug report</span>' : ''}
              <time datetime="${new Date(c.date).toISOString()}">${new Date(c.date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</time>
            </div>
            <p>${esc(c.text)}</p>
          </article>`).join('')
        : '<p class="muted">No comments yet. Be the first to share your experience.</p>';
    };

    $('#report-bug').addEventListener('click', () => {
      form.elements.type.value = 'bug';
      form.elements.text.focus();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = form.elements.text.value.trim();
      if (text.length < 3) {
        msg.textContent = 'Please write a bit more.';
        return;
      }
      const items = store.get(commentsKey, []);
      items.push({
        name: form.elements.name.value.trim() || 'Anonymous',
        type: form.elements.type.value,
        text,
        date: Date.now(),
      });
      store.set(commentsKey, items);
      form.reset();
      msg.textContent = 'Posted.';
      paint();
    });

    if (CONFIG.githubRepo) {
      const title = `[Bug] ${game.title}`;
      const body = `Game: ${game.title}\nVersion: ${game.version}\nPage: ${location.href}\n\nWhat happened:\n\nDevice & Android version:\n\nSteps to reproduce:\n`;
      const link = document.createElement('a');
      link.className = 'btn ghost small';
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Open GitHub issue';
      link.href = `https://github.com/${CONFIG.githubRepo}/issues/new?labels=bug&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
      $('#report-bug').after(link);
    }

    paint();
  }

  function renderSimilar() {
    const score = (g) => rankScore(g, mean);
    const sameGenre = games.filter((g) => g.id !== game.id && g.genre === game.genre).sort((a, b) => score(b) - score(a));
    const others = games.filter((g) => g.id !== game.id && g.genre !== game.genre).sort((a, b) => score(b) - score(a));
    $('#similar-grid').innerHTML = [...sameGenre, ...others].slice(0, 6).map(cardHTML).join('');
  }
})().catch((err) => {
  $('#game').innerHTML = `<section class="empty-page"><h1>Something went wrong</h1><p>${esc(err.message)}</p></section>`;
});
