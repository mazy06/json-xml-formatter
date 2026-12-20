const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../core.js'), C = require('../check.js');

const diff = (a, b, o) => C.compare(F.parseJson(a).tree, F.parseJson(b).tree, o).map(d => [d.kind, d.path, ...[d.before, d.after].filter(x => x !== undefined)]);
const xml = (a, b, o) => C.compare(F.parseXml(a).tree, F.parseXml(b).tree, o).map(d => [d.kind, d.path, ...[d.before, d.after].filter(x => x !== undefined)]);
const errors = (value, schema) => C.validate(F.parseJson(JSON.stringify(value)).tree, F.parseJson(JSON.stringify(schema)).tree).errors.map(e => e.path);

test('the order of the keys and the way numbers are written are not differences', () => {
  assert.deepEqual(diff('{"a":1.10,"b":"\\u00e9"}', '{"b":"é","a":1.1}'), []);
  assert.deepEqual(diff('[100,0,-0.0,1e2]', '[1e2,0.0,0,100]'), []);
  assert.deepEqual(diff('9007199254740993', '9007199254740992'), [['changed', '$', '9007199254740993', '9007199254740992']]);
});

test('JSON differences', () => {
  assert.deepEqual(diff('{"a":1,"b":{"c":true}}', '{"a":2,"b":{},"d e":null}'), [['changed', '$.a', '1', '2'], ['removed', '$.b.c', 'true'], ['added', '$["d e"]', 'null']]);
  assert.deepEqual(diff('[1,2,3,4]', '[1,3,4,5]'), [['removed', '$[1]', '2'], ['added', '$[3]', '5']]);
  assert.deepEqual(diff('[{"id":1,"n":"a"},{"id":2,"n":"b"}]', '[{"id":2,"n":"c"}]'), [['changed', '$[1].n', '"b"', '"c"'], ['removed', '$[0]', '{"id":1,"n":"a"}']]);
  assert.deepEqual(diff('[1,2,3]', '[1,9,3]'), [['changed', '$[1]', '2', '9']]);
  assert.deepEqual(diff('[1,2]', '{"a":1}'), [['changed', '$', '[1,2]', '{"a":1}']]);
});

test('the order of the lists can be ignored', () => {
  assert.equal(diff('["a","b","c"]', '["c","a","b"]').length, 2);
  assert.deepEqual(diff('["a","b","c"]', '["c","a","b"]', { anyOrder: true }), []);
  assert.deepEqual(diff('["a","a"]', '["a"]', { anyOrder: true }), [['removed', '$[1]', '"a"']]);
});

test('XML differences', () => {
  assert.deepEqual(xml('<a x="1" y="2"><b>t</b><!-- c --></a>', '<a y="2" x="1">\n  <b> t </b>\n</a>'), []);
  assert.deepEqual(xml('<a x="1"><b>t</b><b>u</b></a>', '<a x="2" z="3"><b>t</b><b>v</b><c/></a>'), [['changed', '/a/@x', '1', '2'], ['added', '/a/@z', '3'], ['changed', '/a/b[2]/text()', 'u', 'v'], ['added', '/a/c', '<c/>']]);
  assert.deepEqual(xml('<a>&lt;</a>', '<a>&#60;</a>'), []);
  assert.throws(() => C.compare(F.parseXml('<a/>').tree, F.parseJson('1').tree));
});

test('a difference applied to the first list always gives the second one', () => {
  let seed = 7; const random = n => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 300; k++) {
    const list = () => Array.from({ length: random(8) }, () => random(5)), a = list(), b = list(), d = diff(JSON.stringify(a), JSON.stringify(b));
    assert.equal(a.length - d.filter(x => x[0] === 'removed').length + d.filter(x => x[0] === 'added').length, b.length);
    assert.equal(d.length === 0, JSON.stringify(a) === JSON.stringify(b));
  }
});

test('schema: types, fields and limits', () => {
  const s = { type: 'object', required: ['id', 'mail'], additionalProperties: false, properties: { id: { type: 'integer', minimum: 1 }, mail: { type: 'string', format: 'email' }, tags: { type: 'array', items: { enum: ['a', 'b'] }, uniqueItems: true, maxItems: 2 } } };
  assert.deepEqual(errors({ id: 1, mail: 'a@b.fr', tags: ['a', 'b'] }, s), []);
  assert.deepEqual(errors({ id: 0, mail: 'x', tags: ['a', 'a', 'c'], z: 1 }, s), ['$.id', '$.mail', '$.tags[2]', '$.tags', '$.tags[1]', '$.z']);
  assert.deepEqual(errors({ id: 1.5 }, s), ['$', '$.id']);
  assert.deepEqual(errors([], s), ['$']);
  assert.deepEqual(errors(1.0, { type: 'integer' }), []);
});

test('schema: references, choices and conditions', () => {
  const tree = { $ref: '#/$defs/n', $defs: { n: { type: 'object', properties: { v: { type: 'number' }, next: { $ref: '#/$defs/n' } } } } };
  assert.deepEqual(errors({ v: 1, next: { v: 2, next: { v: 'x' } } }, tree), ['$.next.next.v']);
  assert.deepEqual(errors('x', { oneOf: [{ type: 'string' }, { minLength: 1 }] }), ['$']);
  assert.deepEqual(errors({ k: 'a' }, { if: { properties: { k: { const: 'a' } } }, then: { required: ['x'] }, else: false }), ['$']);
  assert.deepEqual(errors({ a: 1 }, { dependentRequired: { a: ['b'] }, not: { required: ['c'] } }), ['$']);
  assert.deepEqual(errors([1, 'a', 2], { prefixItems: [{ type: 'number' }, { type: 'string' }], items: false }), ['$[2]']);
  assert.deepEqual(errors(0.3, { multipleOf: 0.1 }), []);
  assert.throws(() => errors(1, { $ref: '#' }), /sans fin/);
  assert.throws(() => errors(1, { $ref: '#/nope' }), /introuvable/);
});

test('schema: what is not checked is reported, and errors point to the text', () => {
  const run = (v, s) => C.validate(F.parseJson(v).tree, F.parseJson(s).tree);
  assert.deepEqual(run('1', '{"unevaluatedProperties":false,"$ref":"https://x.test/s.json"}').ignored, ['unevaluatedProperties', '$ref https://x.test/s.json']);
  assert.equal(run('{"a": "x"}', '{"properties":{"a":{"type":"number"}}}').errors[0].pos, 6);
});
