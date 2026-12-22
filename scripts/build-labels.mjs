/**
 * Turns the lettering read from the anatomy plates into src/print/anatomy.labels.json.
 *
 *   node scripts/build-labels.mjs readings.txt corpus.json
 *
 * readings.txt: for each plate "## 190.png width height", then "confidence x,y wxh text" per line.
 * corpus.json: how often each word, pair and triple of words appears in the 1918 book.
 *
 * Lines are joined into labels using the pointer lines in the picture and the book's own phrases.
 * A label is used only if it is complete and the book uses the same words in the same order.
 * Anything doubtful is left out here, so the plate keeps its original lettering at that spot.
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';

const [readings, corpusFile] = process.argv.slice(2);
const corpus = JSON.parse(readFileSync(corpusFile, 'utf8'));
const known = new Map(Object.entries(corpus[1]));
const pairs = corpus[2];
const PLAIN = new Set(['a', 'i']);

/** Words that never end a name, or never begin one: a label like that is only part of a name. */
const JOINS = 'of for and the with to in from by on or at between through a an its into'.split(' ');
const TAILS = 'pollicis digitorum digiti quinti carpi hallucis brevis longus magnus major minor capitis cervicis dorsi femoris brachii radialis ulnaris sublimis profundus communis proprius superioris inferioris nasi oculi oris scapulae abdominis lumborum pedis tibialis medius maximus minimus posticus anticus line process fissure spine notch surface border margin tubercle canal cavity ligament muscle nerve artery vein membrane layer plate branch branches'.split(' ');
const PARTIAL = new Set([...TAILS, ...JOINS, ...'descending ascending perforating viii vii column columns nuclear stratum pars lamina fasciculus funiculus ramus nucleus gyrus plexus gland glands fibers fibres tunica septum ventricle ganglion duct ducts valve substance root roots lobe sinus sinuses orifice opening openings wall roof floor crest ridge tract zone zona external muscular mucosa cell cells vessel vessels eminence tail ends inner outer true false common upper extremity flexor extensor abductor adductor opponens levator tensor constrictor common groove foramen anterior posterior superior inferior internal external medial lateral middle deep superficial great greater small lesser long short upper lower right left highest first second third fourth fifth body head neck tendon tendons nerves arteries veins muscles ligaments processes canine spinous transverse articular orbital origin insertion fossa sulcus facet bone bones part portion surfaces probe rectus obliquus transversus quadratus appears unites year fibrous mucous dorsal ventral palmar plantar volar'.split(' ')]);

const plates = [];
for (const line of readFileSync(readings, 'utf8').split('\n')) {
  const head = /^## (\d+)\.png (\d+) (\d+)/.exec(line);
  if (head) plates.push({ n: Number(head[1]), w: Number(head[2]), h: Number(head[3]), lines: [] });
  const row = /^([\d.]+) (-?\d+),(-?\d+) (\d+)x(\d+) (.*)$/.exec(line);
  if (row) plates.at(-1).lines.push({ conf: +row[1], x: +row[2], y: +row[3], w: +row[4], h: +row[5], text: row[6].replace(/^[^\p{L}\d(]+|[^\p{L}\d).]+$/gu, '') });
}

const wordsOf = (t) => t.toLowerCase().replace(/[’']/g, '').match(/[a-zæœ]+/g) ?? [];

/** Every spelling one letter away. */
const alphabet = [...'abcdefghijklmnopqrstuvwxyzæœ'];
function nearby(word) {
  const out = new Set();
  for (let i = 0; i <= word.length; i++) {
    const [a, b] = [word.slice(0, i), word.slice(i)];
    if (b) out.add(a + b.slice(1));
    for (const c of alphabet) { out.add(a + c + b); if (b) out.add(a + c + b.slice(1)); }
  }
  return out;
}
/** The book's spelling of a misread word, when exactly one common word is close enough. */
function mend(word) {
  if (known.has(word) || PLAIN.has(word)) return word;
  if (word.length < 6) return null;
  const found = [...nearby(word)].filter((w) => (known.get(w) ?? 0) >= 12).sort((a, b) => known.get(b) - known.get(a));
  return found.length && (found.length === 1 || known.get(found[0]) > known.get(found[1]) * 8) ? found[0] : null;
}

function analyse(plate, lum) {
  const { w, h } = plate;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 255 : lum[y * w + x]);
  /** Is there a line running into this side of the box? */
  const pointer = (l, side) => {
    const reach = Math.max(12, Math.round(l.h * 0.9));
    const gap = Math.round(l.h * 0.7);
    let best = 0;
    const from = side < 0 ? l.x : l.x + l.w;
    for (let y0 = l.y - 2; y0 <= l.y + l.h + 2; y0++) for (let g = 0; g <= gap; g += 3) {
      let y = y0;
      let hits = 0;
      for (let d = 1; d <= reach; d++) {
        const x = Math.round(from + side * (g + d));
        const next = [0, -1, 1].map((k) => [at(x, Math.round(y + k)), y + k]).sort((a, b) => a[0] - b[0])[0];
        if (next[0] < 165) { hits++; y = next[1]; }
      }
      best = Math.max(best, hits);
    }
    return best / reach;
  };
  const lines = plate.lines.filter((l) => {
    if (l.conf < 0.45 || l.w < l.h * 1.25 || wordsOf(l.text).join('').length < 3) return false;
    // Lettering on open paper or pale bone. Words lying over shading cannot be lifted out cleanly.
    let pale = 0;
    let n = 0;
    for (let y = Math.max(0, l.y); y < Math.min(h, l.y + l.h); y++) for (let x = Math.max(0, l.x); x < Math.min(w, l.x + l.w); x++) { n++; if (at(x, y) > 185) pale++; }
    return n && pale / n > 0.5;
  }).map((l) => ({ ...l, left: pointer(l, -1) > 0.8, right: pointer(l, 1) > 0.8 })).sort((a, b) => a.y - b.y);

  /**
   * Is this the whole label? Curved or spaced lettering is read in pieces, and a piece such as
   * "Foramen" would mislead. A whole label has clear paper around it, apart from its own pointer
   * and the other lines that were read.
   */
  const alone = (l) => {
    // A line under it that starts with a small letter finishes this name, wherever it is set.
    if (plate.lines.some((o) => o.y > l.y + l.h * 0.4 && o.y < l.y + l.h * 1.9 && o.x < l.x + l.w && o.x + o.w > l.x && /^[^\p{Lu}\d]/u.test(o.text) && !lines.some((k) => k.x === o.x && k.y === o.y && Math.min(Math.abs(k.x - l.x), Math.abs(k.x + k.w - l.x - l.w), Math.abs(k.x + k.w / 2 - l.x - l.w / 2)) < Math.min(k.h, l.h) * 0.8 && k.y - l.y < Math.min(k.h, l.h) * 1.75))) return false;
    // Another piece of the same line beside it.
    if (lines.some((o) => o !== l && Math.abs(o.y + o.h / 2 - l.y - l.h / 2) < l.h * 0.5 && Math.max(o.x - l.x - l.w, l.x - o.x - o.w) < l.h * 1.3)) return false;
    const pad = Math.max(4, Math.round(l.h * 0.55));
    let dark = 0;
    let n = 0;
    for (let y = l.y - pad; y < l.y + l.h + pad; y++) for (let x = l.x - pad; x < l.x + l.w + pad; x++) {
      if (x >= l.x - 1 && x <= l.x + l.w && y >= l.y - 1 && y <= l.y + l.h) continue;
      if ((l.left && x < l.x) || (l.right && x >= l.x + l.w)) continue;
      if (lines.some((o) => o !== l && x >= o.x - 2 && x <= o.x + o.w + 1 && y >= o.y - 2 && y <= o.y + o.h + 1)) continue;
      n++;
      if (at(x, y) < 150) dark++;
    }
    return dark / Math.max(1, n) < 0.045;
  };
  for (const l of lines) l.alone = alone(l);

  // Stacks of lines that sit directly under one another.
  const used = new Set();
  const labels = [];
  for (const first of lines) {
    if (used.has(first)) continue;
    const stack = [first];
    used.add(first);
    for (const l of lines) {
      if (used.has(l)) continue;
      const last = stack.at(-1);
      const gap = l.y - last.y;
      const size = Math.min(last.h, l.h);
      const lined = Math.min(Math.abs(l.x - last.x), Math.abs(l.x + l.w - last.x - last.w), Math.abs(l.x + l.w / 2 - last.x - last.w / 2)) < size * 0.8;
      if (gap > size * 0.45 && gap < size * 1.75 && lined) { stack.push(l); used.add(l); }
    }
    labels.push(...split(stack));
  }
  /** Can a line run from this label to the edge of the plate without crossing the drawing? */
  const clearWay = (l, y) => {
    const [from, to] = l.left ? [l.x + l.w + 2, w] : [0, l.x - 2];
    let dark = 0;
    for (let x = from; x < to; x++) {
      if (lines.some((o) => x >= o.x - 2 && x <= o.x + o.w + 1 && y >= o.y - 2 && y <= o.y + o.h + 1)) continue;
      if (Math.min(at(x, y - 1), at(x, y), at(x, y + 1)) < 140) dark++;
    }
    return dark < 4;
  };
  return labels.map((group) => finish(group, clearWay));
}

/** Cut a stack into labels: one pointer each, joined only where the book joins the words. */
function split(stack) {
  const n = stack.length;
  const joint = (i) => {
    const a = wordsOf(stack[i].text).at(-1);
    const b = wordsOf(stack[i + 1].text)[0];
    if (/-$/.test(stack[i].text)) return 3;
    const count = pairs[`${a} ${b}`] ?? 0;
    // In ordinary lettering a new label starts with a capital and a second line does not.
    const mixed = /[a-z]/.test(stack[i].text) && /[a-z]/.test(stack[i + 1].text);
    if (mixed) return /^[a-zæœ(]/.test(stack[i + 1].text) ? 2.4 : count > 4 && (PARTIAL.has(stack[i].text.toLowerCase()) || TAILS.includes(b)) ? 2.4 : -2;
    return count > 1 ? 2 + Math.min(1.6, Math.log10(count)) : -1.3;
  };
  const score = (i, j) => {
    let s = -0.4;
    let pointers = 0;
    for (let k = i; k <= j; k++) { if (stack[k].left || stack[k].right) pointers++; if (k < j) s += joint(k); }
    return s + (pointers === 1 ? 1.4 : pointers > 1 ? -1.1 * (pointers - 1) : -0.6);
  };
  const best = [{ s: 0, cut: -1 }];
  for (let j = 0; j < n; j++) {
    let top = null;
    for (let i = 0; i <= j; i++) { const s = best[i].s + score(i, j); if (!top || s > top.s) top = { s, cut: i }; }
    best.push(top);
  }
  const groups = [];
  for (let j = n; j > 0; j = best[j].cut) groups.unshift(stack.slice(best[j].cut, j));
  // When it is not clear where one label ends and the next begins, use neither.
  const unclear = groups.map((g) => {
    const capitals = g[0].text === g[0].text.toUpperCase();
    return !g.every((l) => l.alone) || !read(g) || (capitals && g.filter((l) => l.left || l.right).length > 1);
  });
  return groups.filter((g, i) => {
    // In ordinary lettering a capital starts a new label, so its neighbour does not matter.
    const touching = (a, b) => !(/[a-z]/.test(a.at(-1).text) && /[a-z]/.test(b[0].text) && /^[A-ZÆŒ]/.test(b[0].text)) || b[0].y - a.at(-1).y < Math.min(a.at(-1).h, b[0].h) * 0.7;
    const joins = (a, b) => (pairs[`${wordsOf(a.at(-1).text).at(-1)} ${wordsOf(b[0].text)[0]}`] ?? 0) > 0 && a.at(-1).text === a.at(-1).text.toUpperCase();
    const [up, down] = [groups[i - 1], groups[i + 1]];
    const spoiled = (up && touching(up, g) && (unclear[i - 1] || joins(up, g))) || (down && touching(g, down) && (unclear[i + 1] || joins(g, down)));
    return !(unclear[i] || spoiled);
  });
}

function finish(group, clearWay) {
  const label = read(group);
  const x = Math.min(...group.map((l) => l.x));
  const y = Math.min(...group.map((l) => l.y));
  const led = group.find((l) => l.left || l.right);
  const at = Math.round(led ? led.y + led.h / 2 : y + (group.at(-1).y + group.at(-1).h - y) / 2);
  // Capitals: a pointer on that side, but the drawing is in the way of the margin.
  const side = !led ? 'in' : led.left ? 'r' : 'l';
  return {
    t: label,
    // One box per line, so rubbing out the lettering takes nothing else with it.
    b: group.map((l) => [l.x, l.y, l.w, l.h]),
    s: led && !clearWay(led, at) ? side.toUpperCase() : side,
    y: at,
  };
}

// From reading through every name by eye: pieces and joined names the rules above let through.
const NOT_NAMES = new Set(['aorta splanchnic mesoderm', 'auricula', 'bursa under', 'embryology', 'embryonic ectoderm entoderm', 'inner zone i', 'tensor fascia', 'lower pleural', 'limit', 'rete', 'retro-peritoneal', 'vesical plexus bladder', 'tela chorioidea of third ventricle posterior commissure', 'membrana', 'angle', 'angular', 'highest left intercostal', 'posterior cruciate', 'fourteenth primitive']);
const FIXES = [
  [/^gians /, 'glans '], [/centralis retina$/, 'centralis retinæ'], [/^fenestra cochlea$/, 'fenestra cochleæ'], [/^levator palpebra\b/, 'levator palpebræ'],
  [/^levator scapula$/, 'levator scapulæ'], [/^ligamentum patella$/, 'ligamentum patellæ'], [/cavernosum urethra$/, 'cavernosum urethræ'], [/^ostium abdominal$/, 'ostium abdominale'],
  [/pre molars$/, 'premolars'], [/semi circular/, 'semicircular'], [/atrio ventricular/, 'atrioventricular'], [/^postero lateral/, 'postero-lateral'], [/^bloodvessel$/, 'blood-vessel'],
  [/^mullerian/, 'müllerian'], [/^mitochondria sheath/, 'mitochondrial sheath'],
];
const PEOPLE = /\b(sertoli|deiters|gudden|cuvier|fallopius|scarpa|douglas|poupart|gimbernat|meckel|wharton|stensen|steno|rivinus|eustachio|highmore|hunter|hesselbach|scarpa|cowper|bartholin|gartner|m[uü]ller|wolff|henle|malpighi|corti|reissner|rosenthal|rolando|sylvius|monro|magendie|burdach|goll|gowers|lissauer|clarke|purkinje|golgi|betz|broca|galen|vater|oddi|wirsung|santorini|spigelius|glisson|peyer|lieberk[uü]hn|brunner|auerbach|meissner|pacini|ruffini|krause|merkel|nissl|ranvier|schwann|bowman|descemet|tenon|zinn|zeis|meibom|schlemm|hovius|petit|cloquet|adam|colles|camper|buck|cooper|bigelow|lister|darwin|langerhans|hassall|marshall|thebesius|valsalva|sharpey|havers|volkmann)\b/g;

function read(group) {
  // A small first letter means this is the end of a name whose beginning was not read.
  if (group.some((l) => l.conf < 0.5) || (/^[a-zæœ]/.test(group[0].text) && group[0].text !== group[0].text.toUpperCase())) return null;
  const raw = group.reduce((t, l) => (t.endsWith('-') ? t.slice(0, -1) + l.text : `${t} ${l.text}`), '').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\s'’-]+$/u.test(raw)) return null;
  const words = [];
  const marks = [];
  for (const [, mark, letters] of raw.toLowerCase().matchAll(/(^|[\s-]+)([^\s-]+)/g)) {
    const whole = words.length ? words.at(-1) + letters : '';
    if (whole.length > 5 && (known.get(whole) ?? 0) > (known.get(letters) ?? 0) * 3) words[words.length - 1] = whole;
    else { words.push(letters); marks.push(mark.includes('-') ? '-' : ' '); }
  }
  words.forEach((w, i) => { words[i] = mend(w); });
  if (words.some((w) => !w)) return null;
  if (words.length === 1 ? PARTIAL.has(words[0]) || words[0].length < 4 || known.get(words[0]) < 5 : false) return null;
  if (JOINS.includes(words[0]) || JOINS.includes(words.at(-1)) || TAILS.includes(words[0])) return null;
  for (let i = 1; i < words.length; i++) if (!((pairs[`${words[i - 1]} ${words[i]}`] ?? 0) >= 2)) return null;
  const text = words.map((w, i) => (i ? marks[i] : '') + w).join('');
  if (NOT_NAMES.has(text)) return null;
  const right = FIXES.reduce((t, [wrong, good]) => t.replace(wrong, good), text);
  return (right[0].toUpperCase() + right.slice(1)).replace(PEOPLE, (name) => name[0].toUpperCase() + name.slice(1));
}

let names = 0;
const out = {};
for (const plate of plates) {
  const image = await loadImage(`plates/${plate.n}.png`);
  const ctx = createCanvas(plate.w, plate.h).getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, plate.w, plate.h);
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, plate.w, plate.h);
  const lum = new Uint8Array(plate.w * plate.h);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
  const labels = analyse(plate, lum);
  const heights = plate.lines.filter((l) => l.conf >= 0.45 && l.w > l.h).map((l) => l.h).sort((a, b) => a - b);
  // k: the names for the key. h: the usual height of the lettering, to say how large to print it.
  // A key that names only a few of the parts is less use than the book's own lettering.
  const named = labels.reduce((n, l) => n + l.b.length, 0);
  const readable = plate.lines.filter((l) => l.conf >= 0.45 && wordsOf(l.text).join('').length > 2).length;
  const enough = labels.length >= 2 && named >= readable * 0.6;
  if (enough) names += labels.length;
  if (heights.length) out[plate.n] = { k: enough ? labels : [], h: heights[heights.length >> 1] };
}
writeFileSync('src/print/anatomy.labels.json', JSON.stringify(out));
console.log(`${plates.length} plates, ${Object.values(out).filter((p) => p.k.length).length} with a key; ${names} names in them`);
