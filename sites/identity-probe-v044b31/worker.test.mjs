import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from './dist/server/index.js';
import {tools, callTool} from './tools.mjs';

const request = (method, params) => worker.fetch(new Request('https://pilot.test/mcp', {
  method: 'POST',
  headers: {'content-type': 'application/json'},
  body: JSON.stringify({jsonrpc: '2.0', id: 21, method, params})
}));
const rpc = async (method, params) => {
  const response = await request(method, params);
  assert.equal(response.status, 200);
  const envelope = await response.json();
  assert.equal(envelope.id, 21);
  assert.equal(envelope.jsonrpc, '2.0');
  return envelope.result;
};

test('discovery and tool list preserve the pilot contract', async () => {
  assert.deepEqual(await rpc('server/discover'), {supportedVersions: ['2026-07-28'], capabilities: {tools: {}}});
  const registered = (await rpc('tools/list')).tools;
  assert.deepEqual(registered.slice(0, 2), tools);
  assert.deepEqual(registered.slice(2).map(tool => tool.name), ['run_identity_probe']);
});

for (const {name} of tools) {
  test(`MCP calls ${name} with structured and text output`, async () => {
    const result = await rpc('tools/call', {name, arguments: {}});
    assert.deepEqual(result.structuredContent, callTool(name));
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  });
}

test('invalid inputs and unknown tools return errors', async () => {
  for (const params of [
    {name: 'commit_session'},
    {name: 'get_demo_progress', arguments: null},
    {name: 'get_demo_progress', arguments: {collection: 'PROD'}}
  ]) {
    const result = await rpc('tools/call', params);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent, undefined);
  }
  const malformed = await worker.fetch(new Request('https://pilot.test/mcp', {method: 'POST', body: '{'}));
  assert.equal((await malformed.json()).error.code, -32700);
});

test('landing page and MCP method boundaries', async () => {
  assert.equal((await worker.fetch(new Request('https://pilot.test/mcp'))).status, 405);
  const home = await worker.fetch(new Request('https://pilot.test/'));
  assert.equal(home.status, 200);
  assert.match(await home.text(), /LaLePro DEV Reader/);
});
