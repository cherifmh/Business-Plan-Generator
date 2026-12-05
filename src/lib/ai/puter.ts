import { AIError, generationSignal, normalizeAIError, type AIProvider, type GenerationOptions } from "./types";

export const PUTER_MODEL = "infron:qwen/qwen3.8-27b:free";
export const PUTER_FREE_MODELS = [
    { id: PUTER_MODEL, provider: "infron", label: "Qwen 3.8 27B · Infron" },
    { id: "openrouter:google/gemma-4-26b-a4b-it:free", provider: "openrouter", label: "Gemma 4 26B · OpenRouter" },
] as const;

type Content = string | Array<{ type: string; text?: string }>;
type ChatResponse = string | {
    message?: { content?: Content; refusal?: string };
    content?: Content;
    model?: string;
    finish_reason?: string;
    stopReason?: string;
    error?: unknown;
};
type Puter = {
    ai: { chat: (prompt: string, options: {
        model: string; provider: string; fallback: false; max_tokens?: number; normalize: boolean; signal: AbortSignal;
    }) => Promise<ChatResponse> };
    auth: { isSignedIn: () => boolean; signIn: (options?: { request_auth: boolean }) => Promise<unknown> };
};
const sdk = () => (window as Window & { puter?: Puter }).puter;

export class PuterProvider implements AIProvider {
    id = "puter" as const;
    name = "Puter";
    private model?: string;
    private loading?: Promise<void>;
    private signingIn?: Promise<void>;
    private expired = false;
    private selected = PUTER_FREE_MODELS.find(model => model.id === localStorage.getItem("PUTER_MODEL")) ?? PUTER_FREE_MODELS[0];

    getDraftModel() { return this.model; }
    getSelectedModel() { return this.selected.id; }

    setModel(id: string) {
        const selected = PUTER_FREE_MODELS.find(model => model.id === id);
        if (!selected || selected === this.selected) return;
        this.selected = selected;
        this.model = undefined;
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
            const script = document.createElement("script");
            const fail = () => {
                window.clearTimeout(timer);
                script.remove();
                reject(new AIError("sdk"));
            };
            const timer = window.setTimeout(fail, 20000);
            script.src = "https://js.puter.com/v2/";
            script.async = true;
            script.onload = () => {
                if (!this.isReady()) { fail(); return; }
                window.clearTimeout(timer);
                resolve();
            };
            script.onerror = fail;
            document.head.appendChild(script);
        }).finally(() => { this.loading = undefined; });
        return this.loading;
    }

    async signIn() {
        if (!this.isReady()) throw new AIError("sdk");
        if (this.isSignedIn()) return;
        // Call the SDK before yielding the click's activation to another task.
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

    async generate(prompt: string, options: GenerationOptions = {}) {
        const selected = this.selected;
        await this.init();
        if (!this.isSignedIn()) throw new AIError(this.expired ? "expired" : "auth");
        if (selected !== this.selected) throw new AIError("changed");
        const signal = generationSignal(options.signal);
        signal.throwIfAborted();
        try {
            const context = [options.systemInstruction, prompt].filter(Boolean).join("\n\n");
            const result = await sdk().ai.chat(context, {
                model: selected.id, provider: selected.provider, fallback: false,
                max_tokens: options.maxTokens, normalize: true, signal,
            });
            if (selected !== this.selected) throw new AIError("changed");
            if (typeof result === "string") {
                if (!result.trim()) throw new AIError("empty");
                this.model = selected.id;
                return result;
            }
            if (result?.error) throw result;
            const stop = result?.finish_reason;
            if (stop === "length" || result?.stopReason === "max_tokens") throw new AIError("truncated");
            if (stop === "content_filter" || result?.message?.refusal || result?.stopReason === "refusal") throw new AIError("refusal");
            if (stop === "tool_calls" || result?.stopReason === "tool_use") throw new AIError("format");
            const content = result?.message?.content ?? result?.content;
            const text = Array.isArray(content)
                ? content.filter(block => block?.type === "text" && typeof block.text === "string").map(block => block.text).join("")
                : content;
            if (typeof text !== "string" || !text.trim()) throw new AIError("empty");
            this.model = result?.model || selected.id;
            return text;
        } catch (error) {
            const issue = normalizeAIError(signal.aborted ? signal.reason : error, this.id);
            if (issue.code === "expired" || issue.code === "auth") {
                this.expired = true;
                this.model = undefined;
                throw new AIError("expired");
            }
            throw issue;
        }
    }
}
