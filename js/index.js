/* Catalog page: hero, top-rated rail, genre filters, sorting and paging. Search lives in the full-screen panel (common.js). */

(async function () {
  const PAGE_SIZE = 24;
  setupSearch();
  const games = await loadGames();
  const mean = meanRating(games);
  const ranked = games.filter(g => g.votes > 0).sort((a, b) => rankScore(b, mean) - rankScore(a, mean));
  const state = { genre: 'All', sort: 'rating', shown: PAGE_SIZE };

  const picks = ranked.filter(g => !g.community);
  renderHero(picks.find((g) => g.screenshots.length) || picks[0] || games[0]);
  renderRail(ranked.slice(0, 12));
  renderGenres();

  $('#sort').addEventListener('change', (e) => { state.sort = e.target.value; reset(); });
  $('#more').addEventListener('click', () => { state.shown += PAGE_SIZE; renderGrid(); });
  $('#genres').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-genre]');
    if (!chip) return;
    state.genre = chip.dataset.genre;
    markActiveGenre();
    reset();
  });

  function reset() {
    state.shown = PAGE_SIZE;
    renderGrid();
  }

  function renderHero(game) {
    const bg = game.screenshots[0] || game.icon;
    const blurb = game.description[0] || '';
    const short = blurb.length > 220 ? blurb.slice(0, 217).replace(/\s+\S*$/, '') + '…' : blurb;
    const file = mainFile(game);
    $('#hero').innerHTML = `
      <div class="hero-bg" style="background-image:url('${esc(bg)}')"></div>
      <img class="hero-icon" src="${esc(game.icon)}" alt="">
      <div class="hero-content">
        <span class="eyebrow">Editor's pick · #1 rated</span>
        <h1>${esc(game.title)}</h1>
        <p>${esc(short)}</p>
        <div class="hero-meta">
          ${game.votes > 0 ? `${starsHTML(game.rating)}<b>${game.rating.toFixed(1)}</b><span>${game.votes} ratings</span>` : ''}
          <span>${esc(game.genre)}</span>
          ${file && file.size ? `<span>${esc(file.size)}</span>` : ''}
        </div>
        <div class="hero-actions">
          <a class="btn primary big" href="game.html?id=${game.id}">View details</a>
          ${file ? downloadButton(file, 'btn ghost big', 'Download APK') : ''}
        </div>
      </div>`;
  }

  function renderRail(list) {
    $('#rail').innerHTML = list.map((g, i) => `
      <a class="rail-card" href="game.html?id=${g.id}">
        <img class="bg" src="${esc(g.screenshots[0] || g.icon)}" alt="" loading="lazy" decoding="async">
        <span class="rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="rc-body">
          <span class="rc-title">${esc(g.title)}</span>
          ${g.community ? `<span class="card-sub community-byline">Community · Posted by @${esc(g.author.username)}</span>` : ''}
          <span class="rc-meta">${g.votes > 0 ? `${starsHTML(g.rating)} <b>${g.rating.toFixed(1)}</b>` : esc(g.genre)}</span>
        </span>
      </a>`).join('');
  }

  function renderGenres() {
    const counts = new Map();
    games.forEach((g) => counts.set(g.genre, (counts.get(g.genre) || 0) + 1));
    const genres = [...counts].filter(([name]) => name).sort((a, b) => b[1] - a[1]);
    $('#genres').innerHTML = ['All', ...genres.map(([name]) => name)]
      .map((name) => `<button class="chip" type="button" data-genre="${esc(name)}">${esc(name)}${name === 'All' ? '' : ` <small>${counts.get(name)}</small>`}</button>`)
      .join('');
    markActiveGenre();
  }

  function markActiveGenre() {
    document.querySelectorAll('[data-genre]').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.genre === state.genre));
    });
  }

  function filtered() {
    const list = games.filter((g) => state.genre === 'All' || g.genre === state.genre);
    const sorters = {
      rating: (a, b) => Number(b.votes > 0) - Number(a.votes > 0) || rankScore(b, mean) - rankScore(a, mean),
      votes: (a, b) => (b.votes || 0) - (a.votes || 0),
      newest: (a, b) => releaseTime(b) - releaseTime(a),
      name: (a, b) => a.title.localeCompare(b.title),
    };
    return list.sort(sorters[state.sort]);
  }

  function renderGrid() {
    const list = filtered();
    const visible = list.slice(0, state.shown);
    $('#count').textContent = `(${list.length})`;
    $('#grid').innerHTML = visible.length
      ? visible.map(cardHTML).join('')
      : '<p class="empty">No ports in this genre yet.</p>';
    const more = $('#more');
    more.hidden = visible.length >= list.length;
    more.textContent = `Show more (${list.length - visible.length} left)`;
  }

  renderGrid();
})().catch((err) => {
  document.querySelector('#grid').innerHTML = `<p class="empty">${esc(err.message)}</p>`;
});
