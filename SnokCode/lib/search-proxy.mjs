import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readBody, json } from './http.mjs';
import { prepareWebSearchRequest } from './web-search.mjs';

function upstreamSignal(controller) {
  const raw = process.env.PORTABLE_AI_UPSTREAM_TIMEOUT_MS;
  if (raw === undefined || raw === '') return controller.signal;
  const ms = Number(raw);
  if (!Number.isFinite(ms) || ms <= 0) return controller.signal;
  return AbortSignal.any([controller.signal, AbortSignal.timeout(ms)]);
}

function upstreamHeaders(profile, incoming) {
  const headers = { 'Content-Type': 'application/json' };
  const version = incoming?.['anthropic-version'];
  headers['anthropic-version'] = typeof version === 'string' && version ? version : '2023-06-01';
  const beta = incoming?.['anthropic-beta'];
  if (typeof beta === 'string' && beta) headers['anthropic-beta'] = beta;
  const provider = String(profile.provider || profile.id || '').toLowerCase();
  const baseUrl = String(profile.baseUrl || '').toLowerCase();
  const key = profile.key || '';
  if (provider === 'anthropic' || baseUrl.includes('api.anthropic.com')) {
    if (key) headers['x-api-key'] = key;
  } else if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function redactKey(text, key) {
  let value = String(text ?? '');
  if (key) value = value.split(key).join('[REDACTED]');
  return value.replace(/(?:sk-ant-|sk-or-|sk-)[A-Za-z0-9_-]{12,}/g, '[REDACTED]');
}

async function upstreamError(response, key) {
  let detail = '';
  try {
    const text = await response.text();
    try {
      const body = JSON.parse(text);
      detail = body?.error?.message || body?.message || body?.detail || text;
    } catch { detail = text; }
  } catch {}
  if (key && detail) detail = String(detail).split(key).join('[REDACTED]');
  return `Provider returned HTTP ${response.status}${detail ? `: ${String(detail).slice(0, 500)}` : ''}`;
}

// Local Anthropic Messages proxy used for providers that speak the Anthropic wire protocol
// (OpenRouter, DeepSeek, Ollama, LM Studio, or Anthropic with the free search fallback).
// It rewrites web-search server tools into native provider tools or injects free search context.
export async function startSearchProxy(profile, { fetchImpl = fetch, onError = () => {}, search, webSearch } = {}) {
  const token = randomBytes(32).toString('hex');
  const controllers = new Set();
  const base = String(profile.baseUrl || '').replace(/\/+$/, '');
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}` && req.headers['x-api-key'] !== token) {
      return json(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'Invalid local adapter token' } });
    }
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (req.method !== 'POST' || !['/v1/messages', '/v1/messages/count_tokens'].includes(pathname)) {
      return json(res, 404, { type: 'error', error: { type: 'not_found_error', message: 'Unsupported adapter endpoint' } });
    }
    const controller = new AbortController();
    controllers.add(controller);
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    let streaming = false;
    try {
      const body = await readBody(req, 20 * 1024 * 1024);
      if (pathname.endsWith('/count_tokens')) {
        const count = Math.ceil(JSON.stringify({ system: body.system, messages: body.messages, tools: body.tools }).length / 3);
        res.setHeader('X-Portable-AI-Token-Count', 'estimate');
        return json(res, 200, { input_tokens: count, estimated: true });
      }
      const prepared = await prepareWebSearchRequest(body, profile, {
        search,
        fetchImpl,
        disabled: webSearch === false
      });
      if (prepared.error) {
        const message = redactKey(prepared.error, profile.key);
        if (!controller.signal.aborted) onError(message);
        return json(res, 400, { type: 'error', error: { type: 'invalid_request_error', message } });
      }
      const upstream = await fetchImpl(`${base}${pathname}`, {
        method: 'POST',
        headers: upstreamHeaders(profile, req.headers),
        body: JSON.stringify(prepared.body),
        redirect: 'error',
        signal: upstreamSignal(controller)
      });
      if (!upstream.ok) {
        const message = await upstreamError(upstream, profile.key);
        if (!controller.signal.aborted) onError(message);
        return json(res, upstream.status, {
          type: 'error',
          error: {
            type: upstream.status === 429 ? 'rate_limit_error' : upstream.status === 401 || upstream.status === 403 ? 'authentication_error' : 'api_error',
            message
          }
        });
      }
      streaming = true;
      const headers = { 'Content-Type': upstream.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' };
      const requestId = upstream.headers.get('request-id') || upstream.headers.get('x-request-id');
      if (requestId) headers['x-request-id'] = requestId;
      res.writeHead(upstream.status, headers);
      if (upstream.body) {
        for await (const chunk of upstream.body) {
          if (res.destroyed) break;
          if (!res.write(chunk)) await new Promise(resolve => res.once('drain', resolve));
        }
      }
      res.end();
    } catch (error) {
      let message = redactKey(error?.message || 'Provider request failed', profile.key);
      if (error?.name === 'TimeoutError' || /aborted due to timeout/i.test(message)) {
        message = 'The provider did not respond in time. The request was stopped; try again, lower the thinking effort, or choose another model.';
      }
      if (!controller.signal.aborted) onError(message);
      const value = { type: 'error', error: { type: 'invalid_request_error', message } };
      if (streaming) {
        if (!res.destroyed) res.end(`event: error\ndata: ${JSON.stringify(value)}\n\n`);
      } else if (!res.headersSent) json(res, error.status || 400, value);
      else if (!res.destroyed) res.end();
    } finally {
      controllers.delete(controller);
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return {
    token,
    url: `http://127.0.0.1:${server.address().port}`,
    close: async () => {
      controllers.forEach(controller => controller.abort());
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  };
}
