import { bankingTranslator } from "@/i18n/bankingMessages";
import type { Language } from "@/i18n/language";
import { downloadBytes } from "./pdfAttachments";

export async function exportBankingPdf(reportContent: string, projectTitle: string, language: Language = "fr") {
    const t = bankingTranslator(language);
    const rtl = language === "ar";
    const [{ jsPDF }, { drawDocumentTable }, { setupUnicodePdf, startsRightToLeft }] = await Promise.all([
        import("jspdf"), import("./documentPdf"), import("./documentUnicode"),
    ]);
    const doc = new jsPDF({ format: "a4", compress: true, putOnlyUsedFonts: true });
    const printableReport = reportContent
        .replace(/✅/gu, "✓").replace(/❌/gu, "✗")
        .replace(/⚠\uFE0F?/gu, t("warning")).replace(/ℹ\uFE0F?/gu, t("info"));
    await setupUnicodePdf(doc, jsPDF, [printableReport, projectTitle, t("reportTitle")]);
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 18;
    const contentWidth = pageWidth - (2 * margin);
    let currentY = 24;

    const ensurePage = (nextHeight = 6) => {
        if (currentY + nextHeight > 270) {
            doc.addPage();
            currentY = 24;
        }
    };

    const normalizeInlineMarkdown = (line: string) =>
        line
            .replace(/^#{1,6}\s*/g, "")
            .replace(/\*\*/g, "")
            .replace(/`/g, "")
            .replace(/^\s*[-•*]\s*/g, "• ")
            .replace(/\|/g, " | ")
            .replace(/\s+/g, " ")
            .trim();

    const writeParagraph = (text: string, lineHeight = 5.3) => {
        const clean = normalizeInlineMarkdown(text);
        if (!clean) return;
        const lines = doc.splitTextToSize(clean, contentWidth);
        const inputRtl = startsRightToLeft(clean);
        lines.forEach((line: string) => {
            ensurePage(lineHeight);
            doc.text(line, rtl || inputRtl ? pageWidth - margin : margin, currentY, { align: rtl || inputRtl ? "right" : "left", isInputRtl: inputRtl });
            currentY += lineHeight;
        });
    };

    const extractSections = (raw: string) => {
        const blocks = raw.split(/(?=^##\s+)/m).map(s => s.trim()).filter(Boolean);
        return blocks.map((block) => {
            const m = block.match(/^##\s+(.+)$/m);
            const title = m ? normalizeInlineMarkdown(m[1]) : t("reportContent");
            const content = m ? block.slice(m[0].length).trim() : block;
            return { title, content };
        });
    };

    const drawMarkdownTable = (tableLines: string[]) => {
        const rows = tableLines
            .map(l => l.trim())
            .filter(Boolean)
            .map(l => l.replace(/^\|/, "").replace(/\|$/, ""))
            .map(l => l.split("|").map(c => normalizeInlineMarkdown(c)))
            .filter(cells => cells.some(cell => cell.length > 0))
            .filter(cells => !cells.every(cell => /^:?-{3,}:?$/.test(cell)));

        if (rows.length === 0) return;

        const head = [rows[0]];
        const body = rows.slice(1);
        drawDocumentTable(doc, {
            startY: currentY,
            head,
            body,
            theme: "grid",
            margin: { left: margin, right: margin },
            styles: { font: "helvetica", fontSize: 8.5, cellPadding: 2.5, overflow: "linebreak" },
        });
        currentY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY
            ? (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
            : currentY + 8;
    };

    // Titre impératif
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text(t("reportTitle"), pageWidth / 2, currentY, { align: "center" });
    currentY += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    writeParagraph(t("projectLabel", projectTitle || t("na")), 5.5);
    currentY += 2;

    const sections = extractSections(printableReport);
    const sourceSections = sections.length > 0
        ? sections
        : [{ title: t("reportFallback"), content: reportContent }];

    sourceSections.forEach(({ title, content }) => {
        ensurePage(10);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(12);
        writeParagraph(title, 6);
        currentY += 1;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);

        const lines = content.split("\n");
        let pendingTable: string[] = [];

        const flushTable = () => {
            if (pendingTable.length > 0) {
                drawMarkdownTable(pendingTable);
                pendingTable = [];
            }
        };

        lines.forEach((rawLine) => {
            const line = rawLine.trim();
            if (!line) {
                flushTable();
                currentY += 2;
                return;
            }

            if (line.startsWith("|")) {
                pendingTable.push(line);
                return;
            }

            flushTable();
            writeParagraph(line);
        });

        flushTable();
        currentY += 4;
    });

    const safeProjectName = (projectTitle || t("projectName"))
        .trim()
        .replace(/[^\p{L}\p{N}\p{Mark}_-]+/gu, "_");
    downloadBytes(new Uint8Array(doc.output("arraybuffer")), `${t("filePrefix")}_${safeProjectName}.pdf`, "application/pdf");
}
