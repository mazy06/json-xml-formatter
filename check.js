/* Comparison of two documents, and validation against a JSON Schema, on the trees built by core.js. */
(function (root) {
  'use strict';
  const F = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Formatter;

  const step = key => { const k = JSON.parse(key); return /^[A-Za-z_]\w*$/.test(k) ? '.' + k : '[' + JSON.stringify(k) + ']'; };

  /** The same text for equal numbers, without rounding: 1.10, 1.1 and 11e-1 give the same result. */
  function number(raw) {
    const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw), digits = (m[2] + (m[3] || '')).replace(/^0+/, ''), short = digits.replace(/0+$/, '');
    return short ? m[1] + short + 'e' + (BigInt(m[4] || 0) - BigInt((m[3] || '').length) + BigInt(digits.length - short.length)) : '0';
  }
  const fields = n => new Map(n.items.map(e => [JSON.parse(e.key), e]));
  const cache = new WeakMap();
  /** A text that is equal for two equal values, whatever the order of the keys. */
  function canon(n) {
    let c = cache.get(n);
    if (c === undefined) {
      c = n.t === 'num' ? number(n.raw) : n.t === 'str' ? JSON.stringify(JSON.parse(n.raw)) : n.t === 'lit' ? n.raw
        : n.t === 'arr' ? '[' + n.items.map(e => canon(e.value)).join() + ']'
        : n.t === 'obj' ? '{' + [...fields(n)].map(([k, e]) => JSON.stringify(k) + ':' + canon(e.value)).sort().join() + '}'
        : '<' + n.name + attributes(n).map(a => ' ' + a.name + '=' + JSON.stringify(a.value)).sort().join('') + '>' + JSON.stringify(content(n)) + elements(n).map(canon).join('') + '</>';
      cache.set(n, c);
    }
    return c;
  }

  const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const decode = s => s.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(\w+));/g, (m, h, d, n) => { const c = h ? parseInt(h, 16) : +d; return n ? ENTITIES[n] ?? m : c <= 0x10FFFF ? String.fromCodePoint(c) : m; });
  const attributes = n => n.attrs.map(a => ({ name: a.name, value: decode(a.raw.slice(1, -1)) }));
  const elements = n => n.items.filter(c => c.t === 'el');
  const content = n => n.items.map(c => c.t === 'text' ? decode(c.raw) : c.t === 'cdata' ? c.raw.slice(9, -3) : '').join('').trim();

  /** What names an item of a list: its id, so that a changed item is compared with its older self. */
  function identity(n) {
    if (n.t === 'obj') { const f = fields(n); for (const k of ['id', '_id', 'uuid', 'key', 'code', 'name']) if (f.has(k) && !f.get(k).value.items) return k + '=' + canon(f.get(k).value); }
    if (n.t === 'el') { const a = attributes(n); for (const k of ['id', 'key', 'name']) { const f = a.find(x => x.name === k); if (f) return n.name + ' ' + k + '=' + f.value; } }
    return null;
  }

  /** Pairs of positions [i, j] of the items that correspond to each other; the others were added or removed. */
  function align(a, b, anyOrder) {
    const pairs = [], usedA = new Set(), usedB = new Set(), pair = (i, j) => { pairs.push([i, j]); usedA.add(i); usedB.add(j); };
    if (anyOrder) {
      const left = new Map();
      b.forEach((n, j) => { const c = canon(n); left.has(c) ? left.get(c).push(j) : left.set(c, [j]); });
      a.forEach((n, i) => { const same = left.get(canon(n)); if (same && same.length) pair(i, same.shift()); });
    } else {
      let s = 0, e = 0;
      while (s < a.length && s < b.length && canon(a[s]) === canon(b[s])) { pair(s, s); s++; }
      while (e < a.length - s && e < b.length - s && canon(a[a.length - 1 - e]) === canon(b[b.length - 1 - e])) { pair(a.length - 1 - e, b.length - 1 - e); e++; }
      const n = a.length - s - e, m = b.length - s - e;
      // Longest common subsequence, unless the lists are too long for the page to stay usable.
      if (n && m && n * m <= 4e6) {
        const w = m + 1, best = new Uint32Array((n + 1) * w);
        for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i * w + j] = canon(a[s + i]) === canon(b[s + j]) ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
        for (let i = 0, j = 0; i < n && j < m;) { if (canon(a[s + i]) === canon(b[s + j])) pair(s + i++, s + j++); else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++; else j++; }
      }
    }
    const ids = new Map();
    b.forEach((n, j) => { const id = usedB.has(j) ? null : identity(n); if (id && !ids.has(id)) ids.set(id, j); });
    a.forEach((n, i) => { const id = usedA.has(i) ? null : identity(n); if (id && ids.has(id) && !usedB.has(ids.get(id))) pair(i, ids.get(id)); });
    // The others are paired in order between two known pairs, when they are of the same kind.
    const known = anyOrder ? [] : [...pairs].sort((x, y) => x[0] - y[0]);
    const kind = n => n.t === 'el' ? n.name : n.items ? n.t : 'value', clash = (x, y) => { const p = identity(x), q = identity(y); return p && q && p !== q; };
    const slot = (k, side) => { let c = 0; for (const p of known) { if (p[side] < k) c++; else if (side === 0) break; } return c; };
    const slots = new Map();
    if (b.length <= 5000) b.forEach((n, j) => { if (usedB.has(j)) return; const key = slot(j, 1) + kind(n); slots.has(key) ? slots.get(key).push(j) : slots.set(key, [j]); });
    if (b.length <= 5000) a.forEach((n, i) => { if (usedA.has(i)) return; const free = slots.get(slot(i, 0) + kind(n)); const at = free ? free.findIndex(j => !clash(n, b[j])) : -1; if (at >= 0) pair(i, free.splice(at, 1)[0]); });
    return { pairs: pairs.sort((x, y) => x[0] - y[0]), removed: a.map((_, i) => i).filter(i => !usedA.has(i)), added: b.map((_, j) => j).filter(j => !usedB.has(j)) };
  }

  /** Differences from the first document to the second: [{kind: 'added'|'removed'|'changed', path, before, after, pos, otherPos}] */
  function compare(first, second, { anyOrder = false } = {}) {
    const out = [], show = n => n.t === 'el' ? F.rawXml(n) : F.printJson(n, '');
    const gone = (n, path) => out.push({ kind: 'removed', path, before: show(n), pos: n.pos });
    const added = (n, path) => out.push({ kind: 'added', path, after: show(n), otherPos: n.pos });
    const changed = (path, before, after, a, b) => out.push({ kind: 'changed', path, before, after, pos: a.pos, otherPos: b.pos });

    function json(a, b, path) {
      if (canon(a) === canon(b)) return;
      if (a.t === 'obj' && b.t === 'obj') {
        const x = fields(a), y = fields(b);
        for (const [k, e] of x) if (y.has(k)) json(e.value, y.get(k).value, path + step(e.key)); else gone(e.value, path + step(e.key));
        for (const [k, e] of y) if (!x.has(k)) added(e.value, path + step(e.key));
      } else if (a.t === 'arr' && b.t === 'arr') {
        const x = a.items.map(e => e.value), y = b.items.map(e => e.value), r = align(x, y, anyOrder);
        r.pairs.forEach(([i, j]) => json(x[i], y[j], path + '[' + i + ']'));
        r.removed.forEach(i => gone(x[i], path + '[' + i + ']'));
        r.added.forEach(j => added(y[j], path + '[' + j + ']'));
      } else changed(path, show(a), show(b), a, b);
    }
    function xml(a, b, path) {
      if (canon(a) === canon(b)) return;
      const x = new Map(attributes(a).map(t => [t.name, t.value])), y = new Map(attributes(b).map(t => [t.name, t.value]));
      for (const [k, v] of x) if (!y.has(k)) out.push({ kind: 'removed', path: path + '/@' + k, before: v, pos: a.pos }); else if (y.get(k) !== v) changed(path + '/@' + k, v, y.get(k), a, b);
      for (const [k, v] of y) if (!x.has(k)) out.push({ kind: 'added', path: path + '/@' + k, after: v, otherPos: b.pos });
      if (content(a) !== content(b)) changed(path + '/text()', content(a), content(b), a, b);
      const p = elements(a), q = elements(b), r = align(p, q, anyOrder);
      const at = (list, i) => { const same = list.filter(n => n.name === list[i].name); return path + '/' + list[i].name + (same.length > 1 ? '[' + (same.indexOf(list[i]) + 1) + ']' : ''); };
      r.pairs.forEach(([i, j]) => xml(p[i], q[j], at(p, i)));
      r.removed.forEach(i => gone(p[i], at(p, i)));
      r.added.forEach(j => added(q[j], at(q, j)));
    }
    if (first.t === 'doc' !== (second.t === 'doc')) throw new Error('Les deux textes doivent être du même format');
    if (first.t === 'doc') {
      const a = elements(first)[0], b = elements(second)[0];
      if (a.name === b.name) xml(a, b, '/' + a.name); else { gone(a, '/' + a.name); added(b, '/' + b.name); }
    } else json(first, second, '$');
    return out;
  }

  // ---- JSON Schema --------------------------------------------------------------------------

  const FORMATS = {
    'date-time': /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[Tt]([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/,
    date: { test: s => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s) },
    time: /^([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?([Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/,
    email: /^[^\s@]+@[^\s@]+$/, uuid: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, uri: /^[a-z][a-z0-9+.-]*:[^\s<>"{}|\\^`]*$/i,
    ipv4: /^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(?!$)|$)){4}$/, hostname: /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i,
    regex: { test: s => { try { new RegExp(s, 'u'); return true; } catch { return false; } } },
  };
  const KNOWN = new Set(('$schema $id id $ref $defs definitions $comment $anchor $vocabulary title description default examples example deprecated readOnly writeOnly type enum const properties required additionalProperties patternProperties propertyNames minProperties maxProperties items prefixItems additionalItems contains minContains maxContains minItems maxItems uniqueItems minLength maxLength pattern format minimum maximum exclusiveMinimum exclusiveMaximum multipleOf allOf anyOf oneOf not if then else dependentRequired dependentSchemas dependencies contentEncoding contentMediaType nullable').split(' '));
  const TYPES = { object: 'un objet', array: 'une liste', string: 'un texte', number: 'un nombre', integer: 'un nombre entier', boolean: 'vrai ou faux', null: 'null' };

  /** @returns {errors: [{path, pos, message}], ignored: schema keywords that are not checked} */
  function validate(tree, schemaTree) {
    const schema = JSON.parse(F.printJson(schemaTree, '')), ignored = new Set(), plural = (n, s) => n + ' ' + s + (n > 1 ? 's' : '');
    const compiled = new Map();
    const regex = p => { if (!compiled.has(p)) { let r = null; for (const f of ['u', '']) try { r = new RegExp(p, f); break; } catch { /* next */ } if (!r) ignored.add('pattern ' + p); compiled.set(p, r || { test: () => true }); } return compiled.get(p); };
    const same = v => canon(F.parseJson(JSON.stringify(v)).tree);
    const typeOf = n => n.t === 'obj' ? 'object' : n.t === 'arr' ? 'array' : n.t === 'str' ? 'string' : n.t === 'num' ? 'number' : n.raw === 'null' ? 'null' : 'boolean';
    const whole = raw => { const c = number(raw); return c === '0' || BigInt(c.split('e')[1]) >= 0n; };

    function resolve(ref) {
      if (ref === '#') return schema;
      if (ref.startsWith('#/')) {
        let s = schema;
        for (const part of ref.slice(2).split('/')) { let k; try { k = decodeURIComponent(part); } catch { k = part; } s = s !== null && typeof s === 'object' ? s[k.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined; }
        if (s === undefined) throw new Error('Référence introuvable dans le schéma : ' + ref);
        return s;
      }
      let found;
      (function look(s) { if (found || !s || typeof s !== 'object') return; if (s.$id === ref || s.$anchor && '#' + s.$anchor === ref) found = s; else Object.values(s).forEach(look); })(schema);
      if (!found) ignored.add('$ref ' + ref);
      return found ?? true;
    }

    function check(n, s, path, depth = 0) {
      const errors = [], fail = (message, at = n, p = path) => errors.push({ path: p, pos: at.pos, message });
      if (s === true) return errors;
      if (s === false) { fail('Aucune valeur n’est permise ici'); return errors; }
      if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('Le schéma contient une règle invalide, près de ' + path);
      if (depth > 400) throw new Error('Le schéma se référence lui-même sans fin');
      const has = k => Object.hasOwn(s, k), sub = (node, rule, p) => errors.push(...check(node, rule, p, depth + 1)), ok = (node, rule) => !check(node, rule, path, depth + 1).length;
      for (const k of Object.keys(s)) if (!KNOWN.has(k)) ignored.add(k);
      if (has('$ref')) sub(n, resolve(s.$ref), path);
      const type = typeOf(n);
      if (has('type')) {
        const wanted = [].concat(s.type), fits = t => t === type || t === 'integer' && type === 'number' && whole(n.raw);
        if (!wanted.some(fits) && !(s.nullable === true && type === 'null')) { fail('Le type attendu est ' + wanted.map(t => TYPES[t] || t).join(' ou ') + ', mais c’est ' + TYPES[type]); return errors; }
      }
      if (has('const') && same(s.const) !== canon(n)) fail('La seule valeur permise est ' + JSON.stringify(s.const));
      if (has('enum') && !s.enum.some(v => same(v) === canon(n))) fail('Valeur hors de la liste permise : ' + s.enum.slice(0, 8).map(v => JSON.stringify(v)).join(', ') + (s.enum.length > 8 ? '…' : ''));

      if (type === 'object') {
        const f = fields(n), patterns = Object.entries(s.patternProperties || {});
        for (const k of s.required || []) if (!f.has(k)) fail('Il manque le champ « ' + k + ' »');
        if (f.size < s.minProperties) fail('L’objet doit avoir au moins ' + plural(s.minProperties, 'champ')); if (f.size > s.maxProperties) fail('L’objet doit avoir au plus ' + plural(s.maxProperties, 'champ'));
        for (const [k, e] of f) {
          const p = path + step(e.key), own = s.properties && Object.hasOwn(s.properties, k), matched = patterns.filter(([r]) => regex(r).test(k));
          if (own) sub(e.value, s.properties[k], p);
          matched.forEach(([, rule]) => sub(e.value, rule, p));
          if (!own && !matched.length && has('additionalProperties')) { if (s.additionalProperties === false) fail('Le champ « ' + k + ' » n’est pas prévu', e.value, p); else sub(e.value, s.additionalProperties, p); }
          if (has('propertyNames')) check({ t: 'str', raw: e.key, pos: e.value.pos }, s.propertyNames, p, depth + 1).forEach(x => errors.push({ ...x, message: 'Nom du champ : ' + x.message }));
        }
        const needs = { ...s.dependencies, ...s.dependentRequired, ...s.dependentSchemas };
        for (const [k, rule] of Object.entries(needs)) if (f.has(k)) { if (Array.isArray(rule)) rule.filter(x => !f.has(x)).forEach(x => fail('Le champ « ' + x + ' » est obligatoire avec « ' + k + ' »')); else sub(n, rule, path); }
      }
      if (type === 'array') {
        const list = n.items.map(e => e.value), tuple = s.prefixItems || (Array.isArray(s.items) ? s.items : []), rest = Array.isArray(s.items) ? s.additionalItems : s.items;
        list.forEach((v, i) => { if (i < tuple.length) sub(v, tuple[i], path + '[' + i + ']'); else if (rest !== undefined) sub(v, rest, path + '[' + i + ']'); });
        if (list.length < s.minItems) fail('La liste doit avoir au moins ' + plural(s.minItems, 'élément') + ', elle en a ' + list.length); if (list.length > s.maxItems) fail('La liste doit avoir au plus ' + plural(s.maxItems, 'élément') + ', elle en a ' + list.length);
        if (s.uniqueItems) { const seen = new Map(); list.forEach((v, i) => { const c = canon(v); if (seen.has(c)) fail('Élément en double, déjà présent en [' + seen.get(c) + ']', v, path + '[' + i + ']'); else seen.set(c, i); }); }
        if (has('contains')) { const count = list.filter(v => ok(v, s.contains)).length; if (count < (s.minContains ?? 1)) fail('La liste ne contient pas l’élément attendu'); if (count > s.maxContains) fail('La liste contient trop souvent l’élément attendu'); }
      }
      if (type === 'string') {
        const v = JSON.parse(n.raw), size = [...v].length;
        if (size < s.minLength) fail('Le texte doit avoir au moins ' + plural(s.minLength, 'caractère') + ', il en a ' + size); if (size > s.maxLength) fail('Le texte doit avoir au plus ' + plural(s.maxLength, 'caractère') + ', il en a ' + size);
        if (has('pattern') && !regex(s.pattern).test(v)) fail('Le texte ne respecte pas l’expression ' + s.pattern);
        if (has('format')) { if (!Object.hasOwn(FORMATS, s.format)) ignored.add('format ' + s.format); else if (!FORMATS[s.format].test(v)) fail('Le texte n’est pas au format ' + s.format); }
      }
      if (type === 'number') {
        const v = Number(n.raw), under = s.exclusiveMinimum === true ? s.minimum : s.exclusiveMinimum, over = s.exclusiveMaximum === true ? s.maximum : s.exclusiveMaximum;
        if (v < s.minimum) fail('Le minimum est ' + s.minimum); if (v > s.maximum) fail('Le maximum est ' + s.maximum);
        if (typeof under === 'number' && v <= under) fail('La valeur doit être supérieure à ' + under); if (typeof over === 'number' && v >= over) fail('La valeur doit être inférieure à ' + over);
        if (has('multipleOf')) { const q = v / s.multipleOf; if (Math.abs(q - Math.round(q)) > 1e-9 * Math.max(1, Math.abs(q))) fail('La valeur doit être un multiple de ' + s.multipleOf); }
      }

      (s.allOf || []).forEach(rule => sub(n, rule, path));
      if (has('anyOf') || has('oneOf')) for (const k of ['anyOf', 'oneOf']) if (has(k)) {
        const tries = s[k].map(rule => check(n, rule, path, depth + 1)), good = tries.filter(t => !t.length).length;
        // The choice with the fewest errors is most likely the one that was meant.
        if (!good) { const best = tries.reduce((a, b) => b.length < a.length ? b : a); fail('Aucun des ' + tries.length + ' choix du schéma ne convient. Le plus proche :'); errors.push(...best); }
        else if (k === 'oneOf' && good > 1) fail(good + ' choix du schéma conviennent, un seul est permis');
      }
      if (has('not') && ok(n, s.not)) fail('Cette valeur est interdite par le schéma');
      if (has('if')) { const branch = ok(n, s.if) ? 'then' : 'else'; if (has(branch)) sub(n, s[branch], path); }
      return errors;
    }
    const seen = new Set(), errors = check(tree, schema, '$').filter(e => { const k = e.path + e.message; return !seen.has(k) && seen.add(k); });
    return { errors, ignored: [...ignored] };
  }

  const api = { step, compare, validate, number };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Check = api;
})(typeof self !== 'undefined' ? self : this);
