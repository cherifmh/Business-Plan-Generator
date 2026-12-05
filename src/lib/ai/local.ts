import type { Pipeline } from "@xenova/transformers";
import type { AIProvider, GenerationOptions } from "./types";

export class LocalProvider implements AIProvider {
    id = "local" as const;
    name = "Modèle local";
    private generator: Pipeline | null = null;
    private loading?: Promise<void>;

    isReady() { return !!this.generator; }

    async init(progressCallback?: (data: Record<string, unknown>) => void) {
        if (this.generator) return;
        if (!this.loading) this.loading = (async () => {
            const { pipeline, env } = await import("@xenova/transformers");
            env.allowLocalModels = false;
            env.useBrowserCache = true;
            this.generator = await pipeline("text2text-generation", "Xenova/LaMini-Flan-T5-783M", {
                progress_callback: progressCallback,
            }) as unknown as Pipeline;
        })().finally(() => { this.loading = undefined; });
        return this.loading;
    }

    async generate(prompt: string, options: GenerationOptions = {}) {
        options.signal?.throwIfAborted();
        await this.init();
        options.signal?.throwIfAborted();
        const temperature = options.temperature ?? 0.7;
        const output = await this.generator([options.systemInstruction, prompt].filter(Boolean).join("\n\n"), {
            max_new_tokens: options.maxTokens ?? 400, temperature: temperature || 1, do_sample: temperature > 0,
        }) as Array<{ generated_text: string }>;
        options.signal?.throwIfAborted();
        return output[0]?.generated_text?.trim() || "";
    }

    async release() {
        await this.loading?.catch(() => undefined);
        if (!this.generator) return;
        await this.generator.dispose();
        this.generator = null;
    }
}
