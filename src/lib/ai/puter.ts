import { DraftFormatError, type AIProvider, type GenerationOptions } from "./types";

type ChatMessage = { role: "system" | "user"; content: string };
type ChatResponse = string | { message?: { content?: string }; content?: string; model?: string; finish_reason?: string };
type Puter = { ai: { chat: (messages: ChatMessage[], options: { temperature?: number; max_tokens?: number; normalize: boolean }) => Promise<ChatResponse> } };
const sdk = () => (window as Window & { puter?: Puter }).puter;

export class PuterProvider implements AIProvider {
    id = "puter" as const;
    name = "Puter";
    private model?: string;
    getDraftModel() { return this.model; }
    private loading?: Promise<void>;

    isReady() { return !!sdk()?.ai; }

    async init() {
        if (this.isReady()) return;
        if (!this.loading) this.loading = new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            const fail = () => {
                window.clearTimeout(timer);
                script.remove();
                reject(new Error("Puter est indisponible. Vérifiez votre connexion puis réessayez."));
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

    async generate(prompt: string, options: GenerationOptions = {}) {
        await this.init();
        const messages: ChatMessage[] = [];
        if (options.systemInstruction) messages.push({ role: "system", content: options.systemInstruction });
        messages.push({ role: "user", content: prompt });
        const result = await sdk().ai.chat(messages, { temperature: options.temperature, max_tokens: options.maxTokens, normalize: true });
        if (options.responseFormat === "json" && typeof result === "object" && result?.finish_reason === "length") {
            throw new DraftFormatError();
        }
        this.model = typeof result === "object" ? result.model : undefined;
        const content = typeof result === "string" ? result : result?.message?.content || result?.content;
        if (typeof content !== "string" || !content.trim()) throw new Error("Puter a retourné une réponse vide.");
        return content;
    }
}
