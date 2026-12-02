// Diagnostic manuel depuis l’application, après consentement pour le fournisseur configuré.
import { aiManager } from "./src/lib/ai/manager";

export async function testProvider() {
  const provider = aiManager.getProviderId();
  if (!aiManager.isReady()) throw new Error("Configurez d’abord le fournisseur de rédaction.");
  return aiManager.generateSection("Bonjour, réponds en un mot.", { provider, purpose: "section", maxTokens: 50 });
}
