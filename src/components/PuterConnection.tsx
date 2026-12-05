import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/languageContext";
import { aiErrorText, aiText } from "@/i18n/aiMessages";
import { aiManager } from "@/lib/ai/manager";
import { normalizeAIError } from "@/lib/ai/types";
import { PUTER_MODEL } from "@/lib/ai/puter";

export function PuterConnection({ onConnected }: { onConnected?: () => void }) {
  const { language } = useLanguage();
  const puter = aiManager.providers.puter;
  const [ready, setReady] = useState(() => puter.isReady());
  const [signedIn, setSignedIn] = useState(() => puter.isSignedIn());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function connect() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (ready) await puter.signIn();
      else await puter.init();
      setReady(puter.isReady());
      setSignedIn(puter.isSignedIn());
      if (puter.isSignedIn()) onConnected?.();
    } catch (failure) {
      const issue = normalizeAIError(failure, "puter");
      setError(ready && issue.code === "cancel" ? aiText(language, "signInCancelled") : aiErrorText(language, issue));
    } finally {
      setPending(false);
    }
  }

  const connected = signedIn && puter.isSignedIn();
  return <div className="space-y-2 rounded-md border p-3 text-start text-sm" dir={language === "ar" ? "rtl" : "ltr"} data-puter-connection>
    <p className="break-all font-medium" dir="ltr">{PUTER_MODEL}</p>
    {connected ? <p role="status">{aiText(language, "signedIn")}</p> : <>
      <Button type="button" variant="outline" size="sm" onClick={connect} disabled={pending} aria-busy={pending}>
        {aiText(language, pending ? (ready ? "signingIn" : "loading") : ready ? "signIn" : "load")}
      </Button>
      <p className="text-muted-foreground">{aiText(language, "loadHelp")}</p>
    </>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </div>;
}
