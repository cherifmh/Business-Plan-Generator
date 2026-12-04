import { useMessages } from "@/i18n/languageContext";
import { useEffect, useState } from "react";
import { getPdfSource, type PdfSource } from "@/utils/pdfSource";

export function PdfSourceLink({ source }: { source?: PdfSource }) {
  const localized = useMessages();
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
      ? <a href={url} target="_blank" rel="noreferrer" className="font-medium text-primary underline">{localized("pdfSourceLink_consulter_le_pdf_d_origine")} {source.filename}</a>
      : <span>{localized("pdfSourceLink_document_source_a_consulter_dans_vos_fichiers")} {source.filename}</span>}
  </div>;
}
