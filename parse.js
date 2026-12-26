// Turns a two-column PDF or Word file (or pasted text) into cards {a, b}.
(function (root) {
  const HEAD = /^(anglais|français|francais|english|french|espagnol|allemand|italien|latin|mots?|words?|vocabulaire|vocabulary|traductions?|translations?|d[ée]finitions?|concepts?|notions?|termes?|terms?|questions?|r[ée]ponses?|significations?|meanings?|sens)$/i;
  const clean = s => s.replace(/\s+/g, ' ').trim();
  const isHead = r => HEAD.test(clean(r.b)) && HEAD.test(clean(r.a).split(' ').pop());
  // Takes the title rows out and keeps the first one as the column names.
  function noHeads(rows) {
    const h = rows.find(isHead);
    return { rows: rows.filter(r => !isHead(r)), cols: h ? [clean(h.a).split(' ').pop(), clean(h.b)] : null };
  }
  const median = l => l.length ? [...l].sort((x, y) => x - y)[l.length >> 1] : 0;

  // items: {s, x, y, w, h}, y going down. Returns visual lines.
  function toLines(items) {
    const lines = [];
    for (const it of items.filter(i => i.s.trim()).sort((p, q) => p.y - q.y || p.x - q.x)) {
      const l = lines[lines.length - 1];
      if (l && Math.abs(it.y - l.y) < 0.4 * Math.max(it.h, l.h)) l.items.push(it);
      else lines.push({ y: it.y, h: it.h, items: [it] });
    }
    for (const l of lines) l.items.sort((p, q) => p.x - q.x);
    return lines;
  }
  function join(items) {
    let out = '', end = null;
    for (const i of items) {
      if (end !== null && i.x - end > 0.12 * i.h) out += ' ';
      out += i.s; end = i.x + i.w;
    }
    return clean(out);
  }
  // The x where the right column starts, with a score.
  function findSplit(lines) {
    const xs = [...new Set(lines.flatMap(l => l.items.slice(1).map(i => Math.round(i.x))))];
    let best = { x: null, score: 0, both: 0 };
    for (const c of xs) {
      const x = c - 1.5;
      let both = 0, score = 0;
      for (const l of lines) {
        const L = l.items.filter(i => i.x < x), R = l.items.filter(i => i.x >= x);
        const end = Math.max(-1e9, ...L.map(i => i.x + i.w));
        if (end > x + 2) { score -= 2; continue; }
        if (!L.length || !R.length) continue;
        both++; score += 1;
        if (Math.abs(R[0].x - c) < 2) score += 0.5;
        if (R[0].x - end < 0.6 * l.h) score -= 1.5;
      }
      if (score > best.score) best = { x, score, both };
    }
    return best;
  }
  function pageRows(lines, x, skipped) {
    const ls = [];
    for (const l of lines) {
      const L = l.items.filter(i => i.x < x), R = l.items.filter(i => i.x >= x);
      const crosses = L.some(i => i.x + i.w > x + 2);
      const o = { y: l.y, h: l.h, a: join(L), b: join(R) };
      if (crosses) { o.skip = true; o.text = join(l.items); }
      else if (/^(page\s*)?[-–]?\s*\d+\s*[-–]?(\s*(\/|sur|of)\s*\d+)?$/i.test(clean(o.a + ' ' + o.b)) && !(o.a && o.b)) { o.skip = true; o.text = null; }
      ls.push(o);
    }
    // Rows separated by white space (table cells whose text wraps)?
    const gaps = [];
    for (let i = 1; i < ls.length; i++) if (!ls[i].skip && !ls[i - 1].skip) gaps.push((ls[i].y - ls[i - 1].y) / median([ls[i].h, ls[i - 1].h]));
    const uniq = [...gaps].sort((p, q) => p - q);
    let chosen = null;
    for (let i = 1; i < uniq.length; i++) {
      if (uniq[i] / uniq[i - 1] < 1.15) continue;
      const cut = (uniq[i] + uniq[i - 1]) / 2, blocks = [];
      let prev = null;
      for (const l of ls) {
        if (l.skip) { prev = null; continue; }
        if (!prev || (l.y - prev.y) / median([l.h, prev.h]) > cut) blocks.push([]);
        blocks[blocks.length - 1].push(l); prev = l;
      }
      const full = blocks.filter(b => b.some(l => l.a) && b.some(l => l.b));
      const bothLines = full.reduce((n, b) => n + b.filter(l => l.a && l.b).length, 0);
      if (full.length >= 2 && full.length >= 0.75 * blocks.length && bothLines <= 1.6 * full.length) {
        const score = full.length - 2 * (blocks.length - full.length);
        if (!chosen || score > chosen.score) chosen = { score, blocks };
      }
    }
    const rows = [];
    for (const l of ls) if (l.skip && l.text) skipped.push(l.text);
    if (chosen) {
      for (const b of chosen.blocks) {
        const r = { a: clean(b.map(l => l.a).join(' ')), b: clean(b.map(l => l.b).join(' ')) };
        if (r.a && r.b) rows.push(r); else skipped.push(r.a || r.b);
      }
      return rows;
    }
    // Otherwise each line with both columns starts a card; a lone side continues it.
    let cur = null, last = null;
    for (const l of ls) {
      if (l.skip) { cur = null; continue; }
      if (l.a && l.b) { cur = { a: l.a, b: l.b }; rows.push(cur); }
      else if (cur && (l.y - last.y) < 2.2 * l.h) { cur.a = clean(cur.a + ' ' + l.a); cur.b = clean(cur.b + ' ' + l.b); }
      else { skipped.push(l.a || l.b); cur = null; }
      last = l;
    }
    return rows;
  }

  // One line of text -> a card, using the first separator that fits.
  function splitLine(t) {
    for (const re of [/\t+/, /\s*[;|]\s*/, /\s+[=→]\s*|\s+->\s*/, /\s+[–—-]\s+/, /\s*:\s+/, /\s{3,}/]) {
      const m = re.exec(t);
      if (m && m.index > 0) {
        const a = clean(t.slice(0, m.index)), b = clean(t.slice(m.index + m[0].length));
        if (a && b) return { a, b };
      }
    }
    return null;
  }
  function fromText(text) {
    const rows = [], skipped = [];
    for (const raw of text.split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const r = splitLine(raw.trim());
      if (r) rows.push(r); else skipped.push(clean(raw));
    }
    return { ...noHeads(rows), skipped };
  }
  function fromPages(pages) {
    const all = pages.map(toLines), rows = [], skipped = [];
    const splits = all.map(findSplit);
    const main = splits.reduce((p, q) => q.score > p.score ? q : p, { x: null, score: 0, both: 0 });
    const total = all.reduce((n, l) => n + l.length, 0);
    const chars = pages.flat().reduce((n, i) => n + i.s.trim().length, 0);
    if (chars < 8) return { rows, skipped, scanned: true };
    if (main.x !== null) all.forEach((lines, i) => rows.push(...pageRows(lines, splits[i].both >= 3 ? splits[i].x : main.x, skipped)));
    const { rows: kept, cols } = noHeads(rows);
    // No real columns: "word : translation" on each line.
    const text = fromText(all.flat().map(l => join(l.items)).join('\n'));
    if (text.rows.length > kept.length && text.rows.length >= 0.5 * total) return text;
    return { rows: kept, cols, skipped };
  }
  async function fromPdf(pdfjsLib, data, onPage) {
    const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      onPage && onPage(n, doc.numPages);
      const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      pages.push(tc.items.filter(i => i.str).map(i => {
        const t = pdfjsLib.Util.transform(vp.transform, i.transform);
        return { s: i.str, x: t[4], y: t[5], w: i.width, h: Math.hypot(t[2], t[3]) || 10 };
      }));
    }
    return fromPages(pages);
  }
  // Word: unzip word/document.xml, one card per table row. Merged rows are section titles.
  async function unzip(buf, name) {
    const v = new DataView(buf), dec = new TextDecoder();
    let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('not a zip');
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n > 0; n--) {
      const nl = v.getUint16(p + 28, true), size = v.getUint32(p + 20, true), at = v.getUint32(p + 42, true);
      if (dec.decode(new Uint8Array(buf, p + 46, nl)) === name) {
        const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
        const raw = new Blob([new Uint8Array(buf, start, size)]);
        if (v.getUint16(p + 10, true) === 0) return raw.text();
        return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      }
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    throw new Error('no ' + name);
  }
  async function fromDocx(buf) {
    const xml = new DOMParser().parseFromString(await unzip(buf, 'word/document.xml'), 'application/xml');
    const kids = (el, n) => [...el.children].filter(c => c.localName === n);
    const text = el => [...el.getElementsByTagName('*')].map(c => c.localName === 't' ? c.textContent : c.localName === 'tab' && c.parentNode.localName === 'r' ? '\t' : c.localName === 'br' ? ' ' : '').join('');
    const rows = [], skipped = [], body = xml.documentElement.children[0];
    for (const tbl of kids(body, 'tbl')) for (const tr of kids(tbl, 'tr')) {
      const cells = kids(tr, 'tc').map(c => clean(kids(c, 'p').map(text).join(' ')));
      const [a, b] = cells;
      if (a && b) rows.push({ a, b }); else if (cells.some(Boolean)) skipped.push(cells.filter(Boolean).join(' '));
    }
    if (rows.length) return { ...noHeads(rows), skipped };
    return fromText(kids(body, 'p').map(text).join('\n'));
  }
  root.Parse = { fromPdf, fromDocx, fromText, fromPages };
})(typeof window === 'undefined' ? module.exports : window);
