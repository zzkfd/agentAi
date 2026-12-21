const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../web/app/delivery-guides.js');
require('../web/app/delivery-model.js');
const m = window.DeliveryModel;
const make = (c, overrides = {}) =>
  m.workflow(c, {
    id: 'delivery-sample',
    projectId: 'sample',
    title: 'test',
    sandbox: 'docker',
    ...overrides,
  });
test('all six templates create drafts with valid edges', () => {
  assert.equal(m.presets.length, 6);
  m.presets.forEach(([, ids], preset) => {
    const { flow, agents } = make({ ...m.defaults(), preset, ids });
    assert.equal(flow.status, 'draft');
    assert.equal(agents.length, ids.length);
    assert.equal(flow.edges.length, flow.nodes.length - 1);
    for (const n of flow.nodes) {
      if (n.rejectTo)
        assert.ok(
          flow.nodes.findIndex((a) => a.id === n.rejectTo) < flow.nodes.indexOf(n) &&
            flow.nodes.some((a) => a.id === n.rejectTo),
        );
    }
  });
});
test('approval and script switches', () => {
  const c = m.defaults();
  const { flow } = make(c, { check: 'npm test' });
  assert.equal(flow.nodes.length, 11);
  assert.equal(flow.nodes.filter((n) => n.type === 'approval').length, 2);
  assert.equal(flow.nodes.find((n) => n.id === 'verify').script, 'npm test');
  assert.ok(flow.nodes.find((n) => n.id === 'review').stopOnRepeat);
  const disabled = make({ ...c, plan: false, scope: false, max: 0 });
  assert.equal(disabled.flow.nodes.length, 8);
  assert.ok(disabled.flow.nodes.every((n) => !n.rejectTo));
});
test('disabled development safeguards are rejected', () => {
  for (const ids of ['', '45', '345', '4375', '34557', '457'])
    assert.throws(() => make({ ...m.defaults(), ids }));
  for (const max of [-1, 11, NaN, 1.5]) assert.throws(() => make({ ...m.defaults(), max }));
});
test('sample never carries a model or user command', () => {
  const { flow, agents } = make(m.defaults(), { demo: true, check: 'untrusted' });
  assert.deepEqual(agents, []);
  assert.ok(flow.nodes.every((n) => n.type === 'approval' || n.script === 'fixture:' + n.id));
});
test('project roles include rules, skills, prompts and optional specialist checks', () => {
  const c = { ...m.defaults(), rules: ['r'], skills: ['s'], guides: false, middleware: false };
  const design = make(c).agents[1];
  assert.deepEqual(design.rules, ['r']);
  assert.deepEqual(design.skills, ['s']);
  assert.match(design.prompt, /数据库专项检查/);
  assert.doesNotMatch(design.prompt, /中间件专项检查|附录/);
});
test('handoff keeps user decisions, failure and artifact evidence', () => {
  const text = m.handoff({
    workflowSnapshot: { name: 'X', nodes: [{ name: 'T', id: 't' }] },
    nodes: { t: { feedback: 'reason', error: 'E1' } },
    humanContext: 'decision',
    artifacts: [{ path: 'r.md', attempt: 2, sha256: 'abc' }],
  });
  for (const s of ['reason', 'E1', 'decision', 'r.md', 'abc']) assert.ok(text.includes(s));
});

test('label rehearsals from the actual frozen driver, never from a title or workflow id', () => {
  assert.equal(
    m.isDemo({ workflowSnapshot: { sandboxSnapshot: { profile: { driver: 'rehearsal' } } } }),
    true,
  );
  assert.equal(
    m.isDemo({
      workflowId: 'practice-example',
      workflowSnapshot: { sandboxSnapshot: { profile: { driver: 'docker' } } },
    }),
    false,
  );
});

test('workspace counts approvals before running states and leaves cancelled records in history', () => {
  const groups = m.summaryGroups([
    { status: 'succeeded' },
    { status: 'queued' },
    { status: 'running', nodes: { a: { status: 'waiting_approval' } } },
    { status: 'failed' },
    { status: 'cancelled' },
  ]);
  assert.equal(groups.done.length, 1);
  assert.equal(groups.active.length, 1);
  assert.equal(groups.action.length, 2);
});
test('Chinese is the default on an English browser, even with an old auto cookie', () => {
  const vm = require('node:vm');
  const code = require('node:fs').readFileSync(require.resolve('../web/boot.js'), 'utf8');
  for (const [saved, expected] of [
    [null, 'zh'],
    ['en', 'en'],
    ['zh', 'zh'],
  ]) {
    const document = { documentElement: { dataset: {} }, cookie: 'loopforge_lang=en' };
    vm.runInNewContext(code, {
      navigator: { language: 'en-US' },
      document,
      window: {},
      localStorage: { getItem: () => saved },
    });
    assert.equal(document.documentElement.dataset.lang, expected);
    assert.ok(document.cookie.includes('loopforge_lang=' + expected));
  }
});
