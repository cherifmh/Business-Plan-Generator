import {
    GEMINI_EXCLUDED_MODELS,
    GEMINI_QUALIFIED_MODELS,
    clearCachedModels,
    getCachedModels,
    setCachedModels,
    sortModelsForTask,
} from "./modelRegistry";
import {
    AIError,
    generationSignal,
    normalizeAIError,
    parseRetryAfterMs,
    type AIProvider,
    type GenerationOptions,
    type ModelCapability,
    type TaskComplexity,
} from "./types";

const base = "https://generativelanguage.googleapis.com/v1beta/models";
const CATALOG_TTL_MS = 3600000;
const MAX_ATTEMPTS = 3;

function pause(ms: number, signal: AbortSignal) {
    if (ms <= 0) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
        if (signal.aborted) { reject(signal.reason); return; }
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        signal.addEventListener("abort", onAbort, { once: true });
    });
}

function isStableOfficialId(id: string): boolean {
    if (!id || GEMINI_EXCLUDED_MODELS.has(id)) return false;
    // Never auto-select preview/experimental aliases or redirected latest tags.
    if (/(?:-preview|-exp|-latest|experimental)/i.test(id)) return false;
    return true;
}

export class GeminiProvider implements AIProvider {
    id = "gemini" as const;
    name = "Google Gemini";
    private apiKey = localStorage.getItem("GEMINI_API_KEY") || "";
    private lastModel?: string;
    private fallbackUsed = false;
    private wasTruncated = false;

    isReady() { return Boolean(this.apiKey); }
    getDraftModel() { return this.lastModel; }
    getFallbackUsed() { return this.fallbackUsed; }
    getWasTruncated() { return this.wasTruncated; }

    setApiKey(key: string) {
        const trimmed = key.trim();
        if (trimmed === this.apiKey) return;
        this.apiKey = trimmed;
        clearCachedModels(this.id);
        this.lastModel = undefined;
        this.fallbackUsed = false;
        if (this.apiKey) localStorage.setItem("GEMINI_API_KEY", this.apiKey);
        else localStorage.removeItem("GEMINI_API_KEY");
    }

    clearApiKey() {
        this.setApiKey("");
    }

    async init() {
        if (!this.apiKey) throw new AIError("key");
    }

    async discoverModels(forceRefresh = false, signal?: AbortSignal): Promise<ModelCapability[]> {
        await this.init();
        const key = this.apiKey;
        if (!forceRefresh) {
            const cached = getCachedModels(this.id, key);
            if (cached) return cached.models;
        } else {
            clearCachedModels(this.id);
        }

        const effectiveSignal = signal ?? generationSignal();
        const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
        const availableIds = new Set<string>();
        let pageToken: string | undefined;

        for (let page = 0; page < 5; page++) {
            const query = pageToken ? `?pageSize=1000&pageToken=${encodeURIComponent(pageToken)}` : "?pageSize=1000";
            const response = await fetch(base + query, { headers, signal: effectiveSignal });
            const data = await response.json().catch(() => ({})) as {
                models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
                nextPageToken?: string;
                error?: unknown;
            };
            if (!response.ok) throw normalizeAIError({ status: response.status, error: data.error }, this.id);
            for (const entry of data.models ?? []) {
                const rawName = entry.name || "";
                const id = rawName.startsWith("models/") ? rawName.slice("models/".length) : rawName;
                if (!entry.supportedGenerationMethods?.includes("generateContent")) continue;
                if (!isStableOfficialId(id)) continue;
                availableIds.add(id);
            }
            if (!data.nextPageToken) break;
            pageToken = data.nextPageToken;
        }

        const qualified = GEMINI_QUALIFIED_MODELS
            .filter(entry => availableIds.has(entry.id))
            .map(entry => ({ ...entry, available: true, lastVerifiedAt: new Date().toISOString().slice(0, 10) }));
        setCachedModels(this.id, key, qualified, CATALOG_TTL_MS);
        return qualified;
    }

    private buildThinkingConfig(spec: ModelCapability, complexity: TaskComplexity) {
        if (!spec.reasoning) return undefined;
        if (spec.reasoning.param === "thinkingLevel") {
            const desired = complexity === "complex"
                ? (spec.reasoning.complexLevel ?? spec.reasoning.defaultLevel)
                : (spec.reasoning.simpleLevel ?? spec.reasoning.defaultLevel);
            const supported = spec.reasoning.supportedLevels ?? [];
            const level = desired && supported.includes(desired) ? desired : supported[0];
            return level ? { thinkingLevel: level } : undefined;
        }
        if (spec.reasoning.param === "thinkingBudget") {
            return { thinkingBudget: typeof spec.reasoning.disableValue === "number" ? spec.reasoning.disableValue : 0 };
        }
        return undefined;
    }

    private buildBody(spec: ModelCapability, prompt: string, options: GenerationOptions, complexity: TaskComplexity) {
        const thinkingConfig = this.buildThinkingConfig(spec, complexity);
        const generationConfig: Record<string, unknown> = {
            ...(options.temperature !== undefined && { temperature: options.temperature }),
            ...(options.maxTokens !== undefined && { maxOutputTokens: Math.min(options.maxTokens, spec.maxOutputTokens) }),
            ...(options.responseFormat === "json" && spec.supportsJson && { responseMimeType: "application/json" }),
            ...(thinkingConfig && { thinkingConfig }),
        };
        return {
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            ...(options.systemInstruction && { systemInstruction: { parts: [{ text: options.systemInstruction }] } }),
            generationConfig,
        };
    }

    private extractText(
        data: {
            candidates?: Array<{
                finishReason?: string;
                content?: { parts?: Array<{ thought?: boolean; text?: string }> };
            }>;
            promptFeedback?: { blockReason?: string };
        },
    ): { text: string; truncated: boolean } {
        const candidate = data.candidates?.[0];
        if (data.promptFeedback?.blockReason || /SAFETY|PROHIBITED_CONTENT|RECITATION|SPII|BLOCKLIST/i.test(candidate?.finishReason ?? "")) {
            throw new AIError("refusal");
        }
        const truncated = candidate?.finishReason === "MAX_TOKENS";
        const content = candidate?.content?.parts
            ?.filter(part => !part.thought && typeof part.text === "string")
            .map(part => part.text)
            .join("");
        if (!content?.trim()) throw new AIError(truncated ? "truncated" : "empty");
        return { text: content, truncated };
    }

    private async selectCandidates(
        key: string,
        options: GenerationOptions,
        signal: AbortSignal,
        forceRefresh = false,
    ): Promise<ModelCapability[]> {
        const discovered = await this.discoverModels(forceRefresh, signal);
        if (key !== this.apiKey) throw new AIError("changed");
        const complexity: TaskComplexity = options.taskComplexity ?? (options.responseFormat === "json" ? "structured" : "simple");
        const ordered = sortModelsForTask(discovered, complexity, options.responseFormat === "json");
        if (!ordered.length) throw new AIError("model");
        return ordered.slice(0, MAX_ATTEMPTS);
    }

    async generate(prompt: string, options: GenerationOptions = {}) {
        await this.init();
        const key = this.apiKey;
        const signal = generationSignal(options.signal);
        const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
        const complexity: TaskComplexity = options.taskComplexity ?? (options.responseFormat === "json" ? "structured" : "simple");

        try {
            let refreshed = false;
            let candidates = await this.selectCandidates(key, options, signal, false);
            let attempt = 0;

            for (let index = 0; index < candidates.length && attempt < MAX_ATTEMPTS; index++) {
                attempt++;
                const spec = candidates[index];
                if (key !== this.apiKey) throw new AIError("changed");
                const reply = await fetch(base + "/" + spec.id + ":generateContent", {
                    method: "POST",
                    headers,
                    signal,
                    body: JSON.stringify(this.buildBody(spec, prompt, options, complexity)),
                });
                const data = await reply.json().catch(() => ({}));
                if (!reply.ok) {
                    const retryAfterMs = parseRetryAfterMs(reply.headers?.get?.("retry-after"));
                    const issue = normalizeAIError({ status: reply.status, error: data.error, retryAfterMs }, this.id);
                    if (issue.code === "key" || issue.code === "account" || issue.code === "parameters" || issue.code === "plan") {
                        throw issue;
                    }
                    if (issue.code === "model" && !refreshed) {
                        refreshed = true;
                        candidates = await this.selectCandidates(key, options, signal, true);
                        index = -1;
                        continue;
                    }
                    const canRetry = (issue.code === "quota" || issue.code === "upstreamRate" || issue.code === "model"
                    || issue.code === "unavailable" || issue.code === "empty" || issue.code === "truncated")
                    && index < candidates.length - 1 && attempt < MAX_ATTEMPTS;
                    if (!canRetry) throw issue;
                    if (issue.code === "quota" && retryAfterMs && retryAfterMs <= 2500) {
                        await pause(retryAfterMs, signal);
                    } else if (issue.code === "unavailable") {
                        await pause(Math.min(1200, 350 * attempt), signal);
                    }
                    continue;
                }
                const { text, truncated } = this.extractText(data);
                if (key === this.apiKey) {
                    this.lastModel = data.modelVersion || spec.id;
                    this.fallbackUsed = index > 0;
                    this.wasTruncated = truncated;
                }
                return text;
            }
            throw new AIError("model");
        } catch (error) {
            throw normalizeAIError(signal.aborted ? signal.reason : error, this.id);
        }
    }
}
