const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildSync } = require("esbuild");

const { outputFiles: [bundle] } = buildSync({
  stdin: {
    loader: "ts", resolveDir: process.cwd(),
    contents: 'export * from "./src/lib/ai/puter"; export * from "./src/lib/ai/groq"; export * from "./src/lib/ai/gemini"; export * from "./src/lib/ai/manager"; export * from "./src/lib/ai/modelRegistry"; export * from "./src/lib/ai/types"; export * from "./src/lib/ai/sectionDraft"; export * from "./src/data/demoData";',
  },
  bundle: true, platform: "node", packages: "external", format: "cjs", write: false,
  define: { "import.meta.env": "{}" },
});
const moduleCache = { exports: {} };
const saved = new Map();
new Function("module", "require", "localStorage", bundle.text)(moduleCache, require, {
  getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key),
});
const {
  PuterProvider, PUTER_AUTO_MODEL, PUTER_MODEL, PUTER_FREE_MODELS, PUTER_ADVICE_MODEL,
  GroqProvider, GeminiProvider,
  clearCachedModels, sanitizeAIDiagnostic,
  aiManager, grantAIConsent, revokeAIConsent, prepareDraft, requestDraft, createDemoProject,
} = moduleCache.exports;
const is = code => error => error.code === code;

function sdk(signedIn, chat = async () => "OK", signIn, listModels) {
  return {
    ai: { chat, ...(listModels ? { listModels } : {}) },
    auth: { isSignedIn: signedIn, signIn: signIn ?? (async () => {}) },
  };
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

test("Puter : connexion explicite en un clic, popup, annulation et session expirée", async t => {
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

test("Puter : catalogue explicite et appels épinglés sur des variantes gratuites", async t => {
  clearCachedModels("puter");
  const calls = [];
  let response;
  let rejected;
  let listings = 0;
  const router = "openrouter:openrouter/free";
  const catalog = [
    { puterId: PUTER_MODEL, id: "gemma-4-26b-a4b-it:free", input_cost_key: "in", output_cost_key: "out", costs: { in: 0, out: 0 } },
    { id: "openrouter:google/gemma-4-31b-it:free", name: "Gemma 4 31B", costs: { prompt: 0, completion: 0 }, modalities: { output: ["text"] } },
    { id: router },
    { id: "openrouter:model-inconnu:free", costs: { prompt: 0, completion: 0 } },
    { id: "infron:openai/gpt-5.4-nano", name: "GPT-5.4 Nano", costs: { prompt: 16, completion: 100 }, modalities: { output: ["text"] } },
  ];
  global.window = { puter: sdk(() => true, async (...args) => {
    calls.push(args);
    if (rejected) throw rejected;
    return response;
  }, undefined, async () => { listings++; return catalog; }) };
  t.after(() => { delete global.window; clearCachedModels("puter"); });

  const provider = new PuterProvider();
  assert.equal(provider.getSelectedModel(), PUTER_AUTO_MODEL);
  response = "Texte direct.";
  assert.equal(await provider.generate("fictif"), response);
  assert.equal(calls.at(-1)[1].model, router);
  assert.equal(calls.at(-1)[1].reasoning_effort, "low");
  assert.equal(await provider.generate("fictif", { taskComplexity: "complex" }), response);
  assert.equal(calls.at(-1)[1].model, router);
  assert.equal("reasoning_effort" in calls.at(-1)[1], false);
  assert.equal(await provider.generate("fictif", { taskComplexity: "complex", puterReasoningEffort: "none" }), response);
  assert.equal(calls.at(-1)[1].reasoning_effort, "none");
  assert.equal(listings, 0);
  assert.deepEqual((await provider.discoverModels(true)).map(model => model.id), [PUTER_MODEL, PUTER_FREE_MODELS[2].id, router]);
  assert.equal(listings, 1);
  response = { model: "openrouter/free", message: { content: [{ type: "reasoning", text: "privé" }, { type: "text", text: "Texte utile." }] } };
  assert.equal(await provider.generate("fictif", { responseFormat: "json", maxTokens: 620, systemInstruction: "Consigne" }), "Texte utile.");
  assert.equal(provider.getDraftModel(), "openrouter/free");
  const [prompt, options] = calls.at(-1);
  assert.equal(prompt, "Consigne\n\nfictif");
  assert.equal(options.model, "openrouter:google/gemma-4-31b-it:free");
  assert.equal("provider" in options, false);
  assert.equal(options.fallback, false);
  assert.equal("reasoning_effort" in options, false);
  assert.equal(options.max_tokens, 620);

  // Usable truncated output is returned and flagged instead of discarded.
  response = { finish_reason: "length", message: { content: "partiel" } };
  assert.equal(await provider.generate("fictif"), "partiel");
  assert.equal(provider.getWasTruncated(), true);

  // Empty output with finish_reason="length" triggers failover to next free model, then rejects if all fail.
  for (const [answer, code] of [
    [{ message: { content: [] } }, "empty"],
    [{ finish_reason: "length", message: { content: "   " } }, "truncated"],
    [{ finish_reason: "content_filter" }, "refusal"],
    [{ finish_reason: "tool_calls", message: { content: "technique" } }, "format"],
  ]) {
    rejected = undefined;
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

  // Only zero-cost models are ever tried (never gpt-5.4-nano).
  assert.equal(calls.every(([, opt]) => opt.model !== "infron:openai/gpt-5.4-nano"), true);

  rejected = undefined;
  response = "OK";
  provider.setModel("infron:openai/gpt-5.4-nano");
  assert.equal(provider.getSelectedModel(), PUTER_AUTO_MODEL);
  provider.setModel(PUTER_FREE_MODELS[2].id);
  await provider.generate("fictif");
  assert.equal(calls.at(-1)[1].model, PUTER_FREE_MODELS[2].id);
  rejected = { error: { code: "upstream_rate_limited" } };
  const before = calls.length;
  await assert.rejects(provider.generate("fictif"), is("upstreamRate"));
  assert.equal(calls.length, before + 1);
  assert.equal(listings, 1);
  provider.setModel(PUTER_AUTO_MODEL);
});

test("Puter : bascule automatiquement vers un second modèle gratuit en cas de 429 amont ou de réponse vide par troncature", async t => {
  clearCachedModels("puter");
  const tried = [];
  const router = "openrouter:openrouter/free";
  let upstream = true;
  global.window = { puter: sdk(() => true, async (_prompt, opts) => {
    tried.push({ model: opts.model, maxTokens: opts.max_tokens });
    if (opts.model === router) {
      if (upstream) throw { error: { status: 429, code: "upstream_rate_limited" } };
      return { finish_reason: "length", message: { content: "", reasoning: "réflexion longue..." } };
    }
    return { model: opts.model, message: { content: "OK" } };
  }) };
  t.after(() => { delete global.window; clearCachedModels("puter"); });
  const provider = new PuterProvider();
  assert.equal(await provider.generate("test", { maxTokens: 1024 }), "OK");
  assert.deepEqual(tried.map(item => item.model), [router, PUTER_MODEL]);
  assert.equal(tried[0].maxTokens, 1024);
  assert.equal(provider.getFallbackUsed(), true);
  tried.length = 0;
  upstream = false;
  assert.equal(await provider.generate("test"), "OK");
  assert.deepEqual(tried.map(item => item.model), [router, PUTER_MODEL]);
});

test("Puter : l’avis réserve du temps au repli, avec les conditions du crédit déclarées", async t => {
  const firstAttempt = new AbortController();
  const originalTimeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, "timeout", duration => duration === 30_000
    ? firstAttempt.signal : originalTimeout.call(AbortSignal, duration));
  const calls = [];
  global.window = { puter: sdk(() => true, async (_prompt, options) => {
    calls.push(options);
    if (options.model === PUTER_ADVICE_MODEL) {
      firstAttempt.abort(new DOMException("Délai du premier appel", "TimeoutError"));
      return "Réponse trop tardive.";
    }
    return "Le projet reste envisageable sous réserve de la demande.";
  }) };
  t.after(() => { delete global.window; });
  const provider = new PuterProvider();
  const { request } = prepareDraft("editorAdvice", "proposer", "", createDemoProject("fr"), "fr", "fr");
  assert.equal(request.faits.find(fact => fact.id === "loanDuration").valeur, "84 mois");
  assert.equal(request.faits.find(fact => fact.id === "loanInterestRate").valeur, "10 %");
  const result = await requestDraft(request, (prompt, options) => provider.generate(prompt, options));
  assert.match(result.texte, /envisageable/);
  assert.deepEqual(calls.map(call => call.model), [PUTER_ADVICE_MODEL, "openrouter:openrouter/free"]);
  assert.equal(calls[0].reasoning_effort, "low");
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].signal.aborted, false);
  assert.equal(provider.getFallbackUsed(), true);
});

test("Puter : annuler le premier appel empêche le repli et écarte une réponse tardive", async t => {
  const controller = new AbortController();
  let calls = 0;
  global.window = { puter: sdk(() => true, async (_prompt, options) => {
    calls++;
    controller.abort();
    assert.equal(options.signal.aborted, true);
    return "Texte reçu après annulation.";
  }) };
  t.after(() => { delete global.window; });
  const provider = new PuterProvider();
  await assert.rejects(provider.generate("fictif", { puterTask: "editorAdvice", signal: controller.signal }), is("cancel"));
  assert.equal(calls, 1);
});

test("Groq : modèles qualifiés, exclusion des modèles obsolètes et paramètres par modèle", async t => {
  clearCachedModels("groq");
  const groq = new GroqProvider();
  groq.setApiKey("gsk_simulated_secret_value_123456");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("v1/models")) {
      return Response.json({
        data: [
          { id: "llama-3.3-70b-versatile" },
          { id: "whisper-large-v3" },
          { id: "openai/gpt-oss-120b" },
          { id: "openai/gpt-oss-20b" },
          { id: "qwen/qwen3.8-27b" },
        ],
      });
    }
    const body = JSON.parse(options.body);
    return Response.json({ model: body.model, choices: [{ message: { content: "{}" }, finish_reason: "stop" }] });
  });

  // Complex task prefers gpt-oss-120b with reasoning_effort=low and include_reasoning=false (no reasoning_format).
  assert.equal(await groq.generate("fictif", { maxTokens: 500, responseFormat: "json", taskComplexity: "complex" }), "{}");
  const bodyComplex = JSON.parse(calls[1].options.body);
  assert.equal(bodyComplex.model, "openai/gpt-oss-120b");
  assert.equal(bodyComplex.reasoning_effort, "low");
  assert.equal(bodyComplex.include_reasoning, false);
  assert.equal(bodyComplex.reasoning_format, undefined);

  // Simple task prefers gpt-oss-20b.
  assert.equal(await groq.generate("fictif", { maxTokens: 500, taskComplexity: "simple" }), "{}");
  const bodySimple = JSON.parse(calls[2].options.body);
  assert.equal(bodySimple.model, "openai/gpt-oss-20b");

  // Qwen 3.8 uses reasoning_effort=none and reasoning_format=hidden.
  groq.setModel("qwen/qwen3.8-27b");
  assert.equal(await groq.generate("fictif", { maxTokens: 500, responseFormat: "json" }), "{}");
  const bodyQwen = JSON.parse(calls[3].options.body);
  assert.equal(bodyQwen.model, "qwen/qwen3.8-27b");
  assert.equal(bodyQwen.reasoning_effort, "none");
  assert.equal(bodyQwen.reasoning_format, "hidden");
  assert.equal(bodyQwen.include_reasoning, undefined);

  // Excluded legacy model cannot be selected.
  groq.setModel("llama-3.3-70b-versatile");
  assert.equal(groq.getSelectedModel(), "auto");
});

test("Gemini : priorité des modèles, thinkingConfig adapté sans mélange et diagnostic HTTP 400 sans fallback", async t => {
  clearCachedModels("gemini");
  const gemini = new GeminiProvider();
  gemini.setApiKey("AIzaSySimulatedSecretValue123456789");
  const calls = [];
  let status = 200;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    if (url.includes("pageSize=")) {
      return Response.json({
        models: [
          { name: "models/gemini-4-carbon", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-4-hydrogen-preview", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-4-hydrogen", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
        ],
      });
    }
    if (status !== 200) {
      return Response.json({ error: { code: status === 400 ? "invalid_request_error" : "rate_limit_exceeded" } }, { status });
    }
    const model = url.includes("gemini-4-hydrogen") ? "gemini-4-hydrogen" : "gemini-3.5-flash-lite";
    return Response.json({
      modelVersion: model,
      candidates: [{ content: { parts: [{ thought: true, text: "privé" }, { text: "{}" }] } }],
    });
  });

  // Complex task selects gemini-4-hydrogen with thinkingLevel=LOW.
  assert.equal(await gemini.generate("fictif", { maxTokens: 500, responseFormat: "json", taskComplexity: "complex" }), "{}");
  const bodyHydrogen = JSON.parse(calls[1].options.body);
  assert.match(calls[1].url, /gemini-4-hydrogen:generateContent$/);
  assert.equal(bodyHydrogen.generationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.equal(bodyHydrogen.generationConfig.thinkingConfig.thinkingBudget, undefined);
  assert.equal(bodyHydrogen.generationConfig.responseMimeType, "application/json");
  assert.ok(calls[0].options.headers["x-goog-api-key"]);
  assert.doesNotMatch(calls[0].url, /AIzaSy/);

  // Simple task selects gemini-3.5-flash-lite with thinkingLevel=MINIMAL.
  assert.equal(await gemini.generate("fictif", { maxTokens: 500, taskComplexity: "simple" }), "{}");
  assert.match(calls[2].url, /gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(JSON.parse(calls[2].options.body).generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");

  // HTTP 400 stops immediately without blind fallback.
  status = 400;
  const beforeCalls = calls.length;
  await assert.rejects(gemini.generate("fictif", { maxTokens: 500 }), error => error.code === "parameters" && error.diagnostic === "HTTP 400");
  assert.equal(calls.length, beforeCalls + 1);
});

test("Gemini 3.8 Flash : n'envoie jamais thinkingLevel=MINIMAL (utilise LOW)", async t => {
  clearCachedModels("gemini");
  const gemini = new GeminiProvider();
  gemini.setApiKey("AIzaSySimulatedSecretValue987654321");
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("pageSize=")) {
      return Response.json({
        models: [{ name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] }],
      });
    }
    bodies.push(JSON.parse(options.body));
    return Response.json({ modelVersion: "gemini-3.8-flash", candidates: [{ content: { parts: [{ text: "OK" }] } }] });
  });
  await gemini.generate("test", { taskComplexity: "simple" });
  assert.equal(bodies[0].generationConfig.thinkingConfig.thinkingLevel, "LOW");
});

test("Masquage des clés API dans les diagnostics", () => {
  const masked = sanitizeAIDiagnostic("Erreur Bearer gsk_abcdef1234567890 sur ?key=AIzaSySecretKey123456789");
  assert.doesNotMatch(masked, /gsk_abcdef|AIzaSySecret/);
  assert.match(masked, /\[clé masquée\]|\[masqué\]/);
});

test("Consentement et repli inter-fournisseurs autorisé uniquement si configuré et consenti", async t => {
  const puter = aiManager.providers.puter;
  const groq = aiManager.providers.groq;
  groq.setApiKey("gsk_simulated_fallback_key_12345");
  const puterCalls = t.mock.method(puter, "generate", async () => "OK");
  t.mock.method(puter, "isSignedIn", () => true);
  const groqCalls = t.mock.method(groq, "generate", async () => "Réponse Groq");

  await aiManager.setProvider("puter");
  aiManager.setAllowFallback(false);
  revokeAIConsent("puter", "section");
  assert.ok((await aiManager.testConnection("puter")).duration >= 0);
  assert.equal(puterCalls.mock.calls[0].arguments[0], "Réponds uniquement par le mot OK.");
  assert.ok(puterCalls.mock.calls[0].arguments[1].maxTokens >= 1024);
  await assert.rejects(aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" }), is("consent"));
  grantAIConsent("puter", "section");
  await aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" });

  // Simulate quota on Puter: without allowFallback, it rejects; with allowFallback=true, it switches to ready Groq.
  puterCalls.mock.mockImplementation(async () => { throw { error: { status: 429, code: "too_many_requests" } }; });
  await assert.rejects(aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" }), is("quota"));
  aiManager.setAllowFallback(true);
  const fallbackText = await aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" });
  assert.equal(fallbackText, "Réponse Groq");
  assert.equal(aiManager.getLastExecution().provider, "groq");
  assert.equal(aiManager.getLastExecution().fallbackUsed, true);
  assert.equal(groqCalls.mock.callCount(), 1);
  aiManager.setAllowFallback(false);

  await aiManager.setProvider("gemini");
  await assert.rejects(aiManager.generateSection("Texte fictif", { provider: "puter", purpose: "section" }), is("changed"));
});

test("Puter, Groq et Gemini : propositions FR et AR en un appel simulé par rubrique", async t => {
  clearCachedModels();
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
  }, undefined, async () => [{ id: PUTER_MODEL, costs: { prompt: 0, completion: 0 }, modalities: { output: ["text"] } }]) };
  t.after(() => { delete global.window; });
  t.mock.method(globalThis, "fetch", async url => {
    if (url.endsWith("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b" }, { id: "openai/gpt-oss-20b" }] });
    if (url.includes("pageSize=")) return Response.json({ models: [{ name: "models/gemini-4-hydrogen", supportedGenerationMethods: ["generateContent"] }] });
    generations++;
    return Response.json(url.endsWith("completions")
      ? { choices: [{ message: { content: response } }] }
      : { candidates: [{ content: { parts: [{ text: response }] } }] });
  });
  const groq = new GroqProvider();
  const gemini = new GeminiProvider();
  groq.setApiKey("gsk_simulated_section_key_123456");
  gemini.setApiKey("AIzaSySimulatedSectionKey123456789");
  for (const provider of [puter, groq, gemini]) {
    for (const [lang, champ, texte] of samples) {
      const { request } = prepareDraft(champ, "proposer", "", createDemoProject(lang), lang, lang);
      const before = generations;
      response = texte;
      assert.equal((await requestDraft(request, (prompt, options) => provider.generate(prompt, options))).texte, texte);
      assert.equal(generations, before + 1);
    }
  }
});
