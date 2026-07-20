import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { PokerRecord, RetroRecord } from "./db";

function header(doc: jsPDF, title: string, subtitle: string) {
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 26, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(title, 14, 12);
  doc.setFontSize(9);
  doc.text(subtitle, 14, 19);
  doc.setTextColor(20, 20, 20);
}

function fmtDate(ts: number) {
  return new Date(ts).toLocaleString("pt-BR");
}

export function exportPokerPDF(rec: PokerRecord) {
  const doc = new jsPDF();
  header(doc, "Planning Poker", `Sala: ${rec.roomId} — ${fmtDate(rec.savedAt)}`);

  doc.setFontSize(12);
  doc.text("História / Tarefa estimada", 14, 38);
  doc.setFontSize(11);
  doc.setTextColor(80, 80, 80);
  const storyLines = doc.splitTextToSize(rec.story || "(sem título)", 180);
  doc.text(storyLines, 14, 45);
  doc.setTextColor(20, 20, 20);

  const summaryY = 45 + storyLines.length * 6 + 4;
  doc.setFontSize(11);
  doc.text(
    `Média: ${rec.average ?? "—"}    •    Consenso: ${rec.consensus ? "Sim" : "Não"}    •    Votos: ${rec.votes.length}`,
    14,
    summaryY,
  );

  autoTable(doc, {
    startY: summaryY + 6,
    head: [["Participante", "Estimativa"]],
    body: rec.votes.map((v) => [v.name, v.value]),
    headStyles: { fillColor: [37, 99, 235] },
    styles: { fontSize: 10 },
  });

  doc.save(`planning-poker-${rec.roomId}-${rec.id.slice(0, 6)}.pdf`);
}

export function exportRetroPDF(rec: RetroRecord) {
  const doc = new jsPDF();
  header(doc, "Retrospectiva", `Sala: ${rec.roomId} — ${fmtDate(rec.savedAt)}`);

  let y = 36;
  for (const col of rec.columns) {
    const cards = rec.cards
      .filter((c) => c.columnId === col.id)
      .sort((a, b) => b.votes - a.votes);

    doc.setFontSize(13);
    doc.setTextColor(20, 20, 20);
    doc.text(`${col.title}  (${cards.length})`, 14, y);
    y += 2;

    autoTable(doc, {
      startY: y + 2,
      head: [["Item", "Autor", "Votos"]],
      body: cards.length
        ? cards.map((c) => [
            (c.merged && c.merged.length
              ? c.text + c.merged.map((m) => `\n  • ${m}`).join("")
              : c.text),
            c.authorName,
            String(c.votes),
          ])
        : [["(nenhum item)", "", ""]],
      headStyles: { fillColor: hexToRgb(col.color) },
      styles: { fontSize: 10, cellWidth: "wrap" },
      columnStyles: { 0: { cellWidth: 130 } },
      margin: { left: 14, right: 14 },
    });

    // @ts-expect-error lastAutoTable é adicionado pelo plugin em runtime
    y = (doc.lastAutoTable?.finalY ?? y) + 10;

    if (y > doc.internal.pageSize.getHeight() - 30) {
      doc.addPage();
      y = 20;
    }
  }

  doc.save(`retrospectiva-${rec.roomId}-${rec.id.slice(0, 6)}.pdf`);
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}
