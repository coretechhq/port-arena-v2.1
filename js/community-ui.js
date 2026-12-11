/* Shared community UI. User content is rendered as plain, escaped text. */
async function communityApi(path, body) {
  let res;
  try {
    res = await fetch(`api/${path}`, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.headers.get('content-type')?.includes('application/json')) throw new Error();
  } catch { throw new Error('The community server is unavailable. Please try again later.'); }
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Could not complete that request.');
  return result;
}
const cmDate = ms => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const cmNumber = value => new Intl.NumberFormat().format(value);
const memberUrl = member => `community.html?member=${encodeURIComponent(member.username)}`;
function avatarHTML(member) {
  return member.avatar ? `<img class="cm-avatar" src="${esc(member.avatar)}" alt="" loading="lazy">`
    : `<span class="cm-avatar" aria-hidden="true">${esc(member.displayName?.[0]?.toUpperCase() || '?')}</span>`;
}
function memberHTML(member) {
  return `<a class="cm-member" href="${memberUrl(member)}">${avatarHTML(member)}<span><strong>${esc(member.displayName)}</strong><br><span class="muted small">@${esc(member.username)}</span></span></a>`;
}
// Guests sign in and return to `next` (validated by the server); members without a username finish setup first.
function cmGate(account, next = '', label = 'Sign in') {
  const back = next ? `&next=${encodeURIComponent(next)}` : '';
  if (account.member) return `<a class="btn primary" href="community.html?view=edit${back}">Set up your profile</a>`;
  return `<a class="btn primary" href="community.html?view=signin${back}">${esc(label)}</a>`;
}
async function uploadImage(file, edge, limit) {
  if (!file || !file.size || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 9000000) {
    throw new Error('Choose a PNG, JPG or WebP image under 9 MB.');
  }
  let img;
  try { img = await createImageBitmap(file); } catch { throw new Error('Could not read that image.'); }
  try {
    if (img.width * img.height > 40000000) throw new Error('That image has too many pixels.');
    const canvas = document.createElement('canvas');
    let scale = Math.min(1, edge / Math.max(img.width, img.height));
    for (let i = 0; i < 5; i++, scale *= .73) {
      canvas.width = Math.max(1, Math.floor(img.width * scale));
      canvas.height = Math.max(1, Math.floor(img.height * scale));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/png').split(',')[1];
      if (encoded && encoded.length <= Math.floor(limit / 3) * 4) return encoded;
    }
    throw new Error('Could not resize that image. Try a smaller one.');
  } finally { img.close(); }
}
function bindCmForm(form, action) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const button = form.querySelector('[type=submit]');
    const status = form.querySelector('[role=status]');
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'Saving…';
    status.classList.remove('cm-error');
    try { await action(new FormData(form), status); }
    catch (error) { status.textContent = error.message; status.classList.add('cm-error'); }
    finally { button.disabled = false; }
  });
}
