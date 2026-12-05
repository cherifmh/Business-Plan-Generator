export interface AIProvider {
    id: 'local' | 'groq' | 'puter' | 'gemini' | 'huggingface' | 'mistral' | 'cohere';
    name: string;
    isReady: () => boolean;
    init: (progressCallback?: (data: Record<string, unknown>) => void) => Promise<void>;
    generate: (
        prompt: string,
        options?: GenerationOptions
    ) => Promise<string>;
    release?: () => Promise<void>;
}

export type AIProviderId = AIProvider['id'];

export interface GenerationOptions {
    maxTokens?: number;
    temperature?: number;
    systemInstruction?: string;
    responseFormat?: "json";
}

export class DraftFormatError extends Error {
    constructor(message = "La réponse du service est illisible. Vous pouvez réessayer.") {
        super(message);
    }
}

