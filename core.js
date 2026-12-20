/* Parsing and printing of JSON and XML, without any dependency. Numbers, escapes and entities are kept exactly as written. */
(function (root) {
  'use strict';

  class ParseError extends Error {
    constructor(message, pos, hint) { super(message); this.pos = pos; this.hint = hint; }
  }

  function position(text, pos) {
    const before = text.slice(0, pos), line = before.split('\n').length;
    return { line, column: pos - (before.lastIndexOf('\n') + 1) + 1 };
  }

  // ---- JSON -------------------------------------------------------------------------------

  const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const WORD = /[A-Za-z_$][\w$-]*/y;
  const CLOSING = { '"': '"', "'": "'", '“': '”', '”': '”', '‘': '’', '«': '»' };
  const WORDS = { True: 'true', False: 'false', None: 'null', undefined: 'null', NaN: 'null', Infinity: 'null', nil: 'null', TRUE: 'true', FALSE: 'false', NULL: 'null' };

  /** With `repair`, common mistakes are corrected and listed in `fixes` instead of raising an error. */
  function parseJson(text, repair = false) {
    const fixes = [];
    let i = 0, depth = 0;
    const fix = (message, pos) => { fixes.push({ message, pos }); };
    const fail = (message, pos = i, hint) => { throw new ParseError(message, pos, hint); };
    const at = re => { re.lastIndex = i; const m = re.exec(text); return m && m[0]; };
    const shown = c => c === undefined ? 'la fin du texte' : c === '\n' ? 'un retour à la ligne' : '« ' + c + ' »';

    function space() {
      for (;;) {
        while (i < text.length && /[\s\uFEFF]/.test(text[i])) i++;
        if (text.startsWith('//', i) || repair && text[i] === '#' || text.startsWith('/*', i)) {
          if (!repair) fail('Les commentaires ne sont pas permis en JSON');
          const block = text[i] === '/' && text[i + 1] === '*', end = text.indexOf(block ? '*/' : '\n', i);
          fix('Commentaire retiré', i);
          i = end < 0 ? text.length : end + (block ? 2 : 0);
        } else return;
      }
    }

    function string() {
      const start = i, close = CLOSING[text[i]];
      if (text[i] !== '"') {
        if (!repair) fail('Les textes doivent être entre guillemets doubles', i, 'Remplace ' + text[i] + ' par "');
        fix('Guillemets remplacés par "', i);
      }
      let raw = '"';
      for (i++; ; i++) {
        const c = text[i];
        if (c === undefined) fail('Texte jamais fermé : il manque un guillemet', start);
        if (c === close) { i++; return { t: 'str', raw: raw + '"' }; }
        if (c === '\\') {
          const n = text[i + 1];
          if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) { raw += text.slice(i, i + 6); i += 5; }
          else if (n !== undefined && '"\\/bfnrt'.includes(n)) { raw += c + n; i++; }
          else if (repair) { fix('Échappement invalide corrigé', i); if (n === "'" || n === '\n') { raw += n === "'" ? n : ''; i++; } else raw += '\\\\'; }
          else fail('Échappement invalide : \\' + (n || ''), i, 'Pour écrire une barre oblique inverse, double-la : \\\\');
        } else if (c === '"') raw += '\\"';
        else if (c < ' ') {
          if (!repair) fail(c === '\n' ? 'Retour à la ligne dans un texte' : 'Caractère de contrôle dans un texte', i, c === '\n' ? 'Il manque sûrement un guillemet sur cette ligne. Sinon, écris \\n' : undefined);
          fix('Caractère spécial échappé', i);
          raw += c === '\n' ? '\\n' : c === '\t' ? '\\t' : c === '\r' ? '\\r' : '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0');
        } else raw += c;
      }
    }

    function value() {
      space();
      const pos = i, node = read();
      node.pos = pos;
      return node;
    }

    function read() {
      const start = i, c = text[i];
      if (c === '{' || c === '[') {
        if (++depth > 2000) fail('Plus de 2000 niveaux imbriqués');
        const node = container(c === '{');
        depth--;
        return node;
      }
      if (c in CLOSING) return string();
      const n = at(NUMBER);
      if (n && !(repair ? /[\w.:\/+-]/ : /[\w.]/).test(text[i + n.length] || '')) { i += n.length; return { t: 'num', raw: n }; }
      const w = at(WORD);
      if (w === 'true' || w === 'false' || w === 'null') { i += w.length; return { t: 'lit', raw: w }; }
      if (repair) {
        if (w && Object.hasOwn(WORDS, w)) { fix(w + ' remplacé par ' + WORDS[w], i); i += w.length; return { t: 'lit', raw: WORDS[w] }; }
        const loose = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?![\w.:\/+-])/y, l = at(loose);
        if (l) {
          const raw = l.replace('+', l[0] === '+' ? '' : '+').replace(/^(-?)0+(?=\d)/, '$1').replace(/^(-?)\./, '$10.').replace(/\.(?=$|e)/i, '');
          fix('Nombre corrigé : ' + l + ' devient ' + raw, i); i += l.length; return { t: 'num', raw };
        }
        const bare = at(/[^\s,:{}\[\]"'][^\n,{}\[\]"']*/y);
        if (bare) { fix('Guillemets ajoutés autour de ' + bare.trim(), i); i += bare.length; return { t: 'str', raw: JSON.stringify(bare.trim()) }; }
      }
      if (c === undefined) fail('Le texte s’arrête trop tôt : il manque une valeur', start);
      if (w) fail('Mot inattendu : ' + w, i, Object.hasOwn(WORDS, w) ? 'En JSON, on écrit ' + WORDS[w] : 'Un texte doit être entre guillemets doubles');
      if (/[\d.+-]/.test(c)) fail('Nombre invalide', i, 'Pas de zéro au début, pas de + devant, et un chiffre après le point');
      fail('Valeur attendue, mais ' + shown(c) + ' trouvé');
    }

    function container(object) {
      const open = i++, close = object ? '}' : ']', items = [];
      for (;;) {
        space();
        if (text[i] === close) { i++; return { t: object ? 'obj' : 'arr', items }; }
        if (text[i] === undefined) {
          if (!repair) fail('Il manque ' + close + ' pour fermer ' + text[open], open);
          fix(close + ' ajouté à la fin', text.length); return { t: object ? 'obj' : 'arr', items };
        }
        if (text[i] === ',' && repair) { fix('Virgule en trop retirée', i); i++; continue; }
        if (object) {
          let key;
          if (text[i] in CLOSING) key = string();
          else {
            const w = at(WORD) || repair && at(/[\w.-]+/y);
            if (!w || !repair) fail(w ? 'Le nom ' + w + ' doit être entre guillemets doubles' : 'Nom attendu, mais ' + shown(text[i]) + ' trouvé', i, w ? '"' + w + '"' : undefined);
            fix('Guillemets ajoutés autour de ' + w, i); i += w.length; key = { t: 'str', raw: JSON.stringify(w) };
          }
          space();
          if (text[i] === ':') i++;
          else if (repair && text[i] === '=') { i += text[i + 1] === '>' ? 2 : 1; fix('= remplacé par :', i - 1); }
          else fail('Il manque : après le nom ' + key.raw);
          items.push({ key: key.raw, value: value() });
        } else items.push({ value: value() });
        const end = i;
        space();
        if (text[i] === ',') {
          const comma = i++;
          space();
          if (text[i] === close) { if (!repair) fail('Virgule en trop avant ' + close, comma); fix('Virgule en trop retirée', comma); }
        } else if (text[i] !== close && text[i] !== undefined) {
          if (!repair) fail('Il manque une virgule', end, 'Après la valeur précédente');
          if (text[i] === '}' || text[i] === ']') { fix(close + ' ajouté', i); return { t: object ? 'obj' : 'arr', items }; }
          fix('Virgule ajoutée', end);
        }
      }
    }

    const tree = value();
    space();
    if (repair && text[i] === ';') { fix('Point-virgule retiré', i); i++; space(); }
    if (i < text.length) {
      // One JSON value per line, as in log files.
      if (repair || /^[{\[]/.test(text[i])) {
        const items = [{ value: tree }];
        if (!repair) fail('Plusieurs valeurs JSON à la suite', i, 'Répare pour les réunir dans un tableau');
        fix('Plusieurs valeurs réunies dans un tableau', i);
        while (i < text.length) { const from = i; if (/[,}\]]/.test(text[i])) { fix('« ' + text[i] + ' » en trop retiré', i); i++; } else items.push({ value: value() }); space(); if (i === from) break; }
        return { tree: items.length > 1 ? { t: 'arr', items } : tree, fixes };
      }
      fail('Texte en trop après la fin du JSON : ' + shown(text[i]));
    }
    return { tree, fixes };
  }

  function sortKeys(n) {
    if (!n.items) return n;
    const items = n.items.map(e => ({ key: e.key, value: sortKeys(e.value) }));
    if (n.t === 'obj') items.sort((a, b) => { const x = JSON.parse(a.key), y = JSON.parse(b.key); return x < y ? -1 : x > y ? 1 : 0; });
    return { t: n.t, items, pos: n.pos };
  }

  /** @param unit indentation, or '' for a single line; @param width simple lists shorter than this stay on one line */
  function printJson(tree, unit = '  ', width = 0) {
    const out = [];
    const flat = n => n.items ? (n.t === 'obj' ? '{' : '[') + n.items.map(e => (e.key ? e.key + ':' : '') + flat(e.value)).join(',') + (n.t === 'obj' ? '}' : ']') : n.raw;
    if (!unit) return flat(tree);
    const write = (n, pad) => {
      if (!n.items) { out.push(n.raw); return; }
      const [a, b] = n.t === 'obj' ? '{}' : '[]';
      if (!n.items.length) { out.push(a + b); return; }
      if (n.t === 'arr' && n.items.every(e => !e.value.items)) {
        const line = '[' + n.items.map(e => e.value.raw).join(', ') + ']';
        if (line.length <= width) { out.push(line); return; }
      }
      const inner = pad + unit;
      out.push(a + '\n');
      n.items.forEach((e, k) => { out.push(inner + (e.key ? e.key + ': ' : '')); write(e.value, inner); out.push(k < n.items.length - 1 ? ',\n' : '\n'); });
      out.push(pad + b);
    };
    write(tree, '');
    return out.join('');
  }

  // ---- XML --------------------------------------------------------------------------------

  const NAME = /[\p{L}_:][\p{L}\p{N}_:.\-·]*/uy;

  function parseXml(text) {
    let i = text.charCodeAt(0) === 0xFEFF ? 1 : 0;
    const fail = (message, pos = i, hint) => { throw new ParseError(message, pos, hint); };
    const name = what => { NAME.lastIndex = i; const m = NAME.exec(text); if (!m) fail(what + ' attendu'); i += m[0].length; return m[0]; };
    const until = (end, what) => { const e = text.indexOf(end, i), start = i; if (e < 0) fail(what + ' jamais fermé : il manque ' + end); i = e + end.length; return text.slice(start, i); };
    const space = () => { const s = i; while (/\s/.test(text[i] || '')) i++; return i > s; };
    const doc = { t: 'doc', items: [] }, stack = [doc];
    const begin = i;
    while (i < text.length) {
      const top = stack[stack.length - 1], start = i;
      if (text[i] !== '<') {
        const e = text.indexOf('<', i), raw = text.slice(i, e < 0 ? text.length : e);
        const amp = raw.search(/&(?!(?:[\p{L}_:][\p{L}\p{N}_:.\-]*|#\d+|#x[0-9a-fA-F]+);)/u);
        if (amp >= 0) fail('Le caractère & doit être écrit &amp;', i + amp);
        if (top === doc && raw.trim()) fail('Texte en dehors de l’élément principal', i + raw.search(/\S/));
        if (top !== doc) top.items.push({ t: 'text', raw });
        i += raw.length;
      } else if (text.startsWith('<!--', i)) top.items.push({ t: 'comment', raw: until('-->', 'Commentaire') });
      else if (text.startsWith('<![CDATA[', i)) { if (top === doc) fail('CDATA en dehors de l’élément principal'); top.items.push({ t: 'cdata', raw: until(']]>', 'CDATA') }); }
      else if (text.startsWith('<?', i)) {
        if (/^<\?xml\s/i.test(text.slice(i, i + 6)) && i !== begin) fail('La déclaration <?xml … ?> doit être tout au début', i, 'Retire ce qui la précède, même un espace');
        top.items.push({ t: 'pi', raw: until('?>', 'Instruction') });
      } else if (text.startsWith('<!', i)) {
        // The internal subset of a DOCTYPE may contain > characters.
        let depth = 0, quote = '';
        for (; i < text.length; i++) {
          const c = text[i];
          if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c; else if (c === '[') depth++; else if (c === ']') depth--; else if (c === '>' && depth === 0) break;
        }
        if (i >= text.length) fail('DOCTYPE jamais fermé', start);
        top.items.push({ t: 'doctype', raw: text.slice(start, ++i) });
      } else if (text[i + 1] === '/') {
        i += 2;
        const n = name('Nom de balise');
        space();
        if (text[i] !== '>') fail('Il manque > à la fin de </' + n);
        i++;
        if (top === doc) fail('Balise de fin sans début : </' + n + '>', start);
        if (top.name !== n) fail('</' + n + '> trouvé, mais <' + top.name + '> est encore ouvert', start, '<' + top.name + '> a été ouvert ligne ' + position(text, top.pos).line);
        stack.pop();
      } else {
        i++;
        const el = { t: 'el', name: name('Nom de balise'), attrs: [], items: [], pos: start };
        if (top === doc && doc.items.some(x => x.t === 'el')) fail('Un document XML n’a qu’un seul élément principal', start, '<' + el.name + '> est le deuxième');
        for (;;) {
          const gap = space(), c = text[i];
          if (c === undefined) fail('Balise <' + el.name + ' jamais fermée', start);
          if (c === '>' || text.startsWith('/>', i)) break;
          if (!gap) fail('Il manque un espace entre les attributs');
          const from = i, n = name('Nom d’attribut');
          if (el.attrs.some(a => a.name === n)) fail('Attribut en double : ' + n, from);
          space();
          if (text[i] !== '=') fail('L’attribut ' + n + ' n’a pas de valeur');
          i++; space();
          const q = text[i];
          if (q !== '"' && q !== "'") fail('La valeur de ' + n + ' doit être entre guillemets');
          const e = text.indexOf(q, i + 1);
          if (e < 0) fail('Valeur de ' + n + ' jamais fermée');
          const raw = text.slice(i, e + 1);
          if (raw.includes('<')) fail('Le caractère < doit être écrit &lt; dans un attribut', i + raw.indexOf('<'), 'Ou il manque un guillemet de fin pour ' + n);
          const amp = raw.search(/&(?!(?:[\p{L}_:][\p{L}\p{N}_:.\-]*|#\d+|#x[0-9a-fA-F]+);)/u);
          if (amp >= 0) fail('Le caractère & doit être écrit &amp;', i + amp);
          el.attrs.push({ name: n, raw });
          i = e + 1;
        }
        top.items.push(el);
        if (text[i] === '/') { el.closed = true; i += 2; } else { i++; stack.push(el); }
      }
    }
    if (stack.length > 1) { const o = stack[stack.length - 1]; fail('<' + o.name + '> n’est jamais fermé', o.pos, 'Ajoute </' + o.name + '>'); }
    if (!doc.items.some(x => x.t === 'el')) fail('Aucun élément XML trouvé', 0);
    return { tree: doc, fixes: [] };
  }

  const blank = n => n.t === 'text' && !n.raw.trim();
  /** Text next to elements: adding spaces there would change the content. */
  const mixed = el => el.items.some(n => n.t === 'cdata' || n.t === 'text' && n.raw.trim()) || el.attrs.some(a => a.name === 'xml:space' && a.raw.slice(1, -1) === 'preserve');
  const tag = (el, sep = ' ') => '<' + el.name + el.attrs.map(a => sep + a.name + '=' + a.raw).join('');

  function rawXml(n) { return n.t !== 'el' ? n.raw : tag(n) + (n.items.length ? '>' + n.items.map(rawXml).join('') + '</' + n.name + '>' : '/>'); }

  function printXml(doc, unit = '  ', width = 120) {
    const nl = unit ? '\n' : '', out = [];
    const write = (n, pad) => {
      if (n.t !== 'el') { out.push(pad + n.raw.trim() + nl); return; }
      const items = n.items.filter(c => !blank(c));
      let open = tag(n);
      if (unit && pad.length + open.length > width && n.attrs.length > 1) open = tag(n, '\n' + pad + unit + unit);
      if (mixed(n)) {
        const only = items.length === 1 && items[0].t === 'text' && !n.attrs.some(a => a.name === 'xml:space') && !items[0].raw.trim().includes('\n');
        out.push(pad + open + '>' + (only && unit ? items[0].raw.trim() : n.items.map(rawXml).join('')) + '</' + n.name + '>' + nl);
      } else if (!items.length) out.push(pad + open + '/>' + nl);
      else { out.push(pad + open + '>' + nl); items.forEach(c => write(c, pad + unit)); out.push(pad + '</' + n.name + '>' + nl); }
    };
    doc.items.forEach(n => write(n, ''));
    return out.join('').trimEnd();
  }

  // ---- Both -------------------------------------------------------------------------------

  const detect = text => /^[\s\uFEFF]*</.test(text) ? 'xml' : 'json';

  /** JSON or XML stored inside a string, as found in logs: "{\"a\":1}". Returns null when there is none. */
  function unwrap(text) {
    const s = text.trim();
    for (const quoted of [s, '"' + s + '"']) {
      if (quoted !== s && !/^[{\[<][^]*\\["n]/.test(s)) continue;
      try { const v = JSON.parse(quoted); if (typeof v === 'string' && /^\s*[{\[<]/.test(v)) return v; } catch { /* not a string */ }
    }
    return null;
  }

  function stats(tree) {
    let count = 0, depth = 0;
    (function walk(n, d) { if (n.t !== 'doc' && !blank(n)) count++; depth = Math.max(depth, d); (n.items || []).forEach(e => walk(e.value || e, d + 1)); })(tree, 0);
    return { count, depth };
  }

  const api = { ParseError, position, parseJson, printJson, sortKeys, parseXml, printXml, rawXml, blank, mixed, detect, unwrap, stats };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Formatter = api;
})(typeof self !== 'undefined' ? self : this);
