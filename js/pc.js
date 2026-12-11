/* PC page: lists PC ports, recompiles, source ports and recreations from data/pc-ports.json,
   with a product page per port (#port=<id>). README text is fetched from GitHub and shown as plain text. */

(async function () {
  const PAGE_SIZE = 30;
  const KIND_ORDER = ['All', 'Port', 'Recomp', 'Source port', 'Recreation'];
  const state = { kind: 'All', platform: 'All', sort: 'newest', shown: PAGE_SIZE, easy: false };
  const readmeCache = new Map();

  const res = await fetch('data/pc-ports.json');
  if (!res.ok) throw new Error(`Could not load PC ports (HTTP ${res.status})`);
  const ports = await res.json();
  const byId = new Map(ports.map((p) => [p.id, p]));

  renderHero();
  renderKinds();
  renderPlatforms();
  renderEasy();
  route();

  $('#pc-kinds').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-kind]');
    if (!tab) return;
    state.kind = tab.dataset.kind;
    markActive();
    reset();
  });
  $('#pc-platform').addEventListener('change', (e) => { state.platform = e.target.value; reset(); });
  $('#pc-sort').addEventListener('change', (e) => { state.sort = e.target.value; reset(); });
  $('#pc-easy').addEventListener('click', () => {
    state.easy = !state.easy;
    $('#pc-easy').setAttribute('aria-pressed', String(state.easy));
    reset();
  });
  $('#pc-more').addEventListener('click', () => { state.shown += PAGE_SIZE; renderList(); });
  window.addEventListener('hashchange', route);

  function currentPort() {
    const m = /^#port=(.+)$/.exec(location.hash);
    return m ? byId.get(decodeURIComponent(m[1])) || null : null;
  }

  function route() {
    const port = currentPort();
    document.body.classList.toggle('pc-detail-open', Boolean(port));
    if (port) {
      renderDetail(port);
      window.scrollTo(0, 0);
    } else {
      $('#pc-detail').hidden = true;
      $('#pc-detail').innerHTML = '';
      $('#pc-browse').hidden = false;
      renderList();
    }
  }

  function reset() {
    state.shown = PAGE_SIZE;
    renderList();
  }

  // Newest first: entries with a release date, latest first; undated entries last.
  function newestFirst(list) {
    return list.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title));
  }

  function renderHero() {
    const list = newestFirst(ports);
    const p = list.find((x) => x.cover && x.download) || list.find((x) => x.cover) || list[0];
    if (!p) return;
    $('#pc-hero').innerHTML = `
      ${p.cover ? `<div class="pc-hero-bg"><img src="${esc(p.cover)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>` : ''}
      <div class="pc-hero-text">
        <span class="eyebrow">Newest on PortArena PC</span>
        <h1>${esc(p.title)}</h1>
        <p class="pc-hero-sub">${p.game ? `Original game: ${esc(p.game)}` : 'PC ports, recomps and source ports'}${p.kind ? ` · ${esc(p.kind)}` : ''}${p.version ? ` · ${esc(p.version)}` : ''}</p>
        <div class="pc-actions">
          <a class="btn primary big" href="${detailHref(p)}">View details</a>
          ${p.download ? `<a class="btn ghost big" href="${esc(p.download)}" rel="noopener" target="_blank">Download</a>` : ''}
        </div>
      </div>`;
  }

  function renderKinds() {
    const counts = new Map();
    ports.forEach((p) => counts.set(p.kind, (counts.get(p.kind) || 0) + 1));
    $('#pc-kinds').innerHTML = KIND_ORDER.map((k) => {
      const n = k === 'All' ? ports.length : counts.get(k) || 0;
      return `<button class="pc-tab" type="button" data-kind="${esc(k)}">${esc(k)} <small>${n}</small></button>`;
    }).join('');
    markActive();
  }

  function markActive() {
    document.querySelectorAll('[data-kind]').forEach((tab) => {
      tab.setAttribute('aria-pressed', String(tab.dataset.kind === state.kind));
    });
  }

  function renderPlatforms() {
    const set = new Set();
    ports.forEach((p) => p.platforms.forEach((v) => set.add(v)));
    const list = [...set].sort();
    $('#pc-platform').innerHTML = ['All', ...list]
      .map((v) => `<option value="${esc(v)}">${v === 'All' ? 'All platforms' : esc(v)}</option>`)
      .join('');
    $('#pc-platform').value = state.platform;
  }

  function renderEasy() {
    const count = ports.filter((p) => p.easySetup).length;
    const btn = $('#pc-easy');
    btn.hidden = count === 0;
    btn.querySelector('small').textContent = `(${count})`;
  }

  function filtered() {
    let list = ports.filter((p) => (state.kind === 'All' || p.kind === state.kind)
      && (state.platform === 'All' || p.platforms.includes(state.platform))
      && (!state.easy || p.easySetup));
    if (state.sort === 'name') list = list.slice().sort((a, b) => a.title.localeCompare(b.title));
    else if (state.sort === 'game') list = list.slice().sort((a, b) => (a.game || '\uffff').localeCompare(b.game || '\uffff') || a.title.localeCompare(b.title));
    else list = newestFirst(list);
    return list;
  }

  function renderList() {
    const list = filtered();
    $('#pc-count').textContent = `(${list.length})`;
    const shown = list.slice(0, state.shown);
    $('#pc-list').innerHTML = shown.length
      ? shown.map((p) => tile(p)).join('')
      : '<div class="empty">No PC ports match these filters.</div>';
    $('#pc-more').parentElement.hidden = shown.length >= list.length;
  }

  function tile(p) {
    return `<a class="pc-tile" href="${detailHref(p)}">
      ${art(p)}
      <span class="pc-tile-body">
        <span class="pc-tile-kind">${esc(p.kind)}${p.easySetup ? ' · Easy setup' : ''}</span>
        <span class="pc-tile-title">${esc(p.title)}</span>
        <span class="pc-tile-sub">${p.game ? `Original game: ${esc(p.game)}` : 'Original game not listed'}</span>
      </span>
    </a>`;
  }

  function renderDetail(p) {
    $('#pc-browse').hidden = true;
    const box = $('#pc-detail');
    box.hidden = false;
    box.innerHTML = `<a class="pc-back" href="pc.html">← All PC ports</a>
      <article class="pc-detail">
        <header class="pc-detail-hero${p.cover ? '' : ' pc-detail-hero-plain'}">
          ${p.cover ? `<div class="pc-hero-bg"><img src="${esc(p.cover)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer"></div>` : ''}
          <div class="pc-hero-text">
            <div class="pc-tags"><span class="pc-kind">${esc(p.kind)}</span>${p.easySetup ? '<span class="pc-easy-tag">Easy setup</span>' : ''}</div>
            <h1>${esc(p.title)}</h1>
            <p class="pc-hero-sub">${p.game ? `Original game: ${esc(p.game)}` : 'Original game not listed'}${p.developer ? ` · By ${esc(p.developer)}` : ''}</p>
            <div class="pc-actions">${actions(p)}</div>
          </div>
        </header>
        <div class="pc-detail-body">
          <section class="pc-readme" aria-labelledby="pc-readme-title">
            <h2 id="pc-readme-title">About</h2>
            <div id="pc-readme-body" class="pc-readme-body"><p class="muted">Loading README…</p></div>
          </section>
          <aside class="pc-facts-panel" aria-label="Details">
            <h2>Details</h2>
            <dl class="pc-facts">
              <dt>Platforms</dt><dd>${p.platforms.length ? p.platforms.map(esc).join(' · ') : 'Not listed'}</dd>
              <dt>Version</dt><dd>${p.version ? esc(p.version) : 'Not listed'}</dd>
              <dt>Release date</dt><dd>${p.date ? esc(formatDate(p.date)) : 'Not listed'}</dd>
              <dt>Setup</dt><dd>${p.easySetup ? 'Supports Easy Setup in RecompLauncher: point it at the folder with your original game files.' : 'Not listed as Easy Setup. Follow the project’s README.'}</dd>
            </dl>
          </aside>
        </div>
      </article>`;
    loadReadme(p);
  }

  async function loadReadme(p) {
    const repo = githubRepo(p.source);
    if (!repo) {
      $('#pc-readme-body').innerHTML = '<p class="muted">No GitHub README for this entry. See the source link above.</p>';
      return;
    }
    try {
      if (!readmeCache.has(repo)) {
        const r = await fetch(`https://raw.githubusercontent.com/${repo}/HEAD/README.md`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        readmeCache.set(repo, await r.text());
      }
      // Ignore the response if the reader has already moved to another port.
      if (currentPort() !== p) return;
      $('#pc-readme-body').innerHTML = markdownToHTML(readmeCache.get(repo));
    } catch {
      if (currentPort() !== p) return;
      $('#pc-readme-body').innerHTML = '<p class="muted">The README could not be loaded. See the source link above.</p>';
    }
  }

  // Reduced Markdown: headings, paragraphs, lists, fenced code, bold, inline code and links.
  // Every piece of text is escaped first, so README HTML is never inserted as markup.
  function markdownToHTML(md) {
    const out = [];
    let list = null, para = [], code = null;
    const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
    const flushList = () => { if (list) { out.push(`<ul>${list.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`); list = null; } };
    for (const raw of String(md).replace(/\r/g, '').split('\n')) {
      if (/^```/.test(raw)) {
        if (code) { out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); code = null; }
        else { flushPara(); flushList(); code = []; }
        continue;
      }
      if (code) { code.push(raw); continue; }
      if (!raw.trim()) { flushPara(); flushList(); continue; }
      const h = /^(#{1,4})\s+(.*)$/.exec(raw.trim());
      const li = /^\s*[-*]\s+(.*)$/.exec(raw);
      if (h) { flushPara(); flushList(); const level = Math.min(h[1].length + 2, 4); out.push(`<h${level}>${inline(h[2])}</h${level}>`); continue; }
      if (li) { flushPara(); (list = list || []).push(li[1]); continue; }
      flushList();
      para.push(raw.trim());
    }
    flushPara(); flushList();
    if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
    return out.join('') || '<p class="muted">The README is empty.</p>';
  }

  function inline(text) {
    const codes = [];
    // Protect inline code first so its contents are not formatted.
    let s = String(text).replace(/`([^`]+)`/g, (_, c) => { codes.push(`<code>${esc(c)}</code>`); return `\u0000${codes.length - 1}\u0000`; });
    s = esc(s)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" rel="noopener noreferrer" target="_blank">${t}</a>`)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
  }

  function githubRepo(source) {
    const m = /^https:\/\/github\.com\/([^/]+\/[^/#?]+)/.exec(source || '');
    return m ? m[1].replace(/\.git$/, '') : '';
  }

  function detailHref(p) {
    return `pc.html#port=${encodeURIComponent(p.id)}`;
  }

  // Cover art for tiles and the hero. Without a cover, show the first letter of the title.
  function art(p) {
    return p.cover
      ? `<span class="pc-tile-art"><img src="${esc(p.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>`
      : `<span class="pc-tile-art pc-noart" aria-hidden="true">${esc(p.title.charAt(0))}</span>`;
  }

  // Download first (primary), then source. Only links that exist for this entry are shown.
  function actions(p) {
    const out = [];
    if (p.download) out.push(`<a class="btn primary big" href="${esc(p.download)}" rel="noopener" target="_blank">Download</a>`);
    if (p.source) out.push(`<a class="btn ghost big" href="${esc(p.source)}" rel="noopener" target="_blank">Source</a>`);
    return out.join('');
  }

  // "2026-10-15" -> "15.10.2026", matching the catalog's date format.
  function formatDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
  }
})();
