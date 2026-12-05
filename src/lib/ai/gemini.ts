import { AIError, generationSignal, normalizeAIError, type AIProvider, type GenerationOptions } from "./types";

const base = "https://generativelanguage.googleapis.com/v1beta/models";
const preferredModels = ["gemini-3.1-flash-lite", "gemini-2.5-flash-lite"];

export class GeminiProvider implements AIProvider {
    id = "gemini" as const;
    name = "Google Gemini";
    private apiKey = import.meta.env?.VITE_GEMINI_API_KEY || localStorage.getItem("GEMINI_API_KEY") || "";
    private catalog?: { key: string; expires: number; model: string };
    private lastModel?: string;

    isReady() { return Boolean(this.apiKey); }
    getDraftModel() { return this.lastModel; }

    setApiKey(key: string) {
        if (key.trim() === this.apiKey) return;
        this.apiKey = key.trim();
        this.catalog = undefined;
        this.lastModel = undefined;
        if (this.apiKey) localStorage.setItem("GEMINI_API_KEY", this.apiKey);
        else localStorage.removeItem("GEMINI_API_KEY");
    }

    async init() {
        if (!this.apiKey) throw new AIError("key");
    }

    async generate(prompt: string, options: GenerationOptions = {}) {
        await this.init();
        const key = this.apiKey;
        const signal = generationSignal(options.signal);
        const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
        try {
            if (!this.catalog || this.catalog.key !== key || this.catalog.expires < Date.now()) {
                const response = await fetch(base + "?pageSize=1000", { headers, signal });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw normalizeAIError({ status: response.status, error: data.error }, this.id);
                const model = preferredModels.find(name => data.models?.some(entry =>
                    entry.name === "models/" + name && entry.supportedGenerationMethods?.includes("generateContent")));
                if (!model) throw new AIError("model");
                this.catalog = { key, expires: Date.now() + 3600000, model };
            }
            const model = this.catalog.model;
            if (key !== this.apiKey) throw new AIError("changed");
            const reply = await fetch(base + "/" + model + ":generateContent", {
                method: "POST", headers, signal,
                body: JSON.stringify({
                    contents: [{ role: "user", parts: [{ text: prompt }] }],
                    ...(options.systemInstruction && { systemInstruction: { parts: [{ text: options.systemInstruction }] } }),
                    generationConfig: {
                        temperature: options.temperature,
                        maxOutputTokens: options.maxTokens,
                        ...(options.responseFormat === "json" && { responseMimeType: "application/json" }),
                        thinkingConfig: model.startsWith("gemini-3") ? { thinkingLevel: "MINIMAL" } : { thinkingBudget: 0 },
                    },
                }),
            });
            const data = await reply.json().catch(() => ({}));
            if (!reply.ok) throw normalizeAIError({ status: reply.status, error: data.error }, this.id);
            const candidate = data.candidates?.[0];
            if (candidate?.finishReason === "MAX_TOKENS") throw new AIError("truncated");
            if (data.promptFeedback?.blockReason || /SAFETY|PROHIBITED_CONTENT|RECITATION/.test(candidate?.finishReason ?? "")) {
                throw new AIError("refusal");
            }
            const content = candidate?.content?.parts?.filter(part => !part.thought && typeof part.text === "string")
                .map(part => part.text).join("");
            if (!content?.trim()) throw new AIError("empty");
            if (key === this.apiKey) this.lastModel = data.modelVersion || model;
            return content;
        } catch (error) {
            throw normalizeAIError(signal.aborted ? signal.reason : error, this.id);
        }
    }
}
