// The share card: a portrait of your ball in the city, with how you did and the oddest things on it.
const $ = (id) => document.getElementById(id), W = 1080, H = 1350, PHOTO = 810;
const INK = '#1f2a44', PAPER = '#fff6e6', RED = '#d8303a', SUN = '#ffd24a';
export const photo = { w: W, h: PHOTO };
// The best things to show off, oddest first.
const ODD = ['Forgotten General', 'Leather Jacket Figurine', 'Surgical Robot', 'Painted Sea Lion', 'Sea Lion', 'Hot Air Balloon', 'Stolen Parcel', 'Lost Teddy', 'Parked Helicopter', 'Venture Capitalist', 'Lobbyist', 'Cable Car', 'Hippie Van', 'Porta-Potty', 'Half a Car', 'Unattended Podium', 'Curbside Sofa', 'Toilet', 'Startup Founder', 'Hill Staffer', 'Mall Goose', 'Jukebox', 'Guardian Lion', 'Tour Bus', 'Delivery Robot', 'Mission Burrito', 'Half-Smoke', 'Ice Cream Truck', 'Alley Rat', 'Jumbo Slice', 'Hospital Bed', 'Dungeness Crab', 'Maryland Crab', 'Rainbow Trout', 'Intern', 'Tourist', 'Rowhouse Cat', 'Mystery Case', 'Boombox', 'Mixtape', 'Pair of Clogs', 'Bronze Frog', 'Squirrel', 'Pigeon', 'Donut', 'Banana', 'Lucky Penny'];
export function oddest(have, n = 4) { const got = ODD.filter((k) => have.has(k)), rest = [...have.keys()].filter((k) => !ODD.includes(k) && !have.get(k).place).sort((a, b) => have.get(a).n - have.get(b).n); return [...got, ...rest].slice(0, n).map((k) => have.get(k)); }

// picture: a canvas with the scene. finds: [{ name, n, pic }]
export async function draw({ picture, head, name, facts, finds }) {
  await Promise.all(['400 80px "Titan One"', '700 30px "Nunito Sans"'].map((f) => document.fonts.load(f).catch(() => {})));
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = RED; x.fillRect(0, 0, W, H); x.drawImage(picture, 0, 0, W, PHOTO);
  const box = (a, b, w, h, r, fill) => { x.beginPath(); x.roundRect(a, b, w, h, r); x.fillStyle = fill; x.fill(); }, fit = (text, size, room, font = '"Titan One"', weight = 400) => { do x.font = `${weight} ${size}px ${font}`; while (x.measureText(text).width > room && (size -= 2) > 14); return size; };
  // the sign
  x.textBaseline = 'alphabetic'; x.strokeStyle = PAPER; x.lineWidth = 5; x.beginPath(); x.roundRect(22, PHOTO - 42, W - 44, H - PHOTO + 20, 16); box(0, PHOTO - 64, W, H, 26, RED); x.beginPath(); x.roundRect(22, PHOTO - 42, W - 44, H - PHOTO + 20, 14); x.stroke();
  x.fillStyle = PAPER; x.textAlign = 'left'; x.font = '700 34px "Nunito Sans"'; x.fillText(head, 62, PHOTO + 20); const big = fit(name, 98, W - 124); x.fillText(name, 62, PHOTO + 34 + big * .86);
  const y = PHOTO + 34 + big * .86 + 28; let at = 62; for (const f of facts) { x.font = '400 32px "Titan One"'; const w = x.measureText(f).width + 36; box(at, y, w, 54, 8, SUN); x.fillStyle = INK; x.fillText(f, at + 18, y + 38); at += w + 14; }
  // what is on it
  const gap = 18, w = (W - 124 - gap * 3) / 4, top = H - 62 - 228; finds.forEach((f, i) => {
    x.save(); x.translate(62 + i * (w + gap) + w / 2, top + 114); x.rotate([-.03, .02, -.015, .035][i]); box(-w / 2, -114, w, 228, 14, '#fff'); x.drawImage(f.pic, -80, -112, 160, 160); x.fillStyle = INK; x.textAlign = 'center';
    const words = f.name.split(' '), lines = f.name.length > 12 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [f.name]; lines.forEach((l, j) => { fit(l, 27, w - 24, '"Nunito Sans"', 700); x.fillText(l, 0, (lines.length > 1 ? 66 : 82) + j * 29); });
    x.font = '400 26px "Titan One"'; const n = `×${f.n.toLocaleString()}`, nw = x.measureText(n).width + 26; box(w / 2 - nw + 10, -126, nw, 42, 21, RED); x.fillStyle = '#fff'; x.fillText(n, w / 2 - nw / 2 + 10, -96); x.restore();
  });
  // the name of the game, hung in the corner
  x.textAlign = 'center'; x.font = '400 46px "Titan One"'; const lw = x.measureText('Roll Estate').width + 56; x.fillStyle = PAPER; x.fillRect(62 + 34, 0, 14, 44); x.fillRect(62 + lw - 48, 0, 14, 44); box(62, 40, lw, 86, 10, RED); x.lineWidth = 3.5; x.beginPath(); x.roundRect(70, 48, lw - 16, 70, 6); x.stroke(); x.fillStyle = PAPER; x.fillText('Roll Estate', 62 + lw / 2, 99);
  return c;
}

// ---------- The screen it is shown on ----------
let blob, file, url, note; const inClaude = () => !!window.claude?.use, tell = (t) => { clearTimeout(note); $('cardnote').textContent = t; note = setTimeout(() => ($('cardnote').textContent = HOLD()), 4000); };
const HOLD = () => (matchMedia('(pointer: coarse)').matches ? 'You can also press and hold the picture to save it.' : 'You can also right-click the picture to save or copy it.');
let downloads = null; if (inClaude()) window.claude.use('downloads').then((d) => { downloads = d; if (d && blob) $('cardsave').hidden = false; }).catch(() => {});
export async function show(canvas, slug, text) {
  blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', .9)); file = new File([blob], `roll-estate-${slug}.jpg`, { type: 'image/jpeg' }); file.words = text; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
  $('cardpic').src = url; $('cardpic').alt = text; $('cardnote').textContent = HOLD(); let can = false; try { can = navigator.canShare?.({ files: [file] }); } catch { /* not here */ }
  $('cardshare').hidden = !can; $('cardcopy').hidden = !(navigator.clipboard?.write && window.ClipboardItem); $('cardsave').hidden = inClaude() && !downloads; $('card').hidden = false; $('cardshut').focus();
  show.png = new Promise((r) => canvas.toBlob(r, 'image/png')); // the clipboard only takes this kind
}
export const hide = () => { $('card').hidden = true; };
$('cardshare').onclick = async () => { try { await navigator.share({ files: [file], text: file.words }); } catch (e) { if (e.name !== 'AbortError') { $('cardshare').hidden = true; tell(`Sharing is switched off here. ${HOLD().replace('You can also p', 'P').replace('You can also r', 'R')}`); } } };
$('cardcopy').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': show.png })]); tell('Copied. Paste it anywhere.'); } catch { $('cardcopy').hidden = true; tell(`Copying is switched off here. ${HOLD().replace('You can also p', 'P').replace('You can also r', 'R')}`); } };
$('cardsave').onclick = async () => {
  if (!inClaude()) { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); return tell('Saved.'); }
  try { await downloads.save({ filename: file.name, data: blob }); tell('Saved.'); } catch { tell(`Not saved. ${HOLD().replace('You can also p', 'P').replace('You can also r', 'R')}`); }
};
