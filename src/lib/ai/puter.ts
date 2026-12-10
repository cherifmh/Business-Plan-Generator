import {
    PUTER_ADVICE_MODEL,
    PUTER_QUALIFIED_MODELS,
    clearCachedModels,
    getCachedModels,
    setCachedModels,
    sortModelsForTask,
} from "./modelRegistry";
import {
    AIError,
    generationSignal,
    normalizeAIError,
    type AIProvider,
    type GenerationOptions,
    type ModelCapability,
} from "./types";

export const PUTER_AUTO_MODEL = "auto";
export const PUTER_MODEL = "openrouter:google/gemma-4-26b-a4b-it:free";
const PUTER_FREE_ROUTER = "openrouter:openrouter/free";
export const PUTER_FREE_MODELS = [
    { id: PUTER_AUTO_MODEL, provider: "auto", label: "Automatique (modèles gratuits)" },
    ...PUTER_QUALIFIED_MODELS.map(model => ({
        id: model.id,
        provider: model.upstreamProvider ?? "puter",
        label: model.label,
    })),
] as const;

type Content = string | Array<{ type: string; text?: string }>;
type ChatResponse = string | {
    message?: { content?: Content; refusal?: string; reasoning?: string };
    choices?: Array<{ finish_reason?: string; message?: { content?: Content; refusal?: string } }>;
    content?: Content;
    text?: string;
    model?: string;
    finish_reason?: string;
    stopReason?: string;
    error?: unknown;
};
interface PuterRawModel {
    id?: string;
    puterId?: string;
    costs?: Record<string, number>;
    input_cost_key?: string;
    output_cost_key?: string;
    modalities?: { input?: string[]; output?: string[] };
}
type Puter = {
    ai: {
        chat: (prompt: string, options?: {
            model?: string;
            provider?: string;
            fallback?: boolean;
            max_tokens?: number;
            reasoning_effort?: "low" | "none";
            temperature?: number;
            normalize?: boolean;
            signal?: AbortSignal;
        }) => Promise<ChatResponse>;
        listModels?: (provider?: string) => Promise<PuterRawModel[]>;
    };
    auth: { isSignedIn: () => boolean; signIn: (options?: { request_auth: boolean }) => Promise<unknown> };
};
const sdk = () => (window as Window & { puter?: Puter }).puter;
const CATALOG_TTL_MS = 600000;
const MAX_AUTO_ATTEMPTS = 2;
const ADVICE_PRIMARY_TIMEOUT_MS = 30_000;

function isZeroCostTextModel(raw: PuterRawModel): boolean {
    const id = String(raw.puterId || raw.id || "");
    if (!id) return false;
    const input = raw.costs?.[raw.input_cost_key ?? "prompt"];
    const output = raw.costs?.[raw.output_cost_key ?? "completion"];
    const isFreeCost = input === undefined && output === undefined
        ? id.endsWith(":free") || id === PUTER_FREE_ROUTER
        : input === 0 && output === 0;
    if (!isFreeCost) return false;
    if (Array.isArray(raw.modalities?.output) && !raw.modalities.output.includes("text")) return false;
    if (Array.isArray(raw.modalities?.output) && raw.modalities.output.includes("audio")) return false;
    if (/uncensored|toolcall:free|lyria/i.test(id)) return false;
    return true;
}

function toCapability(raw: PuterRawModel): ModelCapability | null {
    const id = String(raw.puterId || raw.id || "");
    if (!id) return null;
    const qualified = PUTER_QUALIFIED_MODELS.find(entry => entry.id === id);
    return qualified ? { ...qualified, available: true, lastVerifiedAt: new Date().toISOString().slice(0, 10) } : null;
}

export class PuterProvider implements AIProvider {
    id = "puter" as const;
    name = "Puter";
    private model?: string;
    private fallbackUsed = false;
    private wasTruncated = false;
    private loading?: Promise<void>;
    private signingIn?: Promise<void>;
    private expired = false;
    private selected = PUTER_FREE_MODELS.some(model => model.id === localStorage.getItem("PUTER_MODEL"))
        ? (localStorage.getItem("PUTER_MODEL") as string)
        : PUTER_AUTO_MODEL;

    getDraftModel() { return this.model; }
    getFallbackUsed() { return this.fallbackUsed; }
    getWasTruncated() { return this.wasTruncated; }
    getSelectedModel() { return this.selected; }

    setModel(id: string) {
        if (!PUTER_FREE_MODELS.some(model => model.id === id) || id === this.selected) return;
        this.selected = id;
        this.model = undefined;
        this.fallbackUsed = false;
        localStorage.setItem("PUTER_MODEL", id);
    }

    isReady() {
        const puter = sdk();
        return typeof puter?.ai?.chat === "function" && typeof puter?.auth?.signIn === "function"
            && typeof puter?.auth?.isSignedIn === "function";
    }

    isSignedIn() { return this.isReady() && !this.expired && sdk().auth.isSignedIn(); }

    async init() {
        if (this.isReady()) return;
        if (!this.loading) this.loading = new Promise<void>((resolve, reject) => {
            const existing = typeof document.querySelector === "function"
                ? document.querySelector<HTMLScriptElement>('script[src="https://js.puter.com/v2/"]')
                : null;
            const script = existing ?? document.createElement("script");
            const fail = () => {
                window.clearTimeout(timer);
                if (!existing) script.remove();
                reject(new AIError("sdk"));
            };
            const timer = window.setTimeout(fail, 20000);
            const handleLoad = () => {
                if (!this.isReady()) { fail(); return; }
                window.clearTimeout(timer);
                resolve();
            };
            script.addEventListener?.("load", handleLoad, { once: true });
            script.addEventListener?.("error", fail, { once: true });
            if (!existing) {
                script.src = "https://js.puter.com/v2/";
                script.async = true;
                script.onload = handleLoad;
                script.onerror = fail;
                document.head.appendChild(script);
            }
        }).finally(() => { this.loading = undefined; });
        return this.loading;
    }

    async signIn() {
        // Trigger SDK auth immediately when ready to preserve click user-activation.
        if (!this.isReady()) await this.init();
        if (!this.isReady()) throw new AIError("sdk");
        if (this.isSignedIn()) return;
        if (!this.signingIn) this.signingIn = (async () => {
            try {
                await sdk().auth.signIn(this.expired ? { request_auth: true } : undefined);
                if (!sdk().auth.isSignedIn()) throw new AIError("auth");
                this.expired = false;
            } catch (error) {
                throw normalizeAIError(error, this.id);
            }
        })().finally(() => { this.signingIn = undefined; });
        return this.signingIn;
    }

    async discoverModels(forceRefresh = false): Promise<ModelCapability[]> {
        if (!forceRefresh) {
            const cached = getCachedModels(this.id, "free");
            if (cached) return cached.models;
        } else {
            clearCachedModels(this.id);
        }
        let discovered: ModelCapability[] = [];
        try {
            const ai = sdk()?.ai;
            if (typeof ai?.listModels === "function") {
                const raw = await ai.listModels();
                if (Array.isArray(raw)) {
                    discovered = raw
                        .filter(isZeroCostTextModel)
                        .map(toCapability)
                        .filter((item): item is ModelCapability => Boolean(item));
                }
            }
        } catch {
            // Keep pre-qualified free list if dynamic listModels fails.
        }
        const finalModels = discovered.length > 0
            ? discovered
            : PUTER_QUALIFIED_MODELS.map(model => ({ ...model, available: true }));
        setCachedModels(this.id, "free", finalModels, CATALOG_TTL_MS);
        return finalModels;
    }

    private candidateModels(selected: string, options: GenerationOptions): string[] {
        if (selected !== PUTER_AUTO_MODEL) {
            return [selected];
        }
        if (options.puterTask === "editorAdvice" && options.responseFormat !== "json") {
            return [PUTER_ADVICE_MODEL, PUTER_FREE_ROUTER];
        }
        const complexity = options.taskComplexity ?? (options.responseFormat === "json" ? "structured" : "simple");
        return sortModelsForTask(PUTER_QUALIFIED_MODELS, complexity, options.responseFormat === "json")
            .slice(0, MAX_AUTO_ATTEMPTS).map(model => model.id);
    }

    private extractText(result: ChatResponse): { text: string; truncated: boolean } {
        if (typeof result === "string") {
            if (!result.trim()) throw new AIError("empty");
            return { text: result, truncated: false };
        }
        if (result?.error) throw result;
        const firstChoice = result?.choices?.[0];
        const stop = result?.finish_reason ?? firstChoice?.finish_reason;
        const truncated = stop === "length" || result?.stopReason === "max_tokens";
        if (stop === "content_filter" || result?.message?.refusal || firstChoice?.message?.refusal || result?.stopReason === "refusal") {
            throw new AIError("refusal");
        }
        if (stop === "tool_calls" || result?.stopReason === "tool_use") throw new AIError("format");
        const content = result?.message?.content ?? firstChoice?.message?.content ?? result?.content ?? result?.text;
        const text = Array.isArray(content)
            ? content
                .filter(block => (block?.type === "text" || block?.type === "output_text") && typeof block.text === "string")
                .map(block => block.text)
                .join("")
            : content;
        if (typeof text !== "string" || !text.trim()) throw new AIError(truncated ? "truncated" : "empty");
        return { text, truncated };
    }

    async generate(prompt: string, options: GenerationOptions = {}) {
        const selected = this.selected;
        await this.init();
        if (!this.isSignedIn()) throw new AIError(this.expired ? "expired" : "auth");
        if (selected !== this.selected) throw new AIError("changed");
        const signal = generationSignal(options.signal);
        signal.throwIfAborted();

        const candidates = this.candidateModels(selected, options);
        if (!candidates.length) throw new AIError("model");
        const context = [options.systemInstruction, prompt].filter(Boolean).join("\n\n");
        const reasoningEffort = options.puterReasoningEffort
            ?? ((options.taskComplexity ?? "simple") === "simple" ? "low" : undefined);
        let lastError: AIError | undefined;

        for (let index = 0; index < candidates.length; index++) {
            const model = candidates[index];
            signal.throwIfAborted();
            if (selected !== this.selected) throw new AIError("changed");
            const reserveFallbackTime = model === PUTER_ADVICE_MODEL && index === 0 && candidates.length > 1;
            const attemptSignal = reserveFallbackTime
                ? AbortSignal.any([signal, AbortSignal.timeout(ADVICE_PRIMARY_TIMEOUT_MS)]) : signal;
            try {
                const result = await sdk().ai.chat(context, {
                    model,
                    // BPG owns the single model fallback in automatic mode.
                    fallback: false,
                    ...(model === PUTER_ADVICE_MODEL && { reasoning_effort: "low" as const }),
                    ...(model === PUTER_FREE_ROUTER && options.responseFormat !== "json" && reasoningEffort
                        && { reasoning_effort: reasoningEffort }),
                    max_tokens: options.maxTokens,
                    ...(options.temperature !== undefined && { temperature: options.temperature }),
                    normalize: true,
                    signal: attemptSignal,
                });
                attemptSignal.throwIfAborted();
                if (selected !== this.selected) throw new AIError("changed");
                const { text, truncated } = this.extractText(result);
                this.model = (typeof result === "object" && result?.model) ? result.model : model;
                this.fallbackUsed = index > 0;
                this.wasTruncated = truncated;
                return text;
            } catch (error) {
                const issue = normalizeAIError(attemptSignal.aborted ? attemptSignal.reason : error, this.id);
                if (issue.code === "expired" || issue.code === "auth") {
                    this.expired = true;
                    this.model = undefined;
                    throw new AIError("expired");
                }
                if (issue.code === "cancel" || issue.code === "changed" || issue.code === "credits" || issue.code === "plan"
                    || issue.code === "parameters" || issue.code === "refusal"
                    || issue.code === "format" || issue.code === "account") {
                    throw issue;
                }
                lastError = issue;
                const retryable = issue.code === "upstreamRate" || issue.code === "model"
                    || issue.code === "unavailable" || issue.code === "empty" || issue.code === "truncated"
                    || (reserveFallbackTime && issue.code === "timeout" && !signal.aborted);
                if (!retryable || index === candidates.length - 1) throw issue;
            }
        }
        throw lastError ?? new AIError("unavailable");
    }
}
