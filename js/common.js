/* Shared helpers for PortArena. */

const CONFIG = {
  // Set to "your-username/your-repo" to enable "Report on GitHub" links.
  githubRepo: '',
};

const $ = (selector, root = document) => root.querySelector(selector);

// Escape text before inserting it into HTML.
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

let gamesPromise = null;
function loadGames() {
  gamesPromise ??= fetch('data/games.json').then((res) => {
    if (!res.ok) throw new Error(`Could not load games (HTTP ${res.status})`);
    return res.json();
  }).then(async (official) => {
    try {
      const response = await fetch('api/catalog', { signal: AbortSignal.timeout(4000) });
      if (!response.ok) return official; // Static hosting remains catalog-only.
      const community = await response.json();
      return official.concat(community.map(p => ({
        ...p, community: true, icon: p.cover, os: p.platform, date: '',
        description: [p.body], downloads: p.downloads.map(url => ({ url, pageUrl: url })),
      })));
    } catch { return official; }
  });
  return gamesPromise;
}

// Average rating across all games, used as the prior for ranking.
function meanRating(games) {
  const rated = games.filter((g) => g.votes > 0 && g.rating);
  return rated.reduce((sum, g) => sum + g.rating, 0) / (rated.length || 1);
}

// Bayesian average: a game needs many votes before its own rating counts fully.
function rankScore(game, mean) {
  const prior = 25;
  const votes = game.votes || 0;
  return ((game.rating || 0) * votes + mean * prior) / (votes + prior);
}

// "14.11.2026" -> timestamp, unknown dates sort last.
function releaseTime(game) {
  if (game.community) return game.created;
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(game.date || '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : 0;
}

// The main direct APK file for a game (falls back to the first direct file of any type).
function mainFile(game) {
  const direct = game.downloads.filter(isDirectFile);
  return direct.find((d) => d.type === 'APK') || direct[0] || null;
}

// Only treat URLs ending in a recognizable file extension as direct downloads.
// Some APKVision entries point to external share pages (for example Gofile).
function isDirectFile(download) {
  if (!download || download.url === download.pageUrl) return false;
  try {
    return /\.(?:apk|xapk|apks|obb|7z|zip|rar|tar\.xz|gz|iso|xiso|rvz|romfs|nsp|xci|nds|gba|ipa|pkg|bin|dat|exe)$/i.test(new URL(download.url).pathname);
  } catch {
    return false;
  }
}

function downloadHref(download) {
  if (!isDirectFile(download)) return download?.pageUrl || download?.url || '#';
  return download.url.replace(/&#0*39;|&#x0*27;/gi, "'");
}

function downloadButton(download, cls, label) {
  return `<a class="${cls}" href="${esc(downloadHref(download))}" download referrerpolicy="no-referrer">${label}</a>`;
}

function starsHTML(rating) {
  const pct = Math.max(0, Math.min(100, (rating / 5) * 100));
  return `<span class="stars" role="img" aria-label="${rating.toFixed(1)} out of 5">`
    + `<span class="stars-off" aria-hidden="true">★★★★★</span>`
    + `<span class="stars-on" style="width:${pct}%" aria-hidden="true">★★★★★</span></span>`;
}

function cardHTML(game) {
  const file = mainFile(game);
  const rating = game.votes > 0 && game.rating
    ? `${starsHTML(game.rating)}<b>${game.rating.toFixed(1)}</b>`
    : '<i>Not rated yet</i>';
  const card = `<a class="card" href="game.html?id=${game.id}">
    <span class="card-art"><img src="${esc(game.icon)}" alt="" loading="lazy" decoding="async"></span>
    <span class="card-info">
      <span class="card-title">${esc(game.title)}</span>
      <span class="card-sub">${esc(game.genre)}${game.version ? ' · ' + esc(game.version) : ''}</span>
      <span class="card-foot">${rating}${file && file.size ? `<em>${esc(file.size)}</em>` : ''}</span>
    </span>
  </a>`;
  return game.community ? `<article class="community-card">${card}<a class="community-credit" href="community.html?member=${encodeURIComponent(game.author.username)}">Community · Posted by @${esc(game.author.username)}</a></article>` : card;
}

// Full-screen search. Opens from the header button, "/" or Ctrl/Cmd+K and searches
// every text field of every port (titles, developers, genres, languages, versions,
// file info, descriptions and notes). The page underneath is made inert while open.
function setupSearch() {
  const opener = $('#search-open');
  if (!opener) return;

  const overlay = document.createElement('div');
  overlay.className = 'sx';
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="sx-panel" role="dialog" aria-modal="true" aria-label="Search ports">
      <div class="sx-bar">
        <label class="sx-field">
          <span class="sx-glyph" aria-hidden="true">⌕</span>
          <input id="sx-input" type="search" placeholder="Search titles, developers, genres, languages, descriptions…" autocomplete="off" spellcheck="false" aria-label="Search ports">
        </label>
        <button class="sx-close" id="sx-close" type="button">Close</button>
      </div>
      <p class="sx-status" id="sx-status" aria-live="polite"></p>
      <div class="sx-body" id="sx-body"></div>
      <p class="sx-hint"><kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> open first result · <kbd>Esc</kbd> close</p>
    </div>`;
  document.body.appendChild(overlay);

  const input = $('#sx-input', overlay);
  const status = $('#sx-status', overlay);
  const body = $('#sx-body', overlay);
  const LIMIT = 80;
  let games = [];
  let records = null;
  let indexPromise = null;
  let mean = 0;
  let returnFocus = null;

  // Lower-case, accent-free text so "pokemon" matches "Pokémon".
  const norm = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const join = (...parts) => parts.flat(Infinity).filter((p) => p !== null && p !== undefined && p !== '').join(' ');

  function buildIndex(list) {
    games = list;
    mean = meanRating(list);
    records = list.map((g) => ({
      game: g,
      title: norm(g.title),
      people: norm(join(g.developer, g.genre, g.languages)),
      info: norm(join(g.version, g.latestVersion, g.edition, g.os, g.date, (g.downloads || []).map((d) => [d.type, d.version, d.edition, d.size]))),
      body: norm(join(g.description, g.notes)),
      rawBody: join(g.description, g.notes),
    }));
  }

  function ensureIndex() {
    indexPromise ??= loadGames().then(buildIndex).catch((err) => {
      indexPromise = null;
      throw err;
    });
    return indexPromise;
  }

  // Every token must match somewhere. Title matches rank highest, then people, then info, then body text.
  function score(rec, tokens) {
    let total = 0;
    let bodyOnly = false;
    for (const t of tokens) {
      if (rec.title.includes(t)) {
        total += rec.title.split(' ').some((w) => w.startsWith(t)) ? 4 : 3;
      } else if (rec.people.includes(t)) {
        total += 2;
      } else if (rec.info.includes(t)) {
        total += 1;
      } else if (rec.body.includes(t)) {
        total += 1;
        bodyOnly = true;
      } else {
        return null;
      }
    }
    return { total, bodyOnly };
  }

  function search(q) {
    const tokens = norm(q).split(/\s+/).filter(Boolean).slice(0, 8);
    const rawTokens = q.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    const hits = [];
    for (const rec of records) {
      const r = score(rec, tokens);
      if (r) hits.push({ rec, ...r, rank: rankScore(rec.game, mean) });
    }
    hits.sort((a, b) => b.total - a.total || b.rank - a.rank);
    return { hits, rawTokens };
  }

  // Wrap matching words in <mark>. Returns escaped HTML.
  function highlight(text, rawTokens) {
    const lower = text.toLowerCase();
    if (lower.length !== text.length) return esc(text);
    const marks = [];
    for (const t of rawTokens) {
      for (let i = lower.indexOf(t); i !== -1; i = lower.indexOf(t, i + t.length)) marks.push([i, i + t.length]);
    }
    marks.sort((a, b) => a[0] - b[0]);
    let out = '';
    let pos = 0;
    for (const [s, e] of marks) {
      if (s < pos) continue;
      out += `${esc(text.slice(pos, s))}<mark>${esc(text.slice(s, e))}</mark>`;
      pos = e;
    }
    return out + esc(text.slice(pos));
  }

  // A short excerpt around the first body-text match.
  function snippet(raw, rawTokens) {
    const lower = raw.toLowerCase();
    let at = -1;
    let len = 0;
    for (const t of rawTokens) {
      const i = lower.indexOf(t);
      if (i !== -1 && (at === -1 || i < at)) { at = i; len = t.length; }
    }
    if (at === -1 || lower.length !== raw.length) return esc(raw.slice(0, 140)) + (raw.length > 140 ? '…' : '');
    const start = Math.max(0, at - 60);
    const end = Math.min(raw.length, at + len + 100);
    return `${start > 0 ? '…' : ''}${highlight(raw.slice(start, end), rawTokens)}${end < raw.length ? '…' : ''}`;
  }

  function resultHTML({ rec, bodyOnly }, rawTokens) {
    const g = rec.game;
    const file = mainFile(g);
    const sub = [g.developer, g.genre, g.version, g.community ? `Community · Posted by @${g.author.username}` : ''].filter(Boolean).map(esc).join(' · ');
    const snip = bodyOnly ? snippet(rec.rawBody, rawTokens) : '';
    return `<a class="sx-item" href="game.html?id=${g.id}">
      <span class="sx-art"><img src="${esc(g.icon)}" alt="" loading="lazy" decoding="async"></span>
      <span class="sx-info">
        <span class="sx-title">${highlight(g.title, rawTokens)}</span>
        <span class="sx-sub">${sub}</span>
        ${snip ? `<span class="sx-snip">${snip}</span>` : ''}
      </span>
      <span class="sx-meta">${g.votes > 0 && g.rating ? `<b>${g.rating.toFixed(1)}</b> ★` : ''}${file && file.size ? `<em>${esc(file.size)}</em>` : ''}</span>
    </a>`;
  }

  function genreChips() {
    const counts = new Map();
    games.forEach((g) => { if (g.genre) counts.set(g.genre, (counts.get(g.genre) || 0) + 1); });
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12)
      .map(([name]) => `<button class="sx-chip" type="button" data-q="${esc(name)}">${esc(name)}</button>`).join('');
  }

  function render() {
    if (!records) return;
    const q = input.value.trim();
    if (!q) {
      status.textContent = `${records.length} ports in the library`;
      body.innerHTML = `<div class="sx-empty"><p>Search every port by title, developer, genre, language, version, file size or description.</p><div class="sx-chips">${genreChips()}</div></div>`;
      return;
    }
    const { hits, rawTokens } = search(q);
    status.textContent = hits.length ? `${hits.length} result${hits.length === 1 ? '' : 's'} for “${q}”` : '';
    body.innerHTML = hits.length
      ? hits.slice(0, LIMIT).map((h) => resultHTML(h, rawTokens)).join('')
        + (hits.length > LIMIT ? `<p class="sx-empty">Showing the first ${LIMIT} of ${hits.length}. Keep typing to narrow the list.</p>` : '')
      : `<div class="sx-empty"><p>No ports match “${esc(q)}”.</p><p>Try fewer words or a different spelling.</p></div>`;
    body.scrollTop = 0;
  }

  async function open() {
    if (!overlay.hidden) {
      input.focus();
      return;
    }
    returnFocus = document.activeElement;
    overlay.hidden = false;
    document.body.classList.add('sx-open');
    document.querySelectorAll('body > :not(.sx)').forEach((el) => { el.inert = true; });
    input.focus();
    status.textContent = 'Loading ports…';
    try {
      await ensureIndex();
      status.textContent = '';
      render();
    } catch (err) {
      status.textContent = '';
      body.innerHTML = `<p class="sx-empty">${esc(err.message)}</p>`;
    }
  }

  function close() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    document.body.classList.remove('sx-open');
    document.querySelectorAll('body > :not(.sx)').forEach((el) => { el.inert = false; });
    (returnFocus && returnFocus.isConnected ? returnFocus : opener).focus();
  }

  opener.addEventListener('click', open);
  $('#sx-close', overlay).addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = body.querySelector('.sx-item');
    if (first) location.href = first.href;
  });
  body.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-q]');
    if (!chip) return;
    input.value = chip.dataset.q;
    render();
    input.focus();
  });
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...body.querySelectorAll('.sx-item, .sx-chip')];
    if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') (items[i + 1] || items[0]).focus();
    else if (i <= 0) input.focus();
    else items[i - 1].focus();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      open();
      return;
    }
    const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      open();
    }
  });
}

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or disabled */ }
  },
};
