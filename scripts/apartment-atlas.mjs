/**
 * Paints the picture atlas for the Nuremberg apartment: posters, book covers,
 * screens, photos. One image, so every picture in the flat is one draw call.
 *
 *   node scripts/apartment-atlas.mjs
 *
 * Writes textures/atlas.png and atlas.json (pixel rectangles, read by the
 * Blender build). Photos and the CV sketch come from pictures/.
 */
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../models-src/apartment');
const PIC = (f) => join(DIR, 'pictures', f);
const SIZE = 2048;

const svg = (w, h, body, defs = '') =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`
  );
const rand = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** "Exhibition of rooms": stacked soft slabs over red lettering. */
function heya(w, h) {
  let slabs = '';
  for (let i = 0; i < 5; i++) {
    const y = 520 - i * 72;
    const k = 14 * Math.sin(i * 1.7);
    const top = `M${70 + k} ${y} C ${130 + k} ${y - 74}, ${215 + k} ${y - 92}, ${292 + k} ${y - 98} C ${352 + k} ${y - 78}, ${402 + k} ${y - 40}, ${436 + k} ${y - 16} C ${372 + k} ${y + 14}, ${300 + k} ${y + 34}, ${226 + k} ${y + 62} C ${168 + k} ${y + 50}, ${112 + k} ${y + 30}, ${70 + k} ${y} Z`;
    slabs += `<path d="${top}" transform="translate(0,17)" fill="#0b0b0c"/><path d="${top}" fill="url(#slab)" stroke="#4b4643" stroke-width="2"/>`;
    for (let j = 1; j < 7; j++)
      slabs += `<path d="M${70 + k + j * 24} ${y + j * 9} C ${150 + k + j * 24} ${y - 58 + j * 9}, ${230 + k + j * 22} ${y - 80 + j * 10}, ${292 + k + j * 21} ${y - 98 + j * 12}" fill="none" stroke="#77706b" stroke-opacity=".28" stroke-width="1.4"/>`;
  }
  return svg(w, h,
    `<rect width="${w}" height="${h}" fill="#efe9dd"/>
     <g fill="#d5281f" font-family="Hiragino Sans, Hiragino Kaku Gothic ProN, sans-serif" font-weight="800" font-size="158">
       <text x="12" y="168">部</text><text x="172" y="168">屋</text><text x="334" y="168">展</text></g>
     ${slabs}
     <g font-family="Helvetica Neue, Helvetica" fill="#17171a"><text x="26" y="606" font-size="22" font-weight="700">ROOMS I LIVED IN</text>
     <text x="26" y="634" font-size="15">Ankara  /  München  /  Nürnberg</text>
     <text x="474" y="634" font-size="15" text-anchor="end">1999 —</text></g>
     <rect x="26" y="650" width="448" height="3" fill="#d5281f"/><text x="26" y="678" font-size="12" font-family="Helvetica Neue">3D furniture, real memories. Entrance free.</text>`,
    `<linearGradient id="slab" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a3532"/><stop offset=".5" stop-color="#1b1a1b"/><stop offset="1" stop-color="#4a403a"/></linearGradient>`);
}

/** The leaning collage by the desk: green, dripping orange, pink, scribble. */
function collage(w, h) {
  const r = rand(5);
  let scrib = '';
  for (let k = 0; k < 7; k++) {
    let d = `M${330 + r() * 120} ${470 + r() * 170}`;
    for (let i = 0; i < 9; i++) d += ` Q${300 + r() * 190} ${440 + r() * 230} ${300 + r() * 190} ${440 + r() * 230}`;
    scrib += `<path d="${d}" fill="none" stroke="${k % 3 ? '#1d1b1b' : '#cf3b2c'}" stroke-width="${2 + r() * 2}"/>`;
  }
  let drips = '';
  for (let i = 0; i < 9; i++) {
    const x = 118 + i * 15;
    drips += `<rect x="${x}" y="0" width="${7 + r() * 8}" height="${360 + r() * 330}" rx="5" fill="${['#e2762b', '#ee9a43', '#c9551d'][i % 3]}" opacity=".9"/>`;
  }
  return svg(w, h,
    `<rect width="${w}" height="${h}" fill="#e9dfcf"/>
     <rect x="0" y="0" width="128" height="${h}" fill="#1f5a45"/><rect x="0" y="0" width="128" height="230" fill="#2f7a58"/>
     <rect x="112" y="0" width="140" height="420" fill="#e08a3c"/>${drips}
     <g fill="#e6a9ae"><rect x="256" y="190" width="244" height="250"/></g>
     <path d="M262 -10 L380 70 L330 150 L470 210 L420 330 L505 380 L505 -10 Z" fill="#1c4f3c"/>
     <path d="M285 60 L360 95 L305 190 Z M410 130 L500 95 L500 250 L440 230 Z" fill="#131312"/>
     <path d="M300 420 C 350 330 430 380 500 300 L500 350 C 430 420 370 380 320 452 Z" fill="#d8432f"/>
     <rect x="262" y="440" width="238" height="260" fill="#f1ebe0"/>${scrib}
     <g fill="#111"><circle cx="42" cy="470" r="30"/><circle cx="106" cy="470" r="30"/><circle cx="170" cy="470" r="30"/></g>
     <path d="M0 560 H250" stroke="#f1ebe0" stroke-width="9"/><path d="M0 600 H250" stroke="#f1ebe0" stroke-width="3"/>
     <rect x="14" y="622" width="84" height="56" fill="#eec24a"/>`);
}

/** Laptop wallpaper: lilac sky over green ridges. */
function wallpaper(w, h) {
  const ridge = (y, a, f, p, c) => {
    let d = `M0 ${h}`;
    for (let x = 0; x <= w; x += 8) d += ` L${x} ${y + a * Math.sin(x * f + p) + a * 0.5 * Math.sin(x * f * 2.3 + p * 2)}`;
    return `<path d="${d} L${w} ${h} Z" fill="${c}"/>`;
  };
  return svg(w, h,
    `<rect width="${w}" height="${h}" fill="url(#s)"/><ellipse cx="350" cy="86" rx="150" ry="13" fill="#fff" opacity=".3"/><ellipse cx="190" cy="58" rx="120" ry="9" fill="#fff" opacity=".25"/>
     ${ridge(150, 14, 0.018, 0, '#8d8fc0')}${ridge(178, 22, 0.012, 2, '#5f8a6b')}${ridge(212, 26, 0.010, 4, '#6fa53a')}${ridge(252, 20, 0.014, 1, '#3f7a2c')}
     <rect x="120" y="${h - 22}" width="240" height="15" rx="7" fill="#fff" opacity=".45"/>`,
    `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b5fb4"/><stop offset=".55" stop-color="#c3b1dc"/></linearGradient>`);
}

/** The portrait monitor, where the code lives. */
function editor(w, h) {
  const r = rand(21);
  const cols = ['#e06c75', '#98c379', '#61afef', '#e5c07b', '#c678dd', '#abb2bf', '#abb2bf'];
  let out = '', ind = 0;
  for (let i = 0; i < 40; i++) {
    const y = 34 + i * 11;
    out += `<rect x="8" y="${y}" width="8" height="4" fill="#4b5263"/>`;
    if (r() < 0.12) continue;
    ind = Math.max(0, Math.min(4, ind + Math.round(r() * 2.4 - 1.2)));
    let x = 24 + ind * 12;
    for (let k = 0; k < 1 + r() * 4; k++) {
      const l = 12 + r() * 44;
      if (x + l > w - 14) break;
      out += `<rect x="${x}" y="${y}" width="${l}" height="4.6" rx="2" fill="${cols[Math.floor(r() * 7)]}"/>`;
      x += l + 6;
    }
  }
  return svg(w, h, `<rect width="${w}" height="${h}" fill="#1f232b"/><rect width="${w}" height="22" fill="#171a20"/><rect x="8" y="4" width="86" height="18" fill="#1f232b"/><rect x="16" y="10" width="60" height="5" rx="2" fill="#abb2bf"/>${out}`);
}

/** Red two-speaker radio, seen straight on. */
function boombox(w, h) {
  const spk = (x) => {
    let rings = '';
    for (let i = 0; i < 5; i++) rings += `<circle cx="${x}" cy="122" r="${66 - i * 12}" fill="${i % 2 ? '#1b1b1d' : '#29292c'}" stroke="#0c0c0d"/>`;
    return `<circle cx="${x}" cy="122" r="74" fill="#b9b6b0"/>${rings}<circle cx="${x}" cy="122" r="12" fill="#77746e"/>`;
  };
  let ticks = '', keys = '';
  for (let i = 0; i < 22; i++) ticks += `<rect x="${182 + i * 7}" y="${i % 5 ? 44 : 40}" width="1.6" height="${i % 5 ? 8 : 12}" fill="#d9d4c8"/>`;
  for (let i = 0; i < 6; i++) keys += `<rect x="${184 + i * 25}" y="174" width="21" height="14" rx="2" fill="#d6d2ca" stroke="#55514b"/>`;
  return svg(w, h,
    `<rect width="${w}" height="${h}" fill="#a81f22"/><rect x="6" y="6" width="${w - 12}" height="${h - 12}" rx="8" fill="#c22a2b"/><rect x="0" y="0" width="${w}" height="24" fill="#222"/>
     ${spk(92)}${spk(w - 92)}
     <rect x="174" y="34" width="164" height="26" rx="3" fill="#17181a"/>${ticks}<rect x="246" y="36" width="2.4" height="22" fill="#ff5a36"/>
     <rect x="176" y="72" width="160" height="94" rx="5" fill="#2a2a2c"/><rect x="190" y="84" width="132" height="70" rx="4" fill="#d9cfb9"/><rect x="200" y="92" width="112" height="20" fill="#f2ede2"/>
     <text x="256" y="107" font-size="13" text-anchor="middle" font-family="Bradley Hand, Marker Felt, cursive" fill="#24324d">mixtape #3</text>
     <rect x="216" y="118" width="80" height="24" rx="12" fill="#3a3733"/><circle cx="232" cy="130" r="8" fill="#efe9dd"/><circle cx="280" cy="130" r="8" fill="#efe9dd"/>${keys}`);
}

const cover = (w, h, bg, body) => svg(w, h, `<rect width="${w}" height="${h}" fill="${bg}"/>${body}`);
const F = 'font-family="Helvetica Neue, Helvetica" font-weight="800"';

/** The desk's scorched laminate: ochre boards with dark burns along the grain. */
const desk = (() => {
  const r = rand(23);
  let b = '';
  for (let i = 0; i < 6; i++)
    b += `<rect y="${i * 50}" width="624" height="50" fill="${['#b08a50', '#a57d45', '#ba945a', '#a88249', '#b38c52', '#9f7842'][i]}"/><rect y="${i * 50}" width="624" height="1.5" fill="#5b3f22" opacity=".55"/>`;
  for (let i = 0; i < 130; i++) {
    const y = r() * 300;
    b += `<path d="M${r() * 560 - 40} ${y} q${50 + r() * 60} ${r() * 8 - 4} ${120 + r() * 160} 0" fill="none" stroke="#6b4a26" stroke-width="${0.5 + r() * 1.3}" opacity="${0.15 + r() * 0.3}"/>`;
  }
  // Scorch marks come in streaky clusters, spread over the whole top.
  for (let i = 0; i < 18; i++) {
    const [cx, cy, wide] = [((i * 0.382 + r() * 0.12) % 1) * 624, ((i * 0.618 + r() * 0.1) % 1) * 300, 26 + r() * 46];
    for (let k = 0; k < 9; k++)
      b += `<ellipse cx="${cx + (r() - 0.5) * wide * 1.6}" cy="${cy + (r() - 0.5) * 34}" rx="${wide * (0.4 + r() * 0.8)}" ry="${1.5 + r() * 5}" fill="#3a2411" opacity="${0.14 + r() * 0.3}" filter="url(#burn)"/>`;
  }
  for (let i = 0; i < 4; i++) {
    const [cx, cy] = [80 + i * 150 + r() * 60, r() * 280 + 10];
    b += `<ellipse cx="${cx}" cy="${cy}" rx="4" ry="2.2" fill="#2c1b0d"/><ellipse cx="${cx}" cy="${cy}" rx="9" ry="4.5" fill="none" stroke="#4a3018" stroke-width="1.4" opacity=".6"/>`;
  }
  return svg(624, 300, b, '<filter id="burn" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="6 1.6"/></filter>');
})();

/** The dark floral cushion: cream, sage and ochre blooms on near black. */
const floral = (() => {
  const r = rand(41);
  let b = '<rect width="256" height="256" fill="#17171a"/>';
  for (let i = 0; i < 26; i++)
    b += `<path d="M0 0 q14 -13 34 -3 q-17 13 -34 3" fill="${['#4e5a48', '#6f7a63', '#39443a'][i % 3]}" transform="translate(${r() * 256} ${r() * 256}) rotate(${r() * 360})"/>`;
  for (let i = 0; i < 15; i++) {
    const c = ['#e6e0cf', '#c08a35', '#d9cfb4', '#a7573c'][i % 4];
    let f = '';
    for (let k = 0; k < 6; k++) f += `<ellipse cx="0" cy="-10" rx="6.5" ry="10.5" fill="${c}" transform="rotate(${k * 60})"/>`;
    b += `<g transform="translate(${(i % 4) * 66 + r() * 30} ${Math.floor(i / 4) * 66 + r() * 30}) scale(${0.75 + r() * 0.6})">${f}<circle r="4.6" fill="#3a2a16"/></g>`;
  }
  return svg(256, 256, b);
})();

/** The Christmas calendar card, open doors and all. */
const xmas = (() => {
  const r = rand(77);
  let b = '<rect width="150" height="200" fill="#1c1a24"/>';
  for (let i = 0; i < 46; i++) b += `<circle cx="${r() * 150}" cy="${46 + r() * 150}" r="${1.4 + r() * 4}" fill="${['#c8543f', '#e7dcc2', '#d9a441', '#4f7a5c', '#e58f7d'][i % 5]}"/>`;
  for (let i = 0; i < 12; i++) b += `<rect x="${12 + (i % 4) * 34}" y="${62 + Math.floor(i / 4) * 44}" width="22" height="26" fill="${i % 5 ? 'none' : '#0a0a0d'}" stroke="#e7dcc2" stroke-opacity=".5"/>`;
  return svg(150, 200, `${b}<text x="75" y="30" font-size="15" text-anchor="middle" fill="#f3ead6" font-family="Bradley Hand, Marker Felt, cursive">Frohe Weihnachten</text>`);
})();

/**
 * Cards for the owner's four tapes: name, title and a colour mood, set by us.
 * The real covers belong to others, so none of their pictures are used.
 */
const T = 'text-anchor="middle"';
const tape = {
  joel: cover(200, 330, '#d9472b', `<rect y="188" width="200" height="142" fill="#241f27"/><path d="M0 188 q50 -20 100 0 t100 0 v20 h-200 Z" fill="#241f27"/><path d="M0 232 q50 -16 100 0 t100 0" fill="none" stroke="#5a4a58" stroke-width="3"/><path d="M0 256 q50 -16 100 0 t100 0" fill="none" stroke="#4a3d49" stroke-width="3"/><g fill="#fbf3e6" ${F}><text x="14" y="50" font-size="38">BILLY</text><text x="14" y="86" font-size="38">JOEL</text><text x="186" y="294" font-size="24" text-anchor="end">STORM</text><text x="186" y="317" font-size="24" text-anchor="end">FRONT</text></g>`),
  supertramp: cover(200, 330, '#fbf9f2', `<text x="100" y="34" font-size="15" letter-spacing="4" fill="#8a9499" ${T} font-family="Avenir Next Condensed">THE VERY BEST OF</text><g font-family="Avenir Next Condensed" font-weight="600" font-size="34" ${T}>${[...'SUPERTRAMP'].map((l, i) => `<text transform="translate(${19 + i * 18} 108) scale(.92 2.3)" fill="${['#d8432f', '#e08a2c', '#2f7a58', '#2f5ea8', '#a7407c'][i % 5]}">${l}</text>`).join('')}</g>${['#d8432f', '#e08a2c', '#2f7a58', '#2f5ea8', '#a7407c'].map((c, i) => `<path d="M${28 + i * 15} 310 V${232 - i * 6} a${72 - i * 15} ${72 - i * 15} 0 0 1 ${144 - i * 30} 0 V310" fill="none" stroke="${c}" stroke-width="9"/>`).join('')}`),
  chapman: cover(200, 330, '#b9643f', `<rect y="214" width="200" height="116" fill="#1c1513"/><circle cx="100" cy="142" r="66" fill="#d98a5b"/><circle cx="100" cy="142" r="30" fill="#1c1513"/>${[-15, -9, -3, 3, 9, 15].map((x) => `<path d="M${100 + x} 0 V214" stroke="#f0d6b8" stroke-width="1.6"/>`).join('')}<g fill="#e08a5c" font-family="Avenir Next Condensed" font-size="31" letter-spacing="7" ${T}><text x="103" y="268">TRACY</text><text x="103" y="304">CHAPMAN</text></g>`),
  sting: cover(200, 330, '#141416', `<circle cx="100" cy="176" r="58" fill="#e9e6df"/><circle cx="122" cy="164" r="55" fill="#141416"/><g fill="#f4f2ec" font-family="Baskerville" ${T}><text x="100" y="72" font-size="62">Sting</text><text x="100" y="284" font-size="19" letter-spacing="1.5">…NOTHING LIKE</text><text x="100" y="308" font-size="19" letter-spacing="1.5">THE SUN</text></g>`),
};

const items = {
  ...Object.fromEntries(Object.entries(tape).map(([name, svg]) => [`tape_${name}`, [200, 330, svg]])),
  desk: [624, 300, desk],
  floral: [256, 256, floral],
  xmas: [150, 200, xmas],
  reise: [180, 120, svg(180, 120, `<rect width="180" height="120" fill="#c9cbc8"/><path d="M0 92 L48 58 L80 82 L118 44 L180 92 V120 H0 Z" fill="#a7aeac"/><text x="90" y="76" font-size="42" text-anchor="middle" fill="#3f4745" font-family="Bradley Hand, Marker Felt, cursive">Reise</text>`)],
  poster: [500, 700, heya(500, 700)],
  collage: [500, 700, collage(500, 700)],
  cv: [420, 594, await sharp(PIC('cv.png')).trim().resize(400, 574, { fit: 'contain', background: '#fbfaf6' }).extend({ top: 10, bottom: 10, left: 10, right: 10, background: '#fbfaf6' }).png().toBuffer()],
  editor: [270, 480, editor(270, 480)],
  tarikia: [560, 316, await sharp(PIC('tarikia.png')).resize(560, 316, { fit: 'cover' }).png().toBuffer()],
  meme: [480, 320, await sharp(PIC('meme.jpg')).resize(480, 320, { fit: 'fill' }).png().toBuffer()],
  laptop: [480, 300, wallpaper(480, 300)],
  boombox: [512, 200, boombox(512, 200)],
  mountain: [420, 280, await sharp(PIC('mountain.jpg')).resize(420, 280).png().toBuffer()],
  windmills: [420, 264, await sharp(PIC('windmills.jpg')).resize(420, 264, { fit: 'cover' }).png().toBuffer()],
  selfie: [400, 224, await sharp(PIC('selfie.jpg')).resize(400, 224, { fit: 'cover' }).png().toBuffer()],
  adidas: [300, 130, await sharp({ create: { width: 300, height: 130, channels: 3, background: '#17181b' } }).composite([{ input: await sharp(PIC('adidas.png')).trim().resize(150, 100, { fit: 'inside' }).png().toBuffer() }]).png().toBuffer()],
  magazine: [300, 400, cover(300, 400, '#b9bfc4', `<rect y="0" width="300" height="70" fill="#e4672c"/><text x="150" y="56" font-size="48" text-anchor="middle" fill="#fff" ${F}>DRAUSSEN</text><path d="M0 400 L0 260 L70 170 L130 240 L190 130 L300 280 L300 400 Z" fill="#3b464f"/><path d="M190 130 L160 184 L186 176 L204 196 L222 172 Z M70 170 L48 200 L72 194 L92 206 Z" fill="#f4f4f2"/><text x="16" y="372" font-size="20" fill="#fff" ${F}>FILME FÜR DEN BERG</text>`)],
  textbook: [300, 400, cover(300, 400, '#4a5fc4', `<rect x="0" y="250" width="300" height="150" fill="#5f75dd"/><text x="22" y="84" font-size="50" fill="#fff" ${F}>DEUTSCH</text><text x="22" y="120" font-size="24" fill="#dfe5ff" ${F}>bestimmt bald C1</text><circle cx="225" cy="320" r="44" fill="#f5b93a"/>`)],
  comic: [300, 400, cover(300, 400, '#f1eee4', `<text x="150" y="66" font-size="50" text-anchor="middle" fill="#d33a2b" ${F} transform="rotate(-4 150 60)">HOPPLA!</text><rect x="16" y="86" width="268" height="298" fill="#83c5d8"/><circle cx="96" cy="190" r="42" fill="#f3c23c"/><path d="M16 384 L16 300 Q90 240 160 300 T284 290 L284 384 Z" fill="#5fa845"/><circle cx="196" cy="266" r="34" fill="#f0b795"/><rect x="166" y="296" width="62" height="70" rx="20" fill="#2f5ea8"/>`)],
  novel: [300, 400, cover(300, 400, '#7d8a45', `<rect x="24" y="24" width="252" height="352" fill="none" stroke="#e9e2c6" stroke-width="5"/><text x="150" y="150" font-size="32" text-anchor="middle" fill="#f3ecd2" ${F}>KAFFEE</text><text x="150" y="188" font-size="22" text-anchor="middle" fill="#f3ecd2" ${F}>eine Ausrede</text><path d="M100 250 h84 v36 a42 42 0 0 1 -84 0 Z M184 258 q34 0 26 24 q-8 14 -28 14" fill="none" stroke="#f3ecd2" stroke-width="8"/>`)],
  advent: [384, 256, svg(384, 256, [1, 4, 8, 12, 17, 24].map((n, i) => { const x = (i % 3) * 128, y = Math.floor(i / 3) * 128; return `<rect x="${x}" y="${y}" width="128" height="128" fill="#f6f2e8"/><text x="${x + 64}" y="${y + 92}" font-size="78" text-anchor="middle" fill="#1c1c1e" ${F}>${n}</text>`; }).join(''))],
  crate: [420, 200, svg(420, 200, `<rect width="420" height="200" fill="#d9b98a"/><text x="210" y="86" font-size="66" text-anchor="middle" fill="#2b2019" ${F} letter-spacing="8">STOFF</text><text x="210" y="152" font-size="44" text-anchor="middle" fill="#2b2019" ${F} letter-spacing="6">BOHNEN</text>`)],
};

// Shelf packing, tallest first, with a gutter so mipmaps do not bleed.
const GUT = 10;
const rects = {};
const layers = [];
let x = GUT, y = GUT, row = 0;
for (const [name, [w, h, input]] of Object.entries(items).sort((a, b) => b[1][1] - a[1][1])) {
  if (x + w + GUT > SIZE) { x = GUT; y += row + GUT; row = 0; }
  if (y + h > SIZE) throw new Error(`atlas full at ${name}`);
  rects[name] = [x, y, w, h];
  const img = await sharp(input).resize(w, h, { fit: 'fill' }).flatten({ background: '#ffffff' })
    .extend({ top: 4, bottom: 4, left: 4, right: 4, extendWith: 'copy' }).png().toBuffer();
  layers.push({ input: img, left: x - 4, top: y - 4 });
  x += w + GUT;
  row = Math.max(row, h);
}
await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: '#808080' } }).composite(layers).png().toFile(join(DIR, 'textures/atlas.png'));
await writeFile(join(DIR, 'textures/atlas.json'), JSON.stringify({ size: SIZE, rects }, null, 1) + '\n');
console.log(`atlas: ${layers.length} pictures, ${y + row}/${SIZE} px used`);
