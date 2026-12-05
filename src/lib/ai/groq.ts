import { AIError, DraftFormatError, generationSignal, normalizeAIError, type AIProvider, type GenerationOptions } from "./types";

// Both the settings menu and automatic selection use the documented text models.
export const GROQ_CHAT_MODELS = [
    { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B" },
    { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B" },
    { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B" },
];

const base = "https://api.groq.com/openai/v1";

export class GroqProvider implements AIProvider {
    id = "groq" as const;
    name = "Groq (Expert Rapide)";
    private apiKey = localStorage.getItem("GROQ_API_KEY") || "";
    private lastModel?: string;
    private selectedModel = localStorage.getItem("GROQ_MODEL") || "auto";
    private catalog?: { key: string; expires: number; models: string[] };

    constructor() {
        if (this.selectedModel !== "auto" && !GROQ_CHAT_MODELS.some(model => model.id === this.selectedModel)) {
            this.selectedModel = "auto";
        }
    }

    isReady() { return Boolean(this.apiKey); }
    getDraftModel() { return this.lastModel; }

    setApiKey(key: string) {
        if (key.trim() === this.apiKey) return;
        this.apiKey = key.trim();
        this.catalog = undefined;
        this.lastModel = undefined;
        if (this.apiKey) localStorage.setItem("GROQ_API_KEY", this.apiKey);
        else localStorage.removeItem("GROQ_API_KEY");
    }

    setModel(model: string) {
        if (this.selectedModel === model) return;
        this.selectedModel = model;
        this.lastModel = undefined;
        localStorage.setItem("GROQ_MODEL", model);
    }

    async init() {
        if (!this.apiKey) throw new AIError("key");
    }

    private async selectModel(key: string, selected: string, signal: AbortSignal) {
        if (selected !== "auto") return selected;
        if (!this.catalog || this.catalog.key !== key || this.catalog.expires < Date.now()) {
            const response = await fetch(base + "/models", { headers: { Authorization: "Bearer " + key }, signal });
            if (!response.ok) throw normalizeAIError({ status: response.status }, this.id);
            const data = await response.json() as { data?: Array<{ id: string }> };
            this.catalog = { key, expires: Date.now() + 600000, models: (data.data ?? []).map(model => model.id) };
        }
        const model = GROQ_CHAT_MODELS.find(entry => this.catalog.models.includes(entry.id))?.id;
        if (!model) throw new AIError("model");
        return model;
    }

    async generate(prompt: string, options: GenerationOptions = {}) {
        await this.init();
        const key = this.apiKey;
        const selected = this.selectedModel;
        const signal = generationSignal(options.signal);
        try {
            const model = await this.selectModel(key, selected, signal);
            if (key !== this.apiKey || selected !== this.selectedModel) throw new AIError("changed");
            const qwen = model.startsWith("qwen/");
            // The Qwen route recommends user-only instructions and defaults to instruct mode.
            const messages = qwen ? [{ role: "user", content: [options.systemInstruction, prompt].filter(Boolean).join("\n\n") }] : [
                ...(options.systemInstruction ? [{ role: "system", content: options.systemInstruction }] : []),
                { role: "user", content: prompt },
            ];
            const response = await fetch(base + "/chat/completions", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
                signal,
                body: JSON.stringify({
                    model, messages, temperature: options.temperature ?? 0.3,
                    max_completion_tokens: options.maxTokens ?? 1000,
                    ...(options.responseFormat === "json" && { response_format: { type: "json_object" } }),
                    ...(model.startsWith("openai/gpt-oss-") && { reasoning_effort: "low" }),
                    ...(qwen && options.responseFormat === "json" && { reasoning_format: "hidden" }),
                }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                if (response.status === 400 && data.error?.code === "json_validate_failed") throw new DraftFormatError();
                throw normalizeAIError({ status: response.status, error: data.error }, this.id);
            }
            const choice = data.choices?.[0];
            if (choice?.finish_reason === "length") throw new AIError("truncated");
            if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) throw new AIError("refusal");
            const content = choice?.message?.content;
            if (typeof content !== "string" || !content.trim()) throw new AIError("empty");
            if (key === this.apiKey && selected === this.selectedModel) this.lastModel = data.model || model;
            return content;
        } catch (error) {
            throw normalizeAIError(signal.aborted ? signal.reason : error, this.id);
        }
    }
}
