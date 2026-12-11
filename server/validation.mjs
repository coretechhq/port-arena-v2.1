import { isIP } from 'node:net';
import { crc32, inflateSync } from 'node:zlib';

export class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export const fail = (message, status) => { throw new InputError(message, status); };

// Fixed choices for community port posts. Clients offer the same lists.
export const genres = ['Action','Action RPG','Adventure','Arcade','Casual','Fighting','Horror','Platformer','Puzzle','Racing','Role Playing','Shooter','Simulation','Sports','Strategy','Other'];
export const emulators = ['PPSSPP','Dolphin','DuckStation','PCSX2','melonDS','Lime3DS','Winlator','Other emulator'];
export function text(value, label, max, min = 0) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length < min || result.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(result)) {
    fail(`${label} must be ${min ? `${min}–` : 'at most '}${max} characters.`);
  }
  return result;
}
export function titleKey(title) {
  return title.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}
export function lines(value, label, max, check, required = false) {
  const list = text(value, label, 10000, required ? 1 : 0).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (list.length > max) fail(`${label}: use at most ${max} links.`);
  return [...new Set(list.map(check))];
}
// One download per line: "https://…" or "Label | https://…". Duplicate URLs are merged.
export function links(value) {
  const list = text(value, 'Download links', 10000, 1).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (list.length > 10) fail('Download links: use at most 10 links.');
  const seen = new Map();
  for (const line of list) {
    const bar = line.indexOf('|');
    const label = bar === -1 ? '' : text(line.slice(0, bar), 'Download label', 40, 1);
    const url = external(bar === -1 ? line : line.slice(bar + 1).trim());
    if (!seen.has(url)) seen.set(url, label);
  }
  return [...seen].map(([url, label]) => ({ label, url }));
}
export function external(value) {
  let url;
  try { url = new URL(value); } catch { fail('Enter a valid HTTPS link.'); }
  const host = url.hostname.replace(/\.$|^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || value.length > 2048 ||
      !host.includes('.') || isIP(host) || /(?:^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(host)) {
    fail('Use a public HTTPS address without credentials, a custom port or an IP address.');
  }
  return url.href;
}
export function youtube(value) {
  const url = new URL(external(value));
  const segments = url.pathname.split('/').slice(1);
  const id = url.hostname === 'youtu.be' && segments.length === 1 ? segments[0]
    : ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)
      ? url.pathname === '/watch' ? url.searchParams.get('v')
        : segments.length === 2 && ['embed', 'shorts', 'live'].includes(segments[0]) ? segments[1] : '' : '';
  if (!id || !/^[\w-]{11}$/.test(id)) fail('Enter a YouTube video link (not a playlist or channel).');
  return id;
}

// Accept only the 8-bit, non-interlaced RGB/RGBA PNGs produced by the upload UI.
// Bound both compressed input and inflated pixel data; strip ancillary metadata.
export function image(value, label, maxEdge, maxBytes) {
  if (typeof value !== 'string' || value.length > 4 * Math.ceil(maxBytes / 3) || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    fail(`${label} is missing or too large.`);
  }
  const input = Buffer.from(value, 'base64');
  const bad = () => fail(`${label} is not a supported PNG image.`);
  if (input.length > maxBytes || input.length < 45 || input.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') bad();
  const chunks = [input.subarray(0, 8)];
  const pixels = [];
  let offset = 8, width = 0, height = 0, channels = 0, ended = false, dataEnded = false;
  while (offset + 12 <= input.length) {
    const size = input.readUInt32BE(offset);
    const end = offset + size + 12;
    if (end > input.length) bad();
    const type = input.toString('latin1', offset + 4, offset + 8);
    const data = input.subarray(offset + 8, end - 4);
    if (!/^[a-zA-Z]{4}$/.test(type) || crc32(input.subarray(offset + 4, end - 4)) !== input.readUInt32BE(end - 4)) bad();
    if (offset === 8 && type !== 'IHDR') bad();
    if (pixels.length && type !== 'IDAT') dataEnded = true;
    if (type === 'IHDR') {
      if (offset !== 8 || size !== 13) bad();
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      channels = data[9] === 2 ? 3 : data[9] === 6 ? 4 : 0;
      if (!width || !height || width > maxEdge || height > maxEdge || !channels || data[8] !== 8 || data[10] || data[11] || data[12]) bad();
    } else if (type === 'IDAT') {
      if (dataEnded) bad();
      pixels.push(data);
    } else if (type === 'IEND') {
      if (size || end !== input.length || !pixels.length) bad();
      ended = true;
    } else if (type[0] === type[0].toUpperCase()) bad();
    if (['IHDR', 'IDAT', 'IEND'].includes(type)) chunks.push(input.subarray(offset, end));
    offset = end;
  }
  if (!ended) bad();
  const row = width * channels + 1;
  let raw;
  try { raw = inflateSync(Buffer.concat(pixels), { maxOutputLength: row * height }); } catch { bad(); }
  if (raw.length !== row * height) bad();
  for (let i = 0; i < raw.length; i += row) if (raw[i] > 4) bad();
  return Buffer.concat(chunks);
}
