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
  // and where to play it, for places where a picture is all you can post
  if (HOME) { x.font = '700 27px "Nunito Sans"'; const t = HOME.replace(/^https:\/\/|\/$/g, ''), w = x.measureText(t).width + 36; box(W - 62 - w, 62, w, 46, 23, '#1f2a44cc'); x.fillStyle = PAPER; x.fillText(t, W - 62 - w / 2, 94); }
  return c;
}

// ---------- The screen it is shown on ----------
// HOME is the game's own address (vite.config.js), or nothing in the copy inside Claude, which has no address of its own to share.
let blob, file, url, link, words, note; const inClaude = () => !!window.claude?.use, touch = matchMedia('(pointer: coarse)').matches, HOLD = touch ? 'Press and hold the picture to save it.' : 'Right-click the picture to save or copy it.';
const tell = (t) => { clearTimeout(note); $('cardnote').textContent = t; note = setTimeout(() => ($('cardnote').textContent = HOLD), 7000); };
let downloads = null; if (inClaude()) window.claude.use('downloads').then((d) => { downloads = d; if (d && blob) $('cardsave').hidden = false; }).catch(() => {});
// stats: { c: city, w: metres wide, n: things, t: seconds, m: landmarks }. share.php turns them into the preview that Twitter and Facebook show.
export async function show(canvas, stats, text) {
  blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', .9)); file = new File([blob], `roll-estate-${stats.c}.jpg`, { type: 'image/jpeg' }); words = text; link = HOME && `${HOME}share.php?${new URLSearchParams(stats)}`; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
  $('cardpic').src = url; $('cardpic').alt = text; $('cardnote').textContent = HOLD; let can = false; try { can = navigator.canShare?.({ files: [file] }); } catch { /* not here */ }
  $('cardshare').hidden = !can || (!!HOME && !touch); $('cardcopy').hidden = !(navigator.clipboard?.write && window.ClipboardItem) || (!!HOME && touch); $('cardsave').hidden = inClaude() && !downloads; for (const k of ['cardx', 'cardfb', 'cardig', 'cardlink']) $(k).hidden = !HOME; $('card').hidden = false; $('cardshut').focus();
  show.png = new Promise((r) => canvas.toBlob(r, 'image/png')); // the clipboard only takes this kind
}
export const hide = () => { $('card').hidden = true; };
const copyPicture = () => { try { return navigator.clipboard.write([new ClipboardItem({ 'image/png': show.png })]); } catch (e) { return Promise.reject(e); } };
const save = async () => { if (!inClaude()) { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); } else await downloads.save({ filename: file.name, data: blob }); };
const send = async () => { try { await navigator.share({ files: [file], text: link ? `${words} ${link}` : words }); return true; } catch (e) { return e.name === 'AbortError'; } };
const go = (where) => window.open(where, '_blank', 'noopener');
// These two sites take a link, not a picture. So put the picture on the clipboard as well, ready to paste into the post.
const post = (where) => { const copied = touch ? null : copyPicture(); go(where); copied?.then(() => tell('Your picture is copied too. Paste it into the post if you like.'), () => {}); };
$('cardx').onclick = () => post(`https://twitter.com/intent/tweet?${new URLSearchParams({ text: words, url: link })}`);
$('cardfb').onclick = () => post(`https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: link })}`);
$('cardig').onclick = async () => { // Instagram takes pictures only from a phone's share menu, or by hand
  if (touch && !$('cardshare').hidden) { tell('Pick Instagram from the list.'); if (await send()) return; }
  await save(); tell('Picture saved. Add it to a new post on Instagram.'); if (!touch) go('https://www.instagram.com/');
};
$('cardlink').onclick = async () => { try { await navigator.clipboard.writeText(link); tell('Link copied.'); } catch { tell(link); } };
$('cardshare').onclick = async () => { if (!(await send())) { $('cardshare').hidden = true; tell(`Sharing is switched off here. ${HOLD}`); } };
$('cardcopy').onclick = () => copyPicture().then(() => tell('Copied. Paste it anywhere.'), () => { $('cardcopy').hidden = true; tell(`Copying is switched off here. ${HOLD}`); });
$('cardsave').onclick = () => save().then(() => tell('Saved.'), () => tell(`Not saved. ${HOLD}`));
