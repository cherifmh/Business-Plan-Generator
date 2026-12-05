import { AIError, generationSignal, normalizeAIError, type AIProvider, type GenerationOptions } from "./types";

export const PUTER_MODEL = "infron:qwen/qwen3.8-27b:free";

type ChatMessage = { role: "system" | "user"; content: string };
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
    ai: { chat: (messages: ChatMessage[], options: {
        model: string; temperature?: number; max_tokens?: number; normalize: boolean; signal: AbortSignal;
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

    getDraftModel() { return this.model; }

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
        await this.init();
        if (!this.isSignedIn()) throw new AIError(this.expired ? "expired" : "auth");
        const signal = generationSignal(options.signal);
        signal.throwIfAborted();
        try {
            const messages: ChatMessage[] = [];
            if (options.systemInstruction) messages.push({ role: "system", content: options.systemInstruction });
            messages.push({ role: "user", content: prompt });
            const result = await sdk().ai.chat(messages, {
                model: PUTER_MODEL, temperature: options.temperature, max_tokens: options.maxTokens, normalize: true, signal,
            });
            if (typeof result === "string") {
                if (!result.trim()) throw new AIError("empty");
                this.model = PUTER_MODEL;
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
            this.model = result?.model || PUTER_MODEL;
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
