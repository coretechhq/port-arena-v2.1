import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { checkPassword, googleAuth, hash, hashPassword, token } from './auth.mjs';
import { openDb, databasePath } from './db.mjs';
import { emulators, fail, genres, image, InputError, lines, links, text, titleKey, youtube } from './validation.mjs';

const DAY = 86400000;
const inventory = JSON.parse(readFileSync(new URL('../data/games.json', import.meta.url), 'utf8'));
const official = new Set(inventory.map(g => titleKey(g.title)));
// Where to return after sign-in: only community pages and game pages, never external URLs.
const nextPage = /^(?:community\.html(?:\?view=(?:publish|edit)(?:&kind=discussion)?)?|game\.html\?id=c-[a-f0-9-]{36})$/;
const pages = new Set(['/', '/index.html', '/game.html', '/community.html', '/privacy.html', '/pc.html']);
const types = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', png: 'image/png', jpg: 'image/jpeg' };
const assets = /^\/(?:index\.html|game\.html|community\.html|privacy\.html|pc\.html|css\/(?:style|community|pc)\.css|js\/(?:common|index|game|community|community-ui|community-post|pc)\.js|data\/(?:games|pc-ports)\.json|img\/pc\/[a-f0-9]{32}\.(?:png|jpg))$/;
const csp = frameAncestors => `default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors ${frameAncestors}; script-src 'self'; connect-src 'self' https://raw.githubusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: http: data: blob:; frame-src 'self' https://www.youtube-nocookie.com; form-action 'self'`;
const day = (time = Date.now()) => new Date(time).toISOString().slice(0, 10);
const memberView = row => ({ username: row.username, displayName: row.display_name, bio: row.bio,
  avatar: row.avatar ? `/media/${row.avatar}.png` : null, joined: row.joined });
const postSelect = `SELECT p.*, m.username, m.display_name, m.bio, m.avatar, m.joined,
    (SELECT count(*) FROM likes WHERE post=p.id) AS likes,
    (SELECT count(*) FROM comments c WHERE c.post=p.id AND c.hidden=0
      AND (c.parent IS NULL OR EXISTS(SELECT 1 FROM comments t WHERE t.id=c.parent AND t.hidden=0))) AS comments,
    (SELECT count(*) FROM ratings WHERE post=p.id) AS votes,
    (SELECT avg(value) FROM ratings WHERE post=p.id) AS rating
  FROM posts p JOIN members m ON m.id=p.member`;
function postView(row) {
  return { id: row.id, kind: row.kind, title: row.title, body: row.body, created: row.created, author: memberView(row),
    likes: row.likes, comments: row.comments, votes: row.votes, rating: row.rating || 0, ...JSON.parse(row.details || '{}') };
}

export function createApp({ origin = 'http://localhost:3000', path = databasePath(), clientId, clientSecret, googleRequest } = {}) {
  const parsed = new URL(origin);
  if (parsed.origin !== origin || (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)))) {
    throw new Error('PUBLIC_ORIGIN must be an HTTPS origin (HTTP is allowed on localhost only), without a trailing slash.');
  }
  const db = openDb(path);
  const query = sql => db.prepare(sql);
  const get = (sql, ...args) => query(sql).get(...args);
  const all = (sql, ...args) => query(sql).all(...args);
  const run = (sql, ...args) => query(sql).run(...args);
  const google = googleAuth({ origin, clientId, clientSecret, request: googleRequest });
  const suffix = parsed.protocol === 'https:' ? '; Secure' : '';
  const cookieName = key => `${suffix ? '__Host-' : ''}pa_${key}`;
  const cookie = (res, key, value, age) => res.appendHeader('Set-Cookie', `${cookieName(key)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${suffix}`);
  const readCookie = (req, key) => (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${cookieName(key)}=`))?.split('=')[1] || '';
  const savedNext = req => { try { const value = decodeURIComponent(readCookie(req, 'next')); return nextPage.test(value) ? value : ''; } catch { return ''; } };
  const validToken = value => /^[\w-]{43}$/.test(value);
  const count = (sql, ...args) => get(sql, ...args).n;
  const limits = new Map();
  let cleaned = 0;
  function limit(key, max, period = 60000) {
    const now = Date.now();
    let record = limits.get(key);
    if (!record || record.end <= now) { record = { n: 0, end: now + period }; limits.set(key, record); }
    if (++record.n > max) fail('Too many requests. Please try again later.', 429);
  }
  function cleanup(now) {
    if (now - cleaned < 60000) return;
    cleaned = now;
    for (const [key, record] of limits) if (record.end <= now) limits.delete(key);
    run('DELETE FROM oauth_flows WHERE expires<=?', now);
    run('DELETE FROM sessions WHERE expires<=?', now);
    run('DELETE FROM browser_visits WHERE day<?', day(now - 30 * DAY));
  }
  // Creates the session for a verified identity and returns where the browser goes next.
  function startSession(req, res, id, now) {
    const raw = token();
    const previous = readCookie(req, 'session');
    if (validToken(previous)) run('DELETE FROM sessions WHERE token=?', hash(previous));
    run('INSERT INTO sessions VALUES (?,?,?)', hash(raw), id, now + 14 * DAY);
    cookie(res, 'session', raw, 1209600);
    cookie(res, 'next', '', 0);
  }
  function openSession(req, res, sub, next, now) {
    const user = transaction(() => {
      const saved = get(`INSERT INTO members (google_sub,joined,active) VALUES (?,?,?)
        ON CONFLICT(google_sub) DO UPDATE SET active=excluded.active RETURNING id, username`, sub, now, now);
      startSession(req, res, saved.id, now);
      return saved;
    });
    // New accounts without a username finish profile setup first, then return to their action.
    if (!user.username) return `/community.html?view=edit${next ? `&next=${encodeURIComponent(next)}` : ''}`;
    return `/${next || 'community.html'}`;
  }
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = work(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  const usernameOf = value => {
    const username = text(value, 'Username', 24, 3).toLowerCase();
    if (!/^[a-z0-9][a-z0-9_]{2,23}$/.test(username)) fail('Use 3–24 letters, numbers or underscores; start with a letter or number.');
    if (['admin','moderator','portarena','support','official','system','staff'].includes(username)) fail('That username is reserved.', 409);
    return username;
  };
  const emailOf = value => {
    const email = text(value, 'Email', 254, 5).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('Enter a valid email address.');
    return email;
  };
  const passwordOf = value => {
    if (typeof value !== 'string' || value.length < 8 || value.length > 200) fail('Password must be 8–200 characters.');
    return value;
  };
  function media(data, post, member) {
    const id = randomUUID();
    run('INSERT INTO media VALUES (?,?,?,?)', id, post, member, data);
    return id;
  }
  const mediaUrl = id => `/media/${id}.png`;
  const recentPosts = (where, order, lim, ...args) => all(`${postSelect} WHERE p.hidden=0 ${where} ORDER BY ${order}, p.created DESC, p.id DESC LIMIT ${lim}`, ...args).map(postView);
  async function readBody(req, max = 32000) {
    if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) fail('Expected JSON.', 415);
    const parts = [];
    let size = 0;
    if (Number(req.headers['content-length']) > max) { req.resume(); fail('Upload is too large.', 413); }
    for await (const part of req.iterator({ destroyOnReturn: false })) {
      size += part.length;
      if (size > max) { req.resume(); fail('Upload is too large.', 413); }
      parts.push(part);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { fail('Malformed JSON.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Expected a JSON object.');
    return body;
  }
  const server = createServer(async (req, res) => {
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': types.json }); res.end(JSON.stringify(data)); };
    const redirect = location => { res.writeHead(303, { Location: location }); res.end(); };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', csp("'none'"));
    try {
      const url = new URL(req.url, origin);
      if (url.origin !== origin) fail('Not found.', 404);
      const { pathname: route, searchParams: params } = url;
      const now = Date.now();
      cleanup(now);
      if (route.startsWith('/auth/')) res.setHeader('Referrer-Policy', 'no-referrer');
      if (req.method === 'GET' && route === '/auth/google') {
        limit(`oauth:${req.socket.remoteAddress}`, 60);
        const state = token(), verifier = token(), nonce = token();
        const browser = readCookie(req, 'oauth');
        const next = nextPage.test(params.get('next') || '') ? params.get('next') : '';
        cookie(res, 'next', encodeURIComponent(next), next ? 600 : 0);
        const target = google.start({ state, verifier, nonce });
        if (validToken(browser)) run('DELETE FROM oauth_flows WHERE browser=?', hash(browser));
        const fresh = token();
        run('INSERT INTO oauth_flows VALUES (?,?,?,?,?)', hash(fresh), state, nonce, verifier, now + 10 * 60000);
        cookie(res, 'oauth', fresh, 600);
        return redirect(target);
      }
      if (req.method === 'GET' && route === '/auth/google/callback') {
        limit(`callback:${req.socket.remoteAddress}`, 60);
        const browser = readCookie(req, 'oauth'), state = params.get('state'), code = params.get('code');
        const flow = validToken(browser) && get('SELECT * FROM oauth_flows WHERE browser=? AND expires>?', hash(browser), now);
        if (!flow || !state || !validToken(state) || !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state))) return redirect('/community.html?auth=failed');
        run('DELETE FROM oauth_flows WHERE browser=?', hash(browser));
        cookie(res, 'oauth', '', 0);
        if (!code || code.length > 2048 || params.has('error')) return redirect('/community.html?auth=cancelled');
        try {
          return redirect(openSession(req, res, await google.finish(code, flow), savedNext(req), now));
        } catch { return redirect('/community.html?auth=failed'); }
      }
      if (route.startsWith('/api/')) {
        const raw = readCookie(req, 'session');
        const user = validToken(raw) ? get(`SELECT m.* FROM sessions s JOIN members m ON m.id=s.member
          WHERE s.token=? AND s.expires>?`, hash(raw), now) : null;
        if (req.method === 'POST' && route === '/api/register') {
          if (req.headers.origin !== origin) fail('Request origin is not allowed.', 403);
          limit(`register:${req.socket.remoteAddress}`, 20, DAY);
          const body = await readBody(req, 4000);
          const username = usernameOf(body.username), email = emailOf(body.email), password = passwordOf(body.password);
          const stored = await hashPassword(password);
          const member = transaction(() => {
            if (get('SELECT 1 FROM accounts WHERE email=?', email)) fail('An account with that email already exists. Sign in instead.', 409);
            if (get('SELECT 1 FROM members WHERE username=?', username)) fail('That username is already taken.', 409);
            const saved = get('INSERT INTO members (google_sub,username,display_name,joined,active) VALUES (?,?,?,?,?) RETURNING *', `local:${randomUUID()}`, username, username, now, now);
            run('INSERT INTO accounts VALUES (?,?,?)', saved.id, email, stored);
            startSession(req, res, saved.id, now);
            return saved;
          });
          return send(201, { member: memberView(member) });
        }
        if (req.method === 'POST' && route === '/api/login') {
          if (req.headers.origin !== origin) fail('Request origin is not allowed.', 403);
          limit(`login:${req.socket.remoteAddress}`, 20, 600000);
          const body = await readBody(req, 4000);
          const login = typeof body.login === 'string' ? body.login.trim().toLowerCase() : '';
          const password = typeof body.password === 'string' ? body.password : '';
          if (!login || login.length > 254) fail('Enter your email or username.');
          // An email must match a registered account; usernames work too.
          const row = login.includes('@')
            ? get('SELECT m.*, a.password FROM accounts a JOIN members m ON m.id=a.member WHERE a.email=?', login)
            : get('SELECT m.*, a.password FROM members m JOIN accounts a ON a.member=m.id WHERE m.username=?', login);
          if (!row) fail('No account found with that email or username. Create an account first.', 404);
          if (!await checkPassword(password, row.password)) fail('Wrong password.', 401);
          transaction(() => startSession(req, res, row.id, now));
          return send(200, { member: memberView(row) });
        }
        if (req.method !== 'GET') {
          if (req.headers.origin !== origin) fail('Request origin is not allowed.', 403);
          if (req.method !== 'POST') fail('Method not allowed.', 405);
          if (!user) fail('Sign in to continue.', 401);
          limit(`write:${user.id}`, 40);
        }
        if (req.method === 'GET' && route === '/api/me') {
          if (user && user.active < now - 600000) run('UPDATE members SET active=? WHERE id=?', now, user.id);
          return send(200, { google: google.ready, member: user ? memberView(user) : null });
        }
        if (req.method === 'POST' && route === '/api/logout') {
          run('DELETE FROM sessions WHERE token=?', hash(raw));
          cookie(res, 'session', '', 0);
          return send(200, { ok: true });
        }
        if (req.method === 'POST' && route === '/api/profile') {
          const body = await readBody(req, 400000);
          const username = usernameOf(body.username);
          const name = text(body.displayName, 'Display name', 50, 1), bio = text(body.bio, 'Biography', 480);
          const picture = body.avatar ? image(body.avatar, 'Profile picture', 256, 260000) : null;
          const member = transaction(() => {
            if (get('SELECT 1 FROM members WHERE username=? AND id<>?', username, user.id)) fail('That username is already taken.', 409);
            const current = get('SELECT avatar FROM members WHERE id=?', user.id).avatar;
            const avatar = picture ? media(picture, null, user.id) : body.removeAvatar === true ? null : current;
            const saved = get('UPDATE members SET username=?, display_name=?, bio=?, avatar=?, active=? WHERE id=? RETURNING *', username, name, bio, avatar, now, user.id);
            if (current && avatar !== current) run('DELETE FROM media WHERE id=? AND member=?', current, user.id);
            return saved;
          });
          return send(200, { member: memberView(member) });
        }
        if (req.method === 'POST' && !user.username) fail('Choose a username before posting or interacting.', 403);
        if (req.method === 'GET' && route === '/api/catalog') {
          return send(200, all(`${postSelect} WHERE p.hidden=0 AND p.kind='port' ORDER BY p.created DESC`).map(postView));
        }
        if (req.method === 'GET' && route === '/api/community') {
          return send(200, {
            latest: recentPosts("AND p.kind='port'", 'p.created DESC', 12),
            popular: recentPosts("AND p.kind='port' AND (likes+comments)>0", '(likes+comments) DESC', 12),
            rated: recentPosts("AND p.kind='port' AND votes>0", '((rating*votes+3.5*5)/(votes+5)) DESC', 12),
            discussions: recentPosts("AND p.kind='discussion'", 'p.created DESC', 12),
            active: all('SELECT * FROM members WHERE username IS NOT NULL AND active>=? ORDER BY active DESC LIMIT 6', now - 7 * DAY).map(memberView),
            topMembers: all(`SELECT m.*, count(p.id) n FROM posts p JOIN members m ON m.id=p.member
              WHERE p.hidden=0 GROUP BY m.id ORDER BY n DESC, m.id LIMIT 5`).map(r => ({ ...memberView(r), posts: r.n })),
            stats: {
              accounts: count('SELECT count(*) n FROM members WHERE username IS NOT NULL'),
              posters: count("SELECT count(DISTINCT member) n FROM posts WHERE kind='port' AND hidden=0"),
              active: count('SELECT count(*) n FROM members WHERE username IS NOT NULL AND active>=?', now - 7 * DAY),
              submissions: count("SELECT count(*) n FROM posts WHERE kind='port' AND hidden=0"),
            },
          });
        }
        if (req.method === 'GET' && route === '/api/members') {
          const q = text(params.get('q'), 'Search', 50).replace(/[\\%_]/g, '\\$&');
          const page = Math.min(100000, Math.max(0, Number.parseInt(params.get('page'), 10) || 0));
          const records = all(`SELECT * FROM members WHERE username IS NOT NULL AND
            (username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\') ORDER BY active DESC,id DESC LIMIT 25 OFFSET ?`, `%${q}%`, `%${q}%`, page * 24);
          return send(200, { members: records.slice(0, 24).map(memberView), more: records.length > 24 });
        }
        const profile = /^\/api\/members\/([a-z0-9_]{3,24})$/.exec(route);
        if (req.method === 'GET' && profile) {
          const member = get('SELECT * FROM members WHERE username=?', profile[1]);
          if (!member) fail('Member not found.', 404);
          return send(200, { member: memberView(member),
            posts: count('SELECT count(*) n FROM posts WHERE member=? AND hidden=0', member.id),
            likes: count('SELECT count(*) n FROM likes l JOIN posts p ON p.id=l.post WHERE p.member=? AND p.hidden=0', member.id),
            latest: recentPosts('AND p.member=?', 'p.created DESC', 12, member.id) });
        }
        if (req.method === 'POST' && route === '/api/posts') {
          limit(`publish:${user.id}`, 8, DAY);
          const body = await readBody(req, 14000000);
          const kind = body.kind;
          if (!['port','discussion'].includes(kind)) fail('Choose a post type.');
          const title = text(body.title, 'Title', 110, 2), description = text(body.body, 'Description', 6000, 3);
          const id = `c-${randomUUID()}`;
          let details = null, key = null, cover = null, screenshots = [];
          if (kind === 'port') {
            key = titleKey(title);
            if (!key) fail('Title must include a letter or number.');
            if (!['Port','Mod'].includes(body.category)) fail('Choose Port or Mod.');
            const mod = body.category === 'Mod';
            // Mods may share a game's title; they are keyed separately from ports.
            key = mod ? `mod:${key}` : key;
            if ((!mod && official.has(key)) || get('SELECT 1 FROM posts WHERE title_key=?', key)) fail(mod ? 'This mod is already in the directory or has a submission under review.' : 'This game is already in the directory or has a submission under review.', 409);
            // Ports are always free; the emulator is either a listed emulator or 'none' (a native port).
            const native = body.emulator === 'none';
            if (!native && !emulators.includes(body.emulator)) fail('Choose an emulator from the list, or Not an emulator.');
            const platform = text(body.platform, 'Platform compatibility', 200);
            if (native && platform.length < 2) fail('Platform compatibility is required for native ports, for example Android 13 or later.');
            if (!genres.includes(body.genre)) fail('Choose a genre from the list.');
            details = { category: body.category, price: 'Free', version: text(body.version, 'Version', 60, 1), platform,
              emulator: native ? '' : body.emulator, genre: body.genre, notes: text(body.notes, 'Additional information', 3000),
              downloads: links(body.downloads), videos: lines(body.videos, 'YouTube links', 5, youtube) };
            if (!Array.isArray(body.screenshots) || body.screenshots.length > 5) fail('Choose up to 5 screenshots.');
            cover = image(body.cover, 'Cover image', 1280, 1500000);
            screenshots = body.screenshots.map(s => image(s, 'Screenshot', 1280, 1500000));
          }
          transaction(() => {
            run('INSERT INTO posts(id,member,kind,title,title_key,body,created) VALUES (?,?,?,?,?,?,?)', id, user.id, kind, title, key, description, now);
            if (details) {
              details.cover = mediaUrl(media(cover, id, null));
              details.screenshots = screenshots.map(data => mediaUrl(media(data, id, null)));
              run('UPDATE posts SET details=? WHERE id=?', JSON.stringify(details), id);
            }
            run('UPDATE members SET active=? WHERE id=?', now, user.id);
          });
          return send(201, { id });
        }
        const postPath = /^\/api\/posts\/(c-[a-f0-9-]{36})(?:\/(like|rate|comment|report))?$/.exec(route);
        if (postPath) {
          const [, id, operation] = postPath;
          let row = get(`${postSelect} WHERE p.id=? AND p.hidden=0`, id);
          if (!row) fail('Post not found or unavailable.', 404);
          if (req.method === 'GET' && !operation) {
            const page = Math.min(100000, Math.max(0, Number.parseInt(params.get('page'), 10) || 0));
            const items = all(`SELECT c.id, c.body, c.created, c.parent, m.username,m.display_name,m.avatar
              FROM comments c JOIN members m ON m.id=c.member WHERE c.post=? AND c.hidden=0
              AND (c.parent IS NULL OR EXISTS(SELECT 1 FROM comments t WHERE t.id=c.parent AND t.hidden=0))
              ORDER BY coalesce(c.parent,c.id) DESC,c.id ASC LIMIT 51 OFFSET ?`, id, page * 50);
            return send(200, { post: postView(row), comments: items.slice(0, 50).map(c => ({
              id: c.id, body: c.body, created: c.created, parent: c.parent, author: memberView(c),
            })), more: items.length > 50, liked: user ? Boolean(get('SELECT 1 FROM likes WHERE post=? AND member=?', id, user.id)) : false,
            rating: user ? get('SELECT value FROM ratings WHERE post=? AND member=?', id, user.id)?.value || 0 : 0 });
          }
          if (req.method === 'POST' && operation) {
            const body = await readBody(req);
            row = get('SELECT kind FROM posts WHERE id=? AND hidden=0', id);
            if (!row) fail('Post not found or unavailable.', 404);
            if (operation === 'like') {
              if (typeof body.active !== 'boolean') fail('Invalid like.');
              if (body.active) run('INSERT OR IGNORE INTO likes VALUES (?,?)', id, user.id);
              else run('DELETE FROM likes WHERE post=? AND member=?', id, user.id);
            } else if (operation === 'rate') {
              if (row.kind !== 'port' || !Number.isInteger(body.rating) || body.rating < 0 || body.rating > 5) fail('Choose a rating from 1 to 5.');
              if (body.rating) run(`INSERT INTO ratings VALUES (?,?,?) ON CONFLICT(post,member) DO UPDATE SET value=excluded.value`, id, user.id, body.rating);
              else run('DELETE FROM ratings WHERE post=? AND member=?', id, user.id);
            } else if (operation === 'comment') {
              limit(`comment:${user.id}`, 15, 600000);
              const parent = body.parent ?? null;
              if (parent !== null && (!Number.isSafeInteger(parent) || !get('SELECT 1 FROM comments WHERE id=? AND post=? AND hidden=0 AND parent IS NULL', parent, id))) fail('This comment cannot be replied to.');
              const saved = get('INSERT INTO comments(post,member,parent,body,created) VALUES (?,?,?,?,?) RETURNING id,body,created,parent', id, user.id, parent, text(body.body, 'Comment', 2000, 2), now);
              const author = memberView(get('UPDATE members SET active=? WHERE id=? RETURNING *', now, user.id));
              return send(201, { comment: { ...saved, author } });
            } else {
              limit(`report:${user.id}`, 15, DAY);
              const comment = body.comment ?? null;
              if (comment !== null && (!Number.isSafeInteger(comment) || !get(`SELECT 1 FROM comments c WHERE id=? AND post=? AND hidden=0
                AND (c.parent IS NULL OR EXISTS(SELECT 1 FROM comments t WHERE t.id=c.parent AND t.hidden=0))`, comment, id))) fail('Comment not found.', 404);
              if (!['Malicious link or file','Spam or duplicate','Harassment or inappropriate content','Other'].includes(body.reason)) fail('Choose a reason.');
              run('INSERT OR IGNORE INTO reports(member,post,comment,reason,created) VALUES (?,?,?,?,?)', user.id, id, comment, body.reason, now);
            }
            if (operation !== 'report') run('UPDATE members SET active=? WHERE id=?', now, user.id);
            return send(200, { ok: true });
          }
        }
        fail('Not found.', 404);
      }
      if (!['GET','HEAD'].includes(req.method)) fail('Method not allowed.', 405);
      const file = /^\/media\/([a-f0-9-]{36})\.png$/.exec(route);
      if (file) {
        const item = get(`SELECT data FROM media m LEFT JOIN posts p ON p.id=m.post LEFT JOIN members u ON u.id=m.member
          WHERE m.id=? AND (p.hidden=0 OR u.avatar=m.id)`, file[1]);
        if (!item) fail('Image not found.', 404);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': item.data.byteLength });
        return res.end(req.method === 'HEAD' ? undefined : item.data);
      }
      const asset = route === '/' ? '/index.html' : route;
      if (!assets.test(asset)) fail('Not found.', 404);
      if (req.method === 'GET' && pages.has(route) && req.headers['sec-gpc'] !== '1' && req.headers.dnt !== '1' && !/prefetch/i.test(`${req.headers.purpose} ${req.headers['sec-purpose']}`)) {
        let visitor = readCookie(req, 'visitor');
        if (!validToken(visitor)) { visitor = token(); cookie(res, 'visitor', visitor, 30 * 86400); }
        run('INSERT OR IGNORE INTO browser_visits VALUES (?,?)', day(now), hash(visitor));
        run('INSERT INTO pageviews VALUES (?,1) ON CONFLICT(day) DO UPDATE SET total=total+1', day(now));
      }
      const data = readFileSync(new URL(`..${asset}`, import.meta.url));
      res.writeHead(200, { 'Content-Type': types[asset.split('.').at(-1)], 'Content-Length': data.length });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (error instanceof InputError) return send(error.status, { error: error.message });
      // Do not log incoming URLs, request bodies or account identifiers.
      console.error('Unhandled request failure:', error.code || error.name);
      return send(500, { error: 'Something went wrong. Please try again.' });
    }
  });
  server.requestTimeout = 30000;
  server.on('close', () => db.close());
  return server;
}
