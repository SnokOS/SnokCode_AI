import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'portable-search-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const {
  normalizeSearchEngine, searchSettings, parseDuckDuckGoHtml, parseDuckDuckGoLite,
  searchWeb, formatSearchContext, isWebSearchServerTool, extractSearchQuery,
  nativeSearchFor, prepareWebSearchRequest
} = await import('../lib/web-search.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const ddgHtml = `<div class="result__body"><a class="result__a" href="https://example.com/a">Example &amp; A</a><a class="result__snippet">Snippet A</a></div>
<div class="result__body"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fb">Example B</a><a class="result__snippet">Snippet B</a></div>`;
const ddgLite = `<table><tr><td><a class="result-link" href="https://example.net/lite">Lite Result</a></td></tr><tr><td class="result-snippet">Lite snippet</td></tr></table>`;

test('DuckDuckGo HTML and lite parsers extract clean results', () => {
  const html = parseDuckDuckGoHtml(ddgHtml);
  assert.equal(html.length, 2);
  assert.deepEqual(html[0], { title: 'Example & A', url: 'https://example.com/a', snippet: 'Snippet A' });
  assert.equal(html[1].url, 'https://example.org/b');
  assert.equal(parseDuckDuckGoHtml(ddgHtml, 1).length, 1);
  const lite = parseDuckDuckGoLite(ddgLite);
  assert.deepEqual(lite, [{ title: 'Lite Result', url: 'https://example.net/lite', snippet: 'Lite snippet' }]);
  assert.deepEqual(parseDuckDuckGoHtml('<p>nothing</p>'), []);
});

test('searchWeb supports DuckDuckGo, SearXNG and Exa with fallbacks', async () => {
  const queried = [];
  const fetcher = async (url, options = {}) => {
    queried.push({ url: String(url), options });
    if (String(url).includes('html.duckduckgo.com')) return new Response(ddgHtml, { status: 200 });
    if (String(url).includes('lite.duckduckgo.com')) return new Response(ddgLite, { status: 200 });
    if (String(url).includes('/search?q=')) {
      return new Response(JSON.stringify({ results: [{ title: 'SearX result', url: 'https://searx.example/x', content: 'SearX snippet' }] }), { status: 200 });
    }
    if (String(url).includes('api.exa.ai')) {
      assert.equal(options.headers['x-api-key'], 'exa-key');
      return new Response(JSON.stringify({ results: [{ title: 'Exa result', url: 'https://exa.example/x', text: 'Exa text' }] }), { status: 200 });
    }
    throw new Error('unexpected url');
  };
  const ddg = await searchWeb('snok code', { engine: 'duckduckgo', fetcher });
  assert.equal(ddg.engine, 'duckduckgo');
  assert.equal(ddg.results[0].title, 'Example & A');
  assert.equal(ddg.query, 'snok code');

  const liteOnly = async url => String(url).includes('html.duckduckgo.com')
    ? new Response('', { status: 503 })
    : new Response(ddgLite, { status: 200 });
  const lite = await searchWeb('snok code', { engine: 'duckduckgo', fetcher: liteOnly });
  assert.equal(lite.results[0].title, 'Lite Result');

  const searx = await searchWeb('snok code', { engine: 'searxng', searxngUrl: 'https://searx.be', fetcher });
  assert.equal(searx.engine, 'searxng');
  assert.equal(searx.results[0].snippet, 'SearX snippet');

  const searxFallback = await searchWeb('snok code', {
    engine: 'searxng', searxngUrl: 'https://searx.be',
    fetcher: async url => String(url).includes('/search?q=') ? new Response('', { status: 500 }) : new Response(ddgHtml, { status: 200 })
  });
  assert.equal(searxFallback.engine, 'duckduckgo');

  const exa = await searchWeb('snok code', { engine: 'exa', exaApiKey: 'exa-key', fetcher });
  assert.equal(exa.engine, 'exa');
  assert.equal(exa.results[0].snippet, 'Exa text');

  const auto = await searchWeb('snok code', {
    engine: 'auto', exaApiKey: 'exa-key',
    fetcher: async url => String(url).includes('api.exa.ai') ? new Response('', { status: 500 }) : new Response(ddgHtml, { status: 200 })
  });
  assert.equal(auto.engine, 'duckduckgo');

  await assert.rejects(searchWeb('snok code', { engine: 'auto', fetcher: async () => new Response('', { status: 500 }) }), /Free web search failed/);
  await assert.rejects(searchWeb('snok code', { engine: 'anthropic' }), /native provider tool/);
  await assert.rejects(searchWeb('snok code', { engine: 'openrouter' }), /native provider tool/);
  await assert.rejects(searchWeb('   ', { engine: 'duckduckgo' }), /Enter a search query/);
  assert.ok(queried.length >= 1);
});

test('search settings and query extraction are normalized', () => {
  assert.equal(normalizeSearchEngine('DUCKDUCKGO'), 'duckduckgo');
  assert.equal(normalizeSearchEngine('unknown'), 'auto');
  const settings = searchSettings({ preferences: { webSearchEngine: 'searxng', searxngUrl: 'https://searx.be/', exaApiKey: 'secret' } });
  assert.equal(settings.engine, 'searxng');
  assert.equal(settings.searxngUrl, 'https://searx.be');
  assert.equal(settings.exaApiKey, 'secret');
  assert.equal(extractSearchQuery({ messages: [{ role: 'user', content: 'first' }, { role: 'assistant', content: 'x' }, { role: 'user', content: '/search latest news' }] }), 'latest news');
  assert.equal(extractSearchQuery({ messages: [{ role: 'user', content: [{ type: 'text', text: 'array query' }] }] }), 'array query');
  assert.equal(extractSearchQuery({ messages: [] }), '');
  const context = formatSearchContext('q', [{ title: 'T', url: 'https://e.test', snippet: 'S' }], 'duckduckgo');
  assert.match(context, /engine: duckduckgo/);
  assert.match(context, /Query: q/);
  assert.match(context, /https:\/\/e\.test/);
});

test('native search detection and request preparation', async () => {
  const body = { system: [{ type: 'text', text: 'Base' }], messages: [{ role: 'user', content: 'hello' }], tools: [{ type: 'web_search_20250305' }, { name: 'Read', input_schema: { type: 'object' } }] };
  assert.equal(isWebSearchServerTool({ type: 'web_search_20250305' }), true);
  assert.equal(isWebSearchServerTool({ type: 'openrouter:web_search' }), true);
  assert.equal(isWebSearchServerTool({ name: 'Read' }), false);
  assert.equal(nativeSearchFor({ provider: 'anthropic' }, 'auto'), 'anthropic');
  assert.equal(nativeSearchFor({ provider: 'openrouter' }, 'auto'), 'openrouter');
  assert.equal(nativeSearchFor({ provider: 'openai', adapter: 'responses' }, 'auto'), 'openai-responses');
  assert.equal(nativeSearchFor({ provider: 'lmstudio' }, 'auto'), null);
  assert.equal(nativeSearchFor({ provider: 'lmstudio' }, 'anthropic'), null);

  const unchanged = await prepareWebSearchRequest({ messages: [{ role: 'user', content: 'hi' }] }, { provider: 'lmstudio' }, { search: { engine: 'duckduckgo' } });
  assert.equal(unchanged.body.messages[0].content, 'hi');

  const anthropic = await prepareWebSearchRequest(body, { provider: 'anthropic' }, { search: { engine: 'auto' } });
  assert.equal(anthropic.native, 'anthropic');
  assert.equal(anthropic.body, body);

  const openrouter = await prepareWebSearchRequest(body, { provider: 'openrouter' }, { search: { engine: 'auto' } });
  assert.equal(openrouter.native, 'openrouter');
  assert.deepEqual(openrouter.body.tools[0], { type: 'openrouter:web_search' });
  assert.equal(openrouter.body.tools[1].name, 'Read');

  const responses = await prepareWebSearchRequest(body, { provider: 'openai', adapter: 'responses' }, { search: { engine: 'auto' } });
  assert.equal(responses.native, 'openai-responses');
  assert.equal(responses.body, body);

  const disabled = await prepareWebSearchRequest(body, { provider: 'lmstudio' }, { disabled: true });
  assert.equal(disabled.skipped, true);
  assert.equal(disabled.body.tools.length, 1);
  assert.equal(disabled.body.tools[0].name, 'Read');

  const mismatch = await prepareWebSearchRequest(body, { provider: 'lmstudio' }, { search: { engine: 'anthropic' } });
  assert.match(mismatch.error, /Server tool web_search_20250305 is unsupported by this provider/);

  const fetcher = async () => new Response(ddgHtml, { status: 200 });
  const fallback = await prepareWebSearchRequest(body, { provider: 'lmstudio' }, { search: { engine: 'duckduckgo' }, fetchImpl: fetcher });
  assert.equal(fallback.body.tools.length, 1);
  assert.equal(fallback.body.tools[0].name, 'Read');
  assert.match(fallback.body.system.at(-1).text, /Web search results/);
  assert.match(fallback.body.system.at(-1).text, /Example & A/);

  const failed = await prepareWebSearchRequest(body, { provider: 'lmstudio' }, { search: { engine: 'duckduckgo' }, fetchImpl: async () => new Response('', { status: 500 }) });
  assert.match(failed.error, /Server tool web_search_20250305 is unsupported by this provider/);
});
