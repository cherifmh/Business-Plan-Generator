import { useEffect, useState } from "react";
import { getPdfSource, type PdfSource } from "@/utils/pdfSource";

export function PdfSourceLink({ source }: { source?: PdfSource }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl("");
    if (!source?.localId) return;
    let alive = true;
    let objectUrl = "";
    getPdfSource(source.localId).then((file) => {
      if (!alive || !file) return;
      objectUrl = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
      setUrl(objectUrl);
    }).catch(() => {});
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [source?.localId]);
  if (!source || typeof source.filename !== "string") return null;
  return <div className="mb-3 rounded-md border bg-muted/40 p-3 text-sm">
    {url
      ? <a href={url} target="_blank" rel="noreferrer" className="font-medium text-primary underline">Consulter le PDF d’origine · {source.filename}</a>
      : <span>Document source à consulter dans vos fichiers · {source.filename}</span>}
  </div>;
}
