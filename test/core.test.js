const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../core.js');

const pretty = s => F.printJson(F.parseJson(s).tree);
const repair = s => F.printJson(F.parseJson(s, true).tree, '');
const jsonError = s => { try { F.parseJson(s); } catch (e) { return { message: e.message, ...F.position(s, e.pos) }; } assert.fail('accepted: ' + s); };
const xml = s => F.printXml(F.parseXml(s).tree);
const xmlError = s => { try { F.parseXml(s); } catch (e) { return { message: e.message, ...F.position(s, e.pos) }; } assert.fail('accepted: ' + s); };

test('JSON is indented without changing any value', () => {
  assert.equal(pretty('{"a":[1,{"b":null}],"c":{},"d":[]}'), '{\n  "a": [\n    1,\n    {\n      "b": null\n    }\n  ],\n  "c": {},\n  "d": []\n}');
  const exact = '{"id":12345678901234567890,"p":1.10,"e":1E5,"u":"\\u00e9\\/","a":1,"a":2}';
  assert.equal(F.printJson(F.parseJson(exact).tree, ''), exact);
});

test('same result as JSON.stringify on ordinary data', () => {
  const data = { s: 'é"\\\n', n: [1, -2.5, 1e21], o: { x: true, y: [[], {}, [[1]]] }, z: null };
  for (const unit of [2, 4, '\t']) assert.equal(F.printJson(F.parseJson(JSON.stringify(data)).tree, typeof unit === 'number' ? ' '.repeat(unit) : unit), JSON.stringify(data, null, unit));
});

test('strict JSON accepts and refuses the same texts as JSON.parse', () => {
  const samples = ['1', '"a"', ' [1] ', '[1,]', '{"a":1,}', '{a:1}', "{'a':1}", '01', '1.', '.5', '+1', '-', '-0', '1e', '1e5', 'tru', 'true', 'nul', '"\\x"', '"\\u12"', '"a\nb"', '[1 2]', '{"a"}', '{"a":}', '[', ']', '', ' ', '{}{}', '[1]]', 'NaN', '"\t"', '{"a":1 "b":2}', '/*x*/1', '[,1]', '1a', '"a'];
  for (const s of samples) {
    let native = true, ours = true;
    try { JSON.parse(s); } catch { native = false; }
    try { F.parseJson(s); } catch (e) { assert.ok(e instanceof F.ParseError, s + ' ' + e); ours = false; }
    assert.equal(ours, native, s);
  }
});

test('JSON errors point to the right place', () => {
  assert.deepEqual(jsonError('{\n  "a": 1,\n}'), { message: 'Virgule en trop avant }', line: 2, column: 9 });
  assert.deepEqual(jsonError('{\n  "a": 1\n  "b": 2\n}'), { message: 'Il manque une virgule', line: 2, column: 9 });
  assert.equal(jsonError('{"a": tru}').column, 7);
});

test('JSON repair', () => {
  assert.equal(repair("{a: 'x', b: True, c: None, // note\n d: [1, 2,],}"), '{"a":"x","b":true,"c":null,"d":[1,2]}');
  assert.equal(repair('{"a": 1 "b": [1 2'), '{"a":1,"b":[1,2]}');
  assert.equal(repair('{"a":1}\n{"a":2}'), '[{"a":1},{"a":2}]');
  assert.equal(repair('{“a”: “b”, c: .5, d: +1, e: 007}'), '{"a":"b","c":0.5,"d":1,"e":7}');
  assert.equal(repair("{'a': 'it\\'s \"ok\"'}"), '{"a":"it\'s \\"ok\\""}');
  assert.equal(repair('{path: "C:\\dir"}'), '{"path":"C:\\\\dir"}');
  assert.equal(repair('{when: 2024-01-02, at: hello world}'), '{"when":"2024-01-02","at":"hello world"}');
});

test('repair always ends and gives valid JSON', () => {
  const chars = '{}[]",:\'a1 \n\\/*#-.=<;'; let seed = 7;
  const next = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 20000; k++) {
    const s = Array.from({ length: next(14) }, () => chars[next(chars.length)]).join('');
    let out;
    try { out = repair(s); } catch (e) { assert.ok(e instanceof F.ParseError, JSON.stringify(s) + ' ' + e.stack); continue; }
    assert.doesNotThrow(() => JSON.parse(out), JSON.stringify(s) + ' -> ' + out);
  }
});

test('sorting and short lists', () => {
  assert.equal(F.printJson(F.sortKeys(F.parseJson('{"b":1,"a":{"d":1,"c":2}}').tree), ''), '{"a":{"c":2,"d":1},"b":1}');
  assert.equal(F.printJson(F.parseJson('{"a":[1,2,3]}').tree, '  ', 80), '{\n  "a": [1, 2, 3]\n}');
});

test('XML is indented, with text kept on its line', () => {
  assert.equal(xml('<?xml version="1.0"?><a x="1"><b>t</b><c/><d></d><!-- n --></a>'), '<?xml version="1.0"?>\n<a x="1">\n  <b>t</b>\n  <c/>\n  <d/>\n  <!-- n -->\n</a>');
});

test('XML content is never changed', () => {
  assert.equal(xml('<p>Hello <b>big</b> <i>world</i></p>'), '<p>Hello <b>big</b> <i>world</i></p>');
  assert.equal(xml('<a><b><![CDATA[ <x> & ]]></b><c>&#233;&amp;</c></a>'), '<a>\n  <b><![CDATA[ <x> & ]]></b>\n  <c>&#233;&amp;</c>\n</a>');
  assert.equal(xml('<a><pre xml:space="preserve"> x <b/> </pre></a>'), '<a>\n  <pre xml:space="preserve"> x <b/> </pre>\n</a>');
  const once = xml('<!DOCTYPE a [<!ENTITY x "y>">]><a><b c="d>e"/><f>1\n2</f></a>');
  assert.equal(xml(once), once);
  assert.equal(F.printXml(F.parseXml('<a>\n <b> x </b>\n</a>').tree, ''), '<a><b> x </b></a>');
});

test('XML errors', () => {
  assert.deepEqual(xmlError('<a>\n  <b>\n</a>'), { message: '</a> trouvé, mais <b> est encore ouvert', line: 3, column: 1 });
  for (const s of ['<a', '<a>', '</a>', '<a b>', '<a b=1/>', '<a b="1" b="2"/>', '<a/><b/>', '<a>&</a>', '<a b="&"/>', 'x<a/>', ' <?xml version="1.0"?><a/>', '<a b="1"c="2"/>', '<!-- x', '', '<a b="<"/>']) xmlError(s);
});

test('JSON or XML inside a string', () => {
  assert.equal(F.unwrap('"{\\"a\\":1}"'), '{"a":1}');
  assert.equal(F.unwrap('{\\"a\\":1}'), '{"a":1}');
  assert.equal(F.unwrap('{"a":1}'), null);
  assert.equal(F.unwrap('"abc"'), null);
  assert.equal(F.detect('\n<a/>'), 'xml');
});
