(() => {
  'use strict';
  const F = window.Formatter, C = window.Check, $ = id => document.getElementById(id);
  const input = $('in'), out = $('out'), message = $('message'), treeBox = $('tree'), gutter = $('gutter');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
  let result = '', kind = 'json', tree = null, parsed = null, errorLine = 0, path = '', fixes = [], timer;

  const SAMPLE = '{"commande":{"id":9007199254740993,"total":129.90,"client":{"nom":"Nadia Martin","email":null,"vip":true},"lignes":[{"produit":"Clavier","quantite":1,"prix":89.90},{"produit":"Souris","quantite":2,"prix":20.00}],"etiquettes":["urgent","cadeau"]}}';

  function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 1600); }
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); }
    catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
    toast(done);
  }
  const el = (name, cls, text) => { const e = document.createElement(name); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const unit = () => ({ 2: '  ', 4: '    ', tab: '\t', 0: '' })[$('indent').value];

  function run() {
    const text = input.value;
    errorLine = 0; tree = parsed = null; result = '';
    message.className = ''; message.replaceChildren();
    if (!text.trim()) { message.append('Colle du JSON ou du XML à gauche. Tout reste sur ton ordinateur.'); show(); return; }
    kind = F.detect(text);
    $('sortBox').hidden = $('shortBox').hidden = kind === 'xml';
    try {
      tree = (kind === 'xml' ? F.parseXml(text) : F.parseJson(text)).tree;
      parsed = tree;
      if (kind === 'xml') result = F.printXml(tree, unit());
      else { if ($('sort').checked) tree = F.sortKeys(tree); result = F.printJson(tree, unit(), $('short').checked ? 80 : 0); }
      const s = F.stats(tree), size = new Blob([text]).size;
      message.append(el('b', '', kind.toUpperCase() + ' valide'), s.count.toLocaleString('fr') + ' éléments, ' + s.depth + ' niveaux, ' + (size < 1024 ? size + ' octets' : (size / 1024).toLocaleString('fr', { maximumFractionDigits: 1 }) + ' Ko'));
      const inner = F.unwrap(text);
      if (inner) message.append(button('Extraire le contenu du texte', () => setText(inner)));
      if (fixes.length) { const ul = el('ul'); fixes.slice(0, 50).forEach(f => ul.append(el('li', '', f))); message.append(el('span', '', fixes.length + (fixes.length > 1 ? ' corrections, à relire :' : ' correction, à relire :')), ul); }
    } catch (e) {
      if (!(e instanceof F.ParseError)) throw e;
      const p = F.position(text, e.pos);
      errorLine = p.line;
      message.className = 'bad';
      message.append(el('b', '', e.message), 'Ligne ' + p.line + ', colonne ' + p.column + (e.hint ? '. ' + e.hint : ''), el('span', 'grow'), button('Aller à l’erreur', () => go(e.pos)));
      const inner = F.unwrap(text);
      if (inner) message.append(button('Extraire le contenu du texte', () => setText(inner)));
      else if (kind === 'json') try {
        const r = F.parseJson(text, true);
        message.append(button('Réparer', () => { const list = r.fixes.map(f => 'Ligne ' + F.position(text, f.pos).line + ' : ' + f.message); setText(F.printJson(r.tree, '  ')); fixes = list; run(); }, 'main'));
      } catch { /* too damaged to repair */ }
    }
    show();
  }

  function button(text, click, cls) { const b = el('button', cls, text); b.onclick = click; return b; }
  function setText(text) { input.focus(); input.select(); if (!document.execCommand('insertText', false, text)) input.value = text; changed(); }
  function go(pos, area = input) { area.focus(); area.setSelectionRange(pos, Math.min(pos + 1, area.value.length)); area.scrollTop = (F.position(area.value, pos).line - (area === input ? 6 : 3)) * 20; }

  function show() {
    const lines = input.value.split('\n').length;
    gutter.replaceChildren();
    if (errorLine) gutter.append(range(1, errorLine - 1), el('b', '', errorLine), (errorLine < lines ? '\n' : '') + range(errorLine + 1, lines)); else gutter.append(range(1, lines));
    gutter.scrollTop = input.scrollTop;
    $('copy').disabled = $('save').disabled = !result;
    // Colouring a very large text would freeze the page.
    if (result.length > 600000) out.textContent = result; else out.innerHTML = kind === 'xml' ? colorXml(result) : colorJson(result);
    if (!treeView.hidden) drawTree();
    if (!checkView.hidden) check();
  }
  const range = (a, b) => { let s = ''; for (let i = a; i <= b; i++) s += i + (i < b || errorLine && i < errorLine ? '\n' : ''); return s; };

  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const colorJson = s => esc(s).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|-?\b\d[\d.eE+-]*/g, (m, str, colon, lit) => str ? '<span class="' + (colon ? 'k' : 's') + '">' + str + '</span>' + (colon || '') : '<span class="' + (lit ? 'l' : 'n') + '">' + m + '</span>');
  const colorXml = s => s.replace(/<!--[^]*?-->|<!\[CDATA\[[^]*?]]>|<[?!][^]*?>|<\/?[^\s>\/]+|\/?>|([\w:.\-]+)=("[^"]*"|'[^']*')|[^<>]+?(?=[<>]|[\w:.\-]+=["'])|[^]/g, (m, a, v) =>
    a ? '<span class="a">' + a + '</span>=<span class="s">' + esc(v) + '</span>' : /^<!--/.test(m) ? '<span class="c">' + esc(m) + '</span>' : /^<!\[/.test(m) ? '<span class="s">' + esc(m) + '</span>' : /^<[?!]/.test(m) ? '<span class="c">' + esc(m) + '</span>' : /^[<>\/]/.test(m) ? '<span class="k">' + esc(m) + '</span>' : esc(m));

  // ---- Tree -------------------------------------------------------------------------------

  const treeView = $('treeView');
  const step = C.step;

  /** Children of a node as {label, node, path}. */
  function children(n, p) {
    if (n.t === 'obj') return n.items.map(e => ({ label: JSON.parse(e.key), node: e.value, path: p + step(e.key) }));
    if (n.t === 'arr') return n.items.map((e, i) => ({ label: String(i), node: e.value, path: p + '[' + i + ']' }));
    const seen = {}, total = {}, items = (n.items || []).filter(c => !F.blank(c));
    items.forEach(c => { if (c.t === 'el') total[c.name] = (total[c.name] || 0) + 1; });
    return [...(n.attrs || []).map(a => ({ label: '@' + a.name, node: { t: 'attr', raw: a.raw.slice(1, -1) }, path: p + '/@' + a.name })),
      ...items.map(c => { if (c.t !== 'el') return { label: { text: 'texte', cdata: 'CDATA', comment: 'commentaire', pi: 'instruction', doctype: 'DOCTYPE' }[c.t], node: c, path: p + (c.t === 'comment' ? '/comment()' : '/text()') };
        seen[c.name] = (seen[c.name] || 0) + 1; return { label: c.name, node: c, path: p + '/' + c.name + (total[c.name] > 1 ? '[' + seen[c.name] + ']' : '') }; })];
  }
  const onlyText = n => n.t === 'el' && !n.attrs.length && n.items.length === 1 && n.items[0].t === 'text' ? n.items[0].raw : null;

  function row(item, open) {
    const n = item.node, text = onlyText(n), kids = text === null && n.t !== 'attr' && (n.items || n.attrs) ? children(n, item.path) : [];
    const pick = line => { treeBox.querySelector('.on')?.classList.remove('on'); line.classList.add('on'); path = item.path; $('path').textContent = path; $('copyPath').disabled = false; };
    const name = el('span', 'k', item.label);
    if (!kids.length) {
      const raw = text !== null ? text : n.raw !== undefined ? n.raw : n.t === 'obj' ? '{}' : n.t === 'arr' ? '[]' : '';
      const line = el('div', 'leaf'); line.tabIndex = 0;
      line.append(name, el('span', 'v ' + ({ str: 's', num: 'n', lit: 'l', comment: 'c' }[n.t] || ''), raw.length > 600 ? raw.slice(0, 600) + '…' : raw));
      line.onclick = () => pick(line); line.onkeydown = e => { if (e.key === 'Enter') pick(line); };
      return line;
    }
    const d = el('details'), s = el('summary'), body = el('div');
    s.append(name, el('span', 'c', n.t === 'arr' ? kids.length + (kids.length > 1 ? ' éléments' : ' élément') : n.t === 'obj' ? kids.length + (kids.length > 1 ? ' champs' : ' champ') : ''));
    s.onclick = () => pick(s);
    // Children are only created when they are first opened, page by page.
    const fill = from => { kids.slice(from, from + 200).forEach(k => body.append(row(k, open - 1))); if (from + 200 < kids.length) { const more = button('Voir ' + Math.min(200, kids.length - from - 200) + ' éléments de plus', () => { more.remove(); fill(from + 200); }); body.append(more); } };
    d.append(s, body);
    d.ontoggle = () => { if (d.open && !body.childNodes.length) fill(0); };
    if (open > 0) { fill(0); d.open = true; }
    return d;
  }

  function drawTree() {
    treeBox.replaceChildren(); path = ''; $('path').textContent = 'Clique sur un élément pour voir son chemin'; $('copyPath').disabled = true;
    if (!tree) return;
    const q = $('find').value.trim().toLowerCase(), roots = kind === 'xml' ? children(tree, '') : [{ label: '$', node: tree, path: '$' }];
    if (!q) { roots.forEach(r => treeBox.append(row(r, 3))); return; }
    const hits = [];
    (function look(list) { for (const k of list) { if (hits.length >= 200) return; const t = onlyText(k.node), value = t !== null ? t : k.node.raw || ''; if (k.label.toLowerCase().includes(q) || value.toLowerCase().includes(q)) hits.push(k); if (t === null && k.node.t !== 'attr' && (k.node.items || k.node.attrs)) look(children(k.node, k.path)); } })(roots);
    treeBox.append(el('p', 'c', hits.length ? hits.length + (hits.length === 200 ? ' premiers résultats' : hits.length > 1 ? ' résultats' : ' résultat') : 'Aucun résultat'));
    hits.forEach(h => treeBox.append(row({ ...h, label: h.path }, 0)));
  }

  // ---- Comparison and schema ----------------------------------------------------------------

  const checkView = $('checkView'), other = $('other'), KINDS = { added: 'Ajouté', removed: 'Retiré', changed: 'Modifié' };
  const OTHER = {
    compare: { title: 'Nouvelle version', hint: 'Colle ici la version à comparer avec celle de gauche', text: SAMPLE.replace('"total":129.90', '"total":149.90').replace('"email":null,', '').replace('"quantite":2', '"quantite":3').replace('"cadeau"', '"cadeau","fragile"') },
    schema: { title: 'JSON Schema', hint: 'Colle ici le JSON Schema à respecter', text: JSON.stringify({ type: 'object', required: ['commande'], properties: { commande: { type: 'object', required: ['id', 'client', 'lignes'], properties: { id: { type: 'integer' }, client: { type: 'object', properties: { email: { type: 'string', format: 'email' } } }, lignes: { type: 'array', minItems: 1, items: { type: 'object', required: ['produit', 'prix'], properties: { quantite: { type: 'integer', minimum: 1 } } } } } } } }, null, 2) },
  };
  let mode = 'compare';

  function check() {
    const verdict = $('verdict'), list = $('findings'), text = other.value, schema = mode === 'schema';
    verdict.className = ''; verdict.textContent = ''; list.replaceChildren();
    const say = (s, cls, small) => { verdict.className = cls || ''; verdict.textContent = s; if (small) verdict.append(el('small', '', small)); };
    if (!text.trim() || !input.value.trim()) return say(OTHER[mode].hint + '.');
    if (!parsed) return say('Corrige d’abord le texte de gauche.', 'bad');
    if (schema && kind === 'xml') return say('Un JSON Schema ne vérifie que du JSON, et le texte de gauche est en XML.', 'bad');
    let second;
    try {
      if (!schema && F.detect(text) !== kind) return say('Les deux textes doivent être du même format.', 'bad');
      second = (kind === 'xml' ? F.parseXml(text) : F.parseJson(text)).tree;
    } catch (e) {
      if (!(e instanceof F.ParseError)) throw e;
      const p = F.position(text, e.pos); return say(e.message, 'bad', 'À droite, ligne ' + p.line + ', colonne ' + p.column + (e.hint ? '. ' + e.hint : ''));
    }
    const more = n => { if (n > 500) list.append(el('li', 'c', 'Les 500 premiers sont affichés.')); };
    const add = (pos, otherPos, ...parts) => { const li = el('li'), b = button('', () => { if (pos !== undefined) go(pos); if (otherPos !== undefined) go(otherPos, other); }); b.append(...parts); li.append(b); list.append(li); };
    const cut = s => s.length > 300 ? s.slice(0, 300) + '…' : s;
    if (schema) {
      let r;
      try { r = C.validate(parsed, second); } catch (e) { return say(e.message, 'bad'); }
      const unchecked = r.ignored.length ? 'Règles non vérifiées : ' + r.ignored.join(', ') : '';
      say(r.errors.length ? r.errors.length + (r.errors.length > 1 ? ' erreurs' : ' erreur') : 'Le JSON respecte le schéma', r.errors.length ? 'bad' : unchecked ? '' : 'good', unchecked);
      r.errors.slice(0, 500).forEach(e => add(e.pos, undefined, el('span', 'badge removed', 'Ligne ' + F.position(input.value, e.pos).line), el('code', '', e.path), el('span', 'v', e.message)));
      more(r.errors.length);
    } else {
      const d = C.compare(parsed, second, { anyOrder: $('order').checked });
      say(d.length ? d.length + (d.length > 1 ? ' différences' : ' différence') : 'Les deux contenus sont identiques', d.length ? '' : 'good', d.length ? '' : kind === 'json' ? 'L’ordre des clés et l’écriture des nombres (1.10 ou 1.1) ne comptent pas.' : 'L’ordre des attributs, les commentaires et l’indentation ne comptent pas.');
      d.slice(0, 500).forEach(x => { const v = el('span', 'v mono'); if (x.before !== undefined) v.append(el('del', '', cut(x.before) || '(vide)')); if (x.before !== undefined && x.after !== undefined) v.append(' '); if (x.after !== undefined) v.append(el('ins', '', cut(x.after) || '(vide)')); add(x.pos, x.otherPos, el('span', 'badge ' + x.kind, KINDS[x.kind]), el('code', '', x.path), v); });
      more(d.length);
    }
  }

  // ---- Events -----------------------------------------------------------------------------

  function changed() { fixes = []; clearTimeout(timer); run(); if (input.value.length < 200000) store.set('json-xml-text', input.value); }
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(changed, input.value.length > 200000 ? 500 : 120); };
  input.onscroll = () => { gutter.scrollTop = input.scrollTop; };
  for (const id of ['indent', 'sort', 'short']) $(id).onchange = () => { store.set('json-xml-' + id, id === 'indent' ? $(id).value : $(id).checked ? '1' : ''); run(); };
  const TABS = { text: 'tabText', tree: 'tabTree', compare: 'tabCompare', schema: 'tabSchema' };
  function tab(name) {
    for (const [k, id] of Object.entries(TABS)) $(id).setAttribute('aria-selected', k === name);
    const second = name === 'compare' || name === 'schema';
    out.hidden = name !== 'text'; treeView.hidden = $('find').hidden = name !== 'tree'; checkView.hidden = !second; $('resultTools').hidden = second;
    if (name === 'tree') drawTree();
    if (second) { mode = name; $('otherTitle').textContent = OTHER[mode].title; other.placeholder = OTHER[mode].hint; $('orderBox').hidden = mode === 'schema'; other.value = store.get('json-xml-' + mode) ?? (input.value === SAMPLE ? OTHER[mode].text : ''); other.scrollTop = 0; check(); }
  }
  for (const [k, id] of Object.entries(TABS)) $(id).onclick = () => tab(k);
  const otherChanged = () => { if (other.value.length < 200000) store.set('json-xml-' + mode, other.value); check(); };
  other.oninput = () => { clearTimeout(other.timer); other.timer = setTimeout(otherChanged, 200); };
  $('otherFile').onchange = async e => { const f = e.target.files[0]; if (f) { other.value = await f.text(); other.scrollTop = 0; otherChanged(); } e.target.value = ''; };
  $('order').onchange = check;
  $('find').oninput = drawTree;
  $('copy').onclick = () => copy(result, 'Copié');
  $('copyPath').onclick = () => copy(path, 'Chemin copié');
  $('save').onclick = () => { const a = el('a'); a.href = URL.createObjectURL(new Blob([result + '\n'], { type: kind === 'xml' ? 'application/xml' : 'application/json' })); a.download = 'resultat.' + kind; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('clear').onclick = () => { setText(''); for (const k of ['compare', 'schema']) try { localStorage.removeItem('json-xml-' + k); } catch { /* private window */ } other.value = ''; if (!checkView.hidden) check(); };
  $('sample').onclick = () => setText(SAMPLE);
  const open = async f => { if (f) { input.value = await f.text(); input.scrollTop = 0; changed(); } };
  $('file').onchange = e => { open(e.target.files[0]); e.target.value = ''; };
  addEventListener('dragover', e => { e.preventDefault(); $('left').classList.add('drop'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('left').classList.remove('drop'); });
  addEventListener('drop', async e => { e.preventDefault(); $('left').classList.remove('drop'); const f = e.dataTransfer.files[0]; if (checkView.contains(e.target)) { if (f) { other.value = await f.text(); otherChanged(); } } else open(f); });
  $('theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('theme', t); };

  $('indent').value = store.get('json-xml-indent') || '2';
  $('sort').checked = !!store.get('json-xml-sort'); $('short').checked = !!store.get('json-xml-short');
  input.value = store.get('json-xml-text') ?? SAMPLE;
  run();
})();
