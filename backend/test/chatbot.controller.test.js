import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { kirimPesanChatbot } from '../src/controllers/chatbot.controller.js';

const originalEnv = {
  NINE_ROUTER_API_KEY: process.env.NINE_ROUTER_API_KEY,
  NINE_ROUTER_BASE_URL: process.env.NINE_ROUTER_BASE_URL,
  NINE_ROUTER_MODEL: process.env.NINE_ROUTER_MODEL,
  NODE_ENV: process.env.NODE_ENV,
};

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function routerResponse(content) {
  return new Response(JSON.stringify({
    model: 'test-model',
    choices: [{ message: { content } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function routerResponsePayload(payload) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  mock.restoreAll();
});

test('chatbot rejects out-of-scope questions before requesting an answer', async () => {
  process.env.NINE_ROUTER_API_KEY = 'test-key';
  process.env.NINE_ROUTER_BASE_URL = 'https://router.test/v1';
  const fetchMock = mock.method(globalThis, 'fetch', async () => routerResponse('LUAR_KONTEKS'));
  const res = createResponse();

  await kirimPesanChatbot({
    body: { messages: [{ role: 'user', content: 'Siapa wakil presiden Indonesia?' }] },
    user: { role: 'peserta' },
  }, res);

  assert.equal(fetchMock.mock.callCount(), 1);
  assert.match(res.body.reply, /hanya dapat membantu pertanyaan seputar layanan/i);
});

test('chatbot requests an answer only after an in-scope classification', async () => {
  process.env.NINE_ROUTER_API_KEY = 'test-key';
  process.env.NINE_ROUTER_BASE_URL = 'https://router.test/v1';
  const fetchMock = mock.method(globalThis, 'fetch', async (_url, options) => {
    const request = JSON.parse(options.body);
    if (request.messages[0].role === 'system' && request.messages[0].content.includes('Tentukan apakah')) {
      return routerResponse('DALAM_KONTEKS');
    }
    assert.match(request.messages[0].content, /Dokumen Legal: Rp100\.000\/lembar/);
    assert.match(request.messages[0].content, /Abstract & Questionnaire: Rp80\.000\/lembar/);
    assert.match(request.messages[0].content, /Artikel, halaman buku, dll: Rp75\.000\/lembar/);
    assert.match(request.messages[0].content, /Indonesia → Inggris maupun Inggris → Indonesia/);
    return routerResponse('Cara mendaftar TOEFL tersedia pada menu TOEFL.');
  });
  const res = createResponse();

  await kirimPesanChatbot({
    body: { messages: [{ role: 'user', content: 'Bagaimana cara mendaftar TOEFL?' }] },
    user: { role: 'peserta' },
  }, res);

  assert.equal(fetchMock.mock.callCount(), 2);
  assert.equal(res.body.reply, 'Cara mendaftar TOEFL tersedia pada menu TOEFL.');
});

test('chatbot allows enough tokens for reasoning models to return a classification', async () => {
  process.env.NINE_ROUTER_API_KEY = 'test-key';
  process.env.NINE_ROUTER_BASE_URL = 'https://router.test/v1';
  const fetchMock = mock.method(globalThis, 'fetch', async (_url, options) => {
    const request = JSON.parse(options.body);
    if (request.messages[0].content.includes('Tentukan apakah')) {
      if (request.max_tokens < 128) {
        return routerResponsePayload({
          model: 'reasoning-model',
          choices: [{
            finish_reason: 'length',
            message: { content: null, reasoning_content: 'Memeriksa konteks...' },
          }],
        });
      }
      return routerResponse('DALAM_KONTEKS');
    }
    return routerResponse('Panduan tersedia di dashboard.');
  });
  const res = createResponse();

  await kirimPesanChatbot({
    body: { messages: [{ role: 'user', content: 'Bagaimana alur persetujuan override kuota TOEFL?' }] },
    user: { role: 'peserta' },
  }, res);

  assert.equal(fetchMock.mock.callCount(), 2);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.reply, 'Panduan tersedia di dashboard.');
});

test('chatbot explains when a classifier response is truncated', async () => {
  process.env.NINE_ROUTER_API_KEY = 'test-key';
  process.env.NINE_ROUTER_BASE_URL = 'https://router.test/v1';
  const fetchMock = mock.method(globalThis, 'fetch', async () => routerResponsePayload({
    model: 'reasoning-model',
    choices: [{
      finish_reason: 'length',
      message: { content: null, reasoning_content: 'Memeriksa konteks...' },
    }],
  }));
  const res = createResponse();

  await kirimPesanChatbot({
    body: { messages: [{ role: 'user', content: 'Bagaimana alur persetujuan override kuota TOEFL?' }] },
    user: { role: 'peserta' },
  }, res);

  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(res.statusCode, 502);
  assert.match(res.body.message, /terpotong karena batas token/i);
});

test('chatbot does not call a provider when its endpoint is not configured', async () => {
  process.env.NINE_ROUTER_API_KEY = 'test-key';
  delete process.env.NINE_ROUTER_BASE_URL;
  const fetchMock = mock.method(globalThis, 'fetch', async () => routerResponse(''));
  const res = createResponse();

  await kirimPesanChatbot({
    body: { messages: [{ role: 'user', content: 'Bagaimana cara mendaftar TOEFL?' }] },
    user: { role: 'peserta' },
  }, res);

  assert.equal(res.statusCode, 503);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('chatbot rejects non-HTTPS provider URLs in production', async () => {
  process.env.NODE_ENV = 'production';
  process.env.NINE_ROUTER_API_KEY = 'test-key';
  process.env.NINE_ROUTER_BASE_URL = 'http://router.test/v1';
  const fetchMock = mock.method(globalThis, 'fetch', async () => routerResponse(''));
  const res = createResponse();

  await kirimPesanChatbot({
    body: { messages: [{ role: 'user', content: 'Bagaimana cara mendaftar TOEFL?' }] },
    user: { role: 'peserta' },
  }, res);

  assert.equal(res.statusCode, 503);
  assert.equal(fetchMock.mock.callCount(), 0);
});
