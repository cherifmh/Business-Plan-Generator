const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");

const { outputFiles: [bundle] } = buildSync({
  stdin: {
    loader: "ts", resolveDir: process.cwd(),
    contents: 'export * from "./src/lib/ai/puter"; export * from "./src/lib/ai/manager"; export * from "./src/lib/ai/sectionDraft"; export * from "./src/data/demoData";',
  },
  bundle: true, platform: "node", packages: "external", format: "cjs", write: false,
  define: { "import.meta.env": "{}" },
});
const moduleCache = { exports: {} };
const saved = new Map();
new Function("module", "require", "localStorage", bundle.text)(moduleCache, require, {
  getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key),
});
const { PuterProvider, PUTER_MODEL, PUTER_FREE_MODELS, aiManager, grantAIConsent, revokeAIConsent, prepareDraft, requestDraft, createDemoProject } = moduleCache.exports;
const is = code => error => error.code === code;

function sdk(signedIn, chat = async () => "OK", signIn) {
  return { ai: { chat }, auth: { isSignedIn: signedIn, signIn: signIn ?? (async () => {}) } };
}

test("Puter : le SDK est chargé à la demande, partagé et relancé après échec", async t => {
  global.window = { setTimeout, clearTimeout };
  const tags = [];
  global.document = {
    createElement: () => ({ remove() { this.removed = true; } }),
    head: { appendChild: script => tags.push(script) },
  };
  t.after(() => { delete global.window; delete global.document; });
  const provider = new PuterProvider();
  const first = provider.init();
  const second = provider.init();
  assert.deepEqual(tags.map(tag => tag.src), ["https://js.puter.com/v2/"]);
  tags[0].onerror();
  await Promise.all([assert.rejects(first, is("sdk")), assert.rejects(second, is("sdk"))]);
  assert.equal(tags[0].removed, true);
  const retry = provider.init();
  window.puter = sdk(() => true);
  tags[1].onload();
  await retry;
  assert.equal(provider.isReady(), true);
  await provider.init();
  assert.equal(tags.length, 2);
});

test("Puter : connexion explicite, popup, annulation et session expirée", async t => {
  let signedIn = false;
  let attempts = 0;
  let authFailure;
  let requestAuth = false;
  global.window = { puter: sdk(() => signedIn, async () => { throw { error: { code: "token_expired" } }; }, options => {
    attempts++;
    requestAuth = Boolean(options?.request_auth);
    if (authFailure) return Promise.reject({ error: authFailure, msg: "données techniques à écarter" });
    signedIn = true;
    return Promise.resolve();
  }) };
  t.after(() => { delete global.window; });
  const provider = new PuterProvider();
  await assert.rejects(provider.generate("fictif"), is("auth"));
  assert.equal(attempts, 0);
  for (const [failure, code] of [["popup_blocked", "popup"], ["auth_window_closed", "cancel"]]) {
    authFailure = failure;
    await assert.rejects(provider.signIn(), error => error.code === code && !error.message.includes("techniques"));
  }
  authFailure = undefined;
  await provider.signIn();
  await provider.signIn();
  assert.equal(attempts, 3);
  await assert.rejects(provider.generate("fictif"), is("expired"));
  await assert.rejects(provider.generate("fictif"), is("expired"));
  await provider.signIn();
  assert.equal(requestAuth, true);
});

test("Puter : modèles, blocs texte, quota, troncature et refus sont distingués", async t => {
  const calls = [];
  let response;
  let rejected;
  global.window = { puter: sdk(() => true, async (...args) => {
    calls.push(args);
    if (rejected) throw rejected;
    return response;
  }) };
  t.after(() => { delete global.window; });
  const provider = new PuterProvider();
  response = "Texte direct.";
  assert.equal(await provider.generate("fictif"), response);
  response = { model: "qwen-verifie", message: { content: [{ type: "reasoning", text: "privé" }, { type: "text", text: "Texte utile." }] } };
  assert.equal(await provider.generate("fictif", { responseFormat: "json", maxTokens: 620, systemInstruction: "Consigne" }), "Texte utile.");
  assert.equal(provider.getDraftModel(), "qwen-verifie");
  const [prompt, options] = calls.at(-1);
  assert.equal(prompt, "Consigne\n\nfictif");
  assert.equal(options.model, PUTER_MODEL);
  assert.equal(options.provider, "infron");
  assert.equal(options.fallback, false);
  assert.equal(options.max_tokens, 620);
  assert.equal("response_format" in options, false);
  for (const [answer, code] of [
    [{ message: { content: [] } }, "empty"],
    [{ finish_reason: "length", message: { content: "partiel" } }, "truncated"],
    [{ finish_reason: "content_filter" }, "refusal"],
    [{ finish_reason: "tool_calls", message: { content: "technique" } }, "format"],
  ]) {
    response = answer;
    await assert.rejects(provider.generate("fictif"), is(code));
  }
  for (const [failure, code] of [
    [{ error: { status: 402, code: "insufficient_funds" } }, "credits"],
    [{ error: { status: 402, code: "subscription_required" } }, "plan"],
    [{ error: { status: 429, code: "too_many_requests" } }, "quota"],
    [{ error: { status: 429, code: "upstream_rate_limited" } }, "upstreamRate"],
    [{ error: { code: "model_not_found" } }, "model"],
    [{ name: "TimeoutError" }, "timeout"],
  ]) {
    rejected = failure;
    await assert.rejects(provider.generate("fictif"), is(code));
  }
  assert.equal(calls.length, 12);
  rejected = undefined;
  response = "OK";
  provider.setModel("gpt-5.4-nano");
  assert.equal(provider.getSelectedModel(), PUTER_MODEL);
  provider.setModel(PUTER_FREE_MODELS[1].id);
  await provider.generate("fictif");
  assert.equal(calls.at(-1)[1].model, PUTER_FREE_MODELS[1].id);
  assert.equal(calls.at(-1)[1].provider, "openrouter");
  provider.setModel(PUTER_MODEL);
});

test("Adaptateurs : une requête bornée, JSON natif et aucun basculement sur erreur", async t => {
  const { groq, gemini } = aiManager.providers;
  groq.setApiKey("simulated-test-value");
  gemini.setApiKey("simulated-test-value");
  const calls = [];
  let status = 200;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    const model = "gemini-3.1-flash-lite";
    const result = url.endsWith("v1/models") ? { data: [{ id: "qwen/qwen3.8-27b" }] }
      : url.includes("pageSize=") ? { models: [{ name: "models/" + model, supportedGenerationMethods: ["generateContent"] }] }
        : url.endsWith("completions") ? { choices: [{ message: { content: "{}" }, finish_reason: "stop" }] }
          : { modelVersion: model, candidates: [{ content: { parts: [{ thought: true, text: "privé" }, { text: "{}" }] } }] };
    return Response.json(status === 200 ? result : { error: { code: status === 400 ? "invalid_request_error" : "rate_limit_exceeded" } }, { status });
  });
  const settings = { maxTokens: 500, responseFormat: "json" };
  for (const provider of [groq, gemini]) assert.equal(await provider.generate("fictif", settings), "{}");
  const groqBody = JSON.parse(calls[1].options.body);
  assert.equal(groqBody.reasoning_effort, undefined);
  assert.equal(groqBody.response_format.type, "json_object");
  assert.equal(groqBody.max_completion_tokens, 500);
  const geminiBody = JSON.parse(calls[3].options.body);
  assert.equal(geminiBody.generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");
  assert.equal(geminiBody.generationConfig.responseMimeType, "application/json");
  assert.ok(calls[2].options.headers["x-goog-api-key"]);
  assert.doesNotMatch(calls[2].url, /simulated-test-value/);
  status = 429;
  for (const provider of [groq, gemini]) await assert.rejects(provider.generate("fictif", settings), is("quota"));
  assert.equal(calls.length, 6);
  status = 400;
  await assert.rejects(groq.generate("fictif", settings), error => error.code === "parameters" && error.diagnostic === "HTTP 400");
});

test("Consentement : le test isolé n’autorise pas de transmission du dossier", async t => {
  const puter = aiManager.providers.puter;
  const calls = t.mock.method(puter, "generate", async () => "OK");
  await aiManager.setProvider("puter");
  revokeAIConsent("puter", "section");
  assert.ok((await aiManager.testConnection("puter")).duration >= 0);
  assert.equal(calls.mock.calls[0].arguments[0], "Réponds uniquement par le mot OK.");
  await assert.rejects(aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" }), is("consent"));
  grantAIConsent("puter", "section");
  await aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" });
  await aiManager.setProvider("gemini");
  await assert.rejects(aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" }), is("changed"));
  assert.equal(calls.mock.callCount(), 2);
});

test("Puter, Groq et Gemini : propositions FR et AR en un appel simulé par rubrique", async t => {
  const samples = [
    ["fr", "projectDescription", "L’atelier fabrique du mobilier adapté aux besoins de sa clientèle."],
    ["ar", "projectDescription", "تصنع الورشة أثاثًا ملائمًا لحاجات الحرفاء."],
    ["fr", "conclusion", "Notre projet répond aux besoins locaux.\n\nNous suivrons la demande et la qualité de notre travail."],
    ["ar", "conclusion", "نحرص على تقديم أثاث ملائم لحاجات الحرفاء.\n\nونلتزم بمتابعة الأعمال وتحسين جودة الخدمة."],
    ["fr", "editorAdvice", "L’activité répond à une demande locale.\n\nLes hypothèses commerciales restent à vérifier.\n\nLe financement paraît justifié, sous réserve de confirmer la demande."],
    ["ar", "editorAdvice", "يتلاءم النشاط مع خبرة الباعثة.\n\nتحتاج فرضيات المبيعات إلى التثبت.\n\nيوصى بالتمويل شريطة تأكيد الطلب."],
  ];
  let response;
  let generations = 0;
  const puter = new PuterProvider();
  global.window = { puter: sdk(() => true, async () => {
    generations++;
    return { message: { content: response } };
  }) };
  t.after(() => { delete global.window; });
  t.mock.method(globalThis, "fetch", async url => {
    if (url.endsWith("/models")) return Response.json({ data: [{ id: "qwen/qwen3.8-27b" }] });
    if (url.includes("pageSize=")) return Response.json({ models: [{ name: "models/gemini-3.1-flash-lite", supportedGenerationMethods: ["generateContent"] }] });
    generations++;
    return Response.json(url.endsWith("completions")
      ? { choices: [{ message: { content: response } }] }
      : { candidates: [{ content: { parts: [{ text: response }] } }] });
  });
  aiManager.providers.groq.setApiKey("simulated-section-key");
  aiManager.providers.gemini.setApiKey("simulated-section-key");
  for (const provider of [puter, aiManager.providers.groq, aiManager.providers.gemini]) {
    for (const [lang, champ, texte] of samples) {
      const { request } = prepareDraft(champ, "proposer", "", createDemoProject(lang), lang, lang);
      const before = generations;
      response = texte;
      assert.equal((await requestDraft(request, (prompt, options) => provider.generate(prompt, options))).texte, texte);
      assert.equal(generations, before + 1);
    }
  }
});
