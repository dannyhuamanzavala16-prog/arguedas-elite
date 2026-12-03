import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportToPdf(
  filename: string,
  title: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString('es-PE')}`, 14, 20);

  autoTable(doc, {
    head: [headers],
    body: rows.map((row) => row.map((v) => (v === null || v === undefined ? '' : String(v)))),
    startY: 25,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    margin: { left: 14, right: 14 },
  });

  const name = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(name);
}
