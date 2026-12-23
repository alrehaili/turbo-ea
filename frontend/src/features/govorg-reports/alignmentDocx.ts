/** The project alignment report as a Word file. */
import { Document, Packer, Paragraph, TextRun } from "docx";
import { saveAs } from "file-saver";
import {
  buildDocxTable,
  COLOR_BODY,
  DOCX_PAGE_MARGIN_TWIP,
  FONT,
  SIZE_BODY,
  SIZE_H3,
  SPACING_AFTER_DEFAULT,
  SPACING_H3_BEFORE,
} from "@/features/ea-delivery/docxHtml";
import type { ExportSheet } from "@/features/reports/reportExport";

export interface AlignmentDocument {
  title: string;
  /** Statements above the tables: what is assessed, its status, what it is not. */
  lines: string[];
  sheets: ExportSheet[];
  empty: string;
  rtl: boolean;
  filename: string;
}

export function alignmentDocument({ title, lines, sheets, empty, rtl }: AlignmentDocument): Document {
  const text = (value: string, size = SIZE_BODY, heading = false) =>
    new Paragraph({
      bidirectional: rtl,
      spacing: { before: heading ? SPACING_H3_BEFORE : 0, after: SPACING_AFTER_DEFAULT },
      children: [
        new TextRun({ text: value, font: FONT, size, bold: heading, color: COLOR_BODY, rightToLeft: rtl }),
      ],
    });
  return new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: DOCX_PAGE_MARGIN_TWIP,
              right: DOCX_PAGE_MARGIN_TWIP,
              bottom: DOCX_PAGE_MARGIN_TWIP,
              left: DOCX_PAGE_MARGIN_TWIP,
            },
          },
        },
        children: [
          text(title, SIZE_H3 + 6, true),
          ...lines.map((line) => text(line)),
          ...sheets.flatMap((s) => [
            text(s.name, SIZE_H3, true),
            s.rows.length === 0
              ? text(empty)
              : buildDocxTable(
                  s.columns.map((c) => c.label),
                  s.rows.map((row) => s.columns.map((c) => String(row[c.key] ?? ""))),
                ),
          ]),
        ],
      },
    ],
  });
}

export async function exportAlignmentDocx(content: AlignmentDocument): Promise<void> {
  saveAs(await Packer.toBlob(alignmentDocument(content)), content.filename);
}
