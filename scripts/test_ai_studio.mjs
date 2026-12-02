import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';
import { SignJWT } from 'jose';

const SELF_HOST = process.argv.includes('--self-host');
const PORT = process.env.TEST_PORT || '3099';
const BASE_URL = SELF_HOST
  ? `http://127.0.0.1:${PORT}`
  : process.env.TEST_BASE_URL || 'http://localhost:3000';

let serverProc = null;

async function startSelfHostedServer() {
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  serverProc = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', PORT], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'production' },
  });

  const startTime = Date.now();
  while (Date.now() - startTime < 30000) {
    try {
      const res = await fetch(`${BASE_URL}/api/blogs`);
      if (res.ok) return;
    } catch {
      // Wait for server startup
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Timed out waiting for Next.js production server to start');
}

function stopSelfHostedServer() {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
  }
}

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`[PASS] ${label}`);
    passed++;
  } else {
    console.error(`[FAIL] ${label}`);
    failed++;
  }
}

async function createAdminCookie() {
  const secret = new TextEncoder().encode(
    process.env.ADMIN_JWT_SECRET || 'fallback-secret-key-min-32-characters-long'
  );
  const token = await new SignJWT({ email: 'gbncircle@gmail.com', role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);
  return `gbn_admin_session=${token}`;
}

async function main() {
  if (SELF_HOST) {
    console.log(`Starting local production server on port ${PORT}...`);
    await startSelfHostedServer();
  }
  try {
    console.log(`=== TESTING AI STUDIO END-TO-END AT ${BASE_URL} ===\n`);
  const adminCookie = await createAdminCookie();
  const authHeaders = {
    Cookie: adminCookie,
    'Content-Type': 'application/json',
  };

  // 1. Auth guards
  console.log('--- 1. Auth Protection ---');
  const unauthCfg = await fetch(`${BASE_URL}/api/admin/ai/config`);
  assert(unauthCfg.status === 401, 'Unauthenticated GET /api/admin/ai/config blocked with 401');

  const unauthSessions = await fetch(`${BASE_URL}/api/admin/ai/sessions`);
  assert(unauthSessions.status === 401, 'Unauthenticated GET /api/admin/ai/sessions blocked with 401');

  const unauthChat = await fetch(`${BASE_URL}/api/admin/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Hello' }),
  });
  assert(unauthChat.status === 401, 'Unauthenticated POST /api/admin/ai/chat blocked with 401');

  // 2. AI Config GET & Validation
  console.log('\n--- 2. AI Config API ---');
  const cfgRes = await fetch(`${BASE_URL}/api/admin/ai/config`, {
    headers: { Cookie: adminCookie },
  });
  const cfgJson = await cfgRes.json();
  assert(cfgRes.ok && cfgJson.success === true, 'Authenticated GET /api/admin/ai/config succeeds');
  assert(!cfgJson.data?.encryptedApiKey && !cfgJson.data?.apiKey, 'Config response never exposes raw or encrypted API key');

  const emptyKeyRes = await fetch(`${BASE_URL}/api/admin/ai/config`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ provider: 'gemini', apiKey: '' }),
  });
  assert(emptyKeyRes.status === 400 || cfgJson.configured, 'Empty API key properly rejected when unconfigured');

  const invalidKeyRes = await fetch(`${BASE_URL}/api/admin/ai/config`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ provider: 'gemini', apiKey: 'AIzaInvalidTestKey123456', testOnly: true }),
  });
  const invalidKeyJson = await invalidKeyRes.json();
  assert(invalidKeyRes.status === 400 && invalidKeyJson.success === false, 'Invalid Gemini API key rejected cleanly with 400');

  // 3. Chat History Sessions CRUD
  console.log('\n--- 3. Chat History Sessions CRUD ---');
  const createSessRes = await fetch(`${BASE_URL}/api/admin/ai/sessions`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ title: 'Automated AI History Test' }),
  });
  const createSessJson = await createSessRes.json();
  assert(createSessRes.status === 201 && createSessJson.success && createSessJson.data?.id, 'POST /api/admin/ai/sessions creates chat session');
  const sessionId = createSessJson.data.id;

  const listSessRes = await fetch(`${BASE_URL}/api/admin/ai/sessions`, {
    headers: { Cookie: adminCookie },
  });
  const listSessJson = await listSessRes.json();
  assert(
    listSessRes.ok && Array.isArray(listSessJson.data) && listSessJson.data.some((s) => s.id === sessionId),
    'GET /api/admin/ai/sessions lists newly created session'
  );

  const renameRes = await fetch(`${BASE_URL}/api/admin/ai/sessions/${sessionId}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({ title: 'Renamed AI History Test' }),
  });
  const renameJson = await renameRes.json();
  assert(renameRes.ok && renameJson.data?.title === 'Renamed AI History Test', 'PATCH /api/admin/ai/sessions/[id] renames session');

  const singleSessRes = await fetch(`${BASE_URL}/api/admin/ai/sessions/${sessionId}`, {
    headers: { Cookie: adminCookie },
  });
  const singleSessJson = await singleSessRes.json();
  assert(
    singleSessRes.ok && singleSessJson.data?.title === 'Renamed AI History Test' && Array.isArray(singleSessJson.data?.messages),
    'GET /api/admin/ai/sessions/[id] loads full session history'
  );

  // 4. Runtime Uploads Serving + Path Traversal Protection
  console.log('\n--- 4. Runtime AI Image Serving ---');
  const uploadDir = path.join(process.cwd(), 'public', 'uploads');
  await fs.mkdir(uploadDir, { recursive: true });
  const testImgName = `ai-test-${Date.now()}.png`;
  const testImgPath = path.join(uploadDir, testImgName);
  // 1x1 transparent PNG
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
  );
  await fs.writeFile(testImgPath, tinyPng);

  try {
    const imgRes = await fetch(`${BASE_URL}/api/uploads/${testImgName}`);
    assert(
      imgRes.status === 200 && (imgRes.headers.get('content-type') || '').includes('image/png'),
      'GET /api/uploads/[filename] serves runtime AI-generated PNG image'
    );

    const traversalRes = await fetch(`${BASE_URL}/api/uploads/..%2F..%2F.env`);
    assert(traversalRes.status === 400 || traversalRes.status === 404, 'Path traversal attempt blocked on /api/uploads');

    // 5. Publish Generated Blog to Public Blog Page + Verify + Clean up
    console.log('\n--- 5. Publish AI Blog to /blogs & Cleanup ---');
    const pubRes = await fetch(`${BASE_URL}/api/admin/ai/publish-blog`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: `AI Test Executive Article ${Date.now()}`,
        excerpt: 'An automated end-to-end verification excerpt for GBN Circle AI Studio.',
        content: 'First paragraph of executive analysis.\n\nSecond paragraph confirming full persistence.',
        takeaways: ['Takeaway one verified', 'Takeaway two verified'],
        image: `/api/uploads/${testImgName}`,
        category: 'Global Expansion',
        readTime: '4 min read',
        authorName: 'GBN Executive Board',
        authorRole: 'Global Business Network Leadership',
        published: true,
        featured: false,
      }),
    });
    const pubJson = await pubRes.json();
    assert(pubRes.status === 201 && pubJson.success && pubJson.data?.id, 'POST /api/admin/ai/publish-blog publishes blog to database');
    const blogId = pubJson.data?.id;

    const publicBlogsRes = await fetch(`${BASE_URL}/api/blogs`);
    const publicBlogsJson = await publicBlogsRes.json();
    assert(
      publicBlogsRes.ok && publicBlogsJson.data?.some((b) => b.id === blogId && b.image === `/api/uploads/${testImgName}`),
      'Published AI blog appears live on GET /api/blogs with its AI cover image'
    );

    // Cleanup test blog
    if (blogId) {
      const delBlogRes = await fetch(`${BASE_URL}/api/admin/blogs/${blogId}`, {
        method: 'DELETE',
        headers: { Cookie: adminCookie },
      });
      assert(delBlogRes.ok, 'Test blog cleaned up cleanly');
    }
  } finally {
    await fs.unlink(testImgPath).catch(() => {});
  }

  // Cleanup test session
  const delSessRes = await fetch(`${BASE_URL}/api/admin/ai/sessions/${sessionId}`, {
    method: 'DELETE',
    headers: { Cookie: adminCookie },
  });
  assert(delSessRes.ok, 'DELETE /api/admin/ai/sessions/[id] removes test session');

  // 6. UI Routes Smoke Test
  console.log('\n--- 6. Admin AI UI Pages ---');
  const setupPageRes = await fetch(`${BASE_URL}/admin/ai`, {
    headers: { Cookie: adminCookie },
  });
  assert(setupPageRes.status === 200, 'GET /admin/ai renders cleanly (HTTP 200)');

  const studioPageRes = await fetch(`${BASE_URL}/admin/ai/studio`, {
    headers: { Cookie: adminCookie },
  });
  assert(studioPageRes.status === 200, 'GET /admin/ai/studio renders cleanly (HTTP 200)');

  console.log(`\n=== AI STUDIO TEST SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exitCode = 1;
  } finally {
    stopSelfHostedServer();
  }
}

main().catch((err) => {
  stopSelfHostedServer();
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
