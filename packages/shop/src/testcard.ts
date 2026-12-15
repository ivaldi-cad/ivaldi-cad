// The test bend card for the forming shop (WORKLIST F1, D6): one strip to cut and bend per bend-table row, the flat DXF to cut it,
// and a page for the forming shop to write down what it measured. The numbers typed back go to calibrateFromTestBend (core bend.ts), which replaces the row.
// Each strip is bent 90 degrees at its middle, so both outside legs should come out the same.
import PDFDocument from "pdfkit";
import { bendDeduction, bendNote, fractionWithDecimal, type BendRow, type BendTable } from "@gerarden-cad/core";
import { profile, dxfText, type Profile } from "./dxf.ts";

export const STRIP_LENGTH = 6; // CAD: a 6 in strip, long enough to hold in the brake and read with a tape
export const STRIP_WIDTH = 2; // CAD: a 2 in wide strip, wide enough for the bend line to be square

export interface TestStrip { row: BendRow; flat: number; width: number; /** Each outside leg the published numbers predict, 90 degrees at the middle. */ predictedLeg: number; dxfName: string; dxf: string }
export interface TestCard { strips: TestStrip[]; pdf: Uint8Array }

const fromTest = (r: BendRow) => !!r.source?.startsWith("test bend");

/** The strip and its DXF for one row: a plain rectangle on layer 0 and its one bend line, UP 90, across the middle on layer BEND. */
function strip(row: BendRow, table: BendTable): TestStrip {
  const note = bendNote(table, fromTest(row));
  const pr: Profile = profile({ w: STRIP_LENGTH, h: STRIP_WIDTH, r: 0, holes: [], notches: [] });
  const marked: Profile = { ...pr, marks: [{ a: [0, -STRIP_WIDTH / 2], b: [0, STRIP_WIDTH / 2], label: "UP 90" }] };
  return {
    row, flat: STRIP_LENGTH, width: STRIP_WIDTH, predictedLeg: (STRIP_LENGTH + bendDeduction(row, 90)) / 2,
    dxfName: `Test bend ${row.material} ${row.t} - ${STRIP_LENGTH} x ${STRIP_WIDTH} - QTY 1.dxf`,
    dxf: dxfText(marked, `Ivaldi CAD test bend. ${note}`),
  };
}

/** One letter page per six rows: what to cut, where to bend, what the published numbers predict, and blanks for what was measured. */
function pdf(strips: TestStrip[], note: string): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: "LETTER", margin: 36 }); // CAD: page layout, points on a letter sheet
  const parts: Buffer[] = [];
  doc.on("data", (b: Buffer) => parts.push(b));
  const done = new Promise<Uint8Array>((res) => doc.on("end", () => res(new Uint8Array(Buffer.concat(parts)))));
  const cols = [["Material", 62], ["Thick", 44], ["Cut strip", 82], ["Bend at", 50], ["Predicted leg", 62], ["Measured leg A", 74], ["Measured leg B", 74], ["Inside R", 54], ["Done by", 40]] as const; // CAD: page layout, points on a letter sheet
  strips.forEach((s, i) => {
    if (i % 6 === 0) { // CAD: page layout, points on a letter sheet
      if (i) doc.addPage();
      doc.font("Helvetica-Bold").fontSize(16).text("TEST BEND CARD", 36, 40); // CAD: page layout, points on a letter sheet
      doc.font("Helvetica").fontSize(9).fillColor("#333").text([ // CAD: page layout, points on a letter sheet
        "For the forming shop: we cut each strip from the DXF with the same name. Bend it 90 degrees UP on the bend line, on the tool you would use for a real part.",
        "Measure the two outside legs, from the outside of the bend to each end, and the inside radius if you can. Or send us your own bend chart.",
        "Write the numbers in the blanks. We load them into Ivaldi CAD (calibrateFromTestBend) or load your chart (bendTableFromChart).",
        note,
      ].join("\n"), 36, 66, { width: 540 }); // CAD: page layout, points on a letter sheet
      doc.fillColor("#000");
      let x = 36; // CAD: page layout, points on a letter sheet
      for (const [h, w] of cols) { doc.font("Helvetica-Bold").fontSize(7.5).text(h, x + 2, 138, { width: w - 4 }); x += w; } // CAD: page layout, points on a letter sheet
    }
    const y = 160 + (i % 6) * 84; // CAD: page layout, points on a letter sheet
    const vals = [s.row.material, `${fractionWithDecimal(s.row.t)} in`, `${s.flat} x ${s.width}`, `${fractionWithDecimal(s.flat / 2)} in`, `${fractionWithDecimal(s.predictedLeg)} in`, "", "", "", ""];
    let x = 36; // CAD: page layout, points on a letter sheet
    cols.forEach(([, w], c) => {
      doc.lineWidth(0.6).strokeColor("#888").rect(x, y, w, 76).stroke(); // CAD: page layout, points on a letter sheet
      if (vals[c]) doc.font("Helvetica").fontSize(9).fillColor("#000").text(vals[c]!, x + 3, y + 6, { width: w - 6 }); // CAD: page layout, points on a letter sheet
      x += w;
    });
    // The strip, drawn: the cut outline and its bend line, dashed.
    doc.lineWidth(0.8).strokeColor("#000").rect(36 + 62 + 44 + 4, y + 36, 74, 74 * s.width / s.flat * 0.9 > 30 ? 30 : 74 * s.width / s.flat * 0.9).stroke(); // CAD: page layout, points on a letter sheet
    doc.dash(3, { space: 2 }).moveTo(36 + 62 + 44 + 41, y + 33).lineTo(36 + 62 + 44 + 41, y + 69).stroke().undash(); // CAD: page layout, points on a letter sheet
  });
  doc.end();
  return done;
}

/** The card and the strips for every row of a bend table (or only the rows given). */
export async function testBendCard(table: BendTable, rows: readonly BendRow[] = table.rows): Promise<TestCard> {
  const strips = rows.map((r) => strip(r, table));
  const done = rows.filter(fromTest).map((r) => `${r.material} ${fractionWithDecimal(r.t)}`);
  // Published rows keep the warning; rows already worked from a test bend are named, so a mixed card is not mislabelled.
  const note = done.length === 0 ? bendNote(table) : done.length === rows.length ? bendNote(table, true) : `${bendNote(table)} Calibrated from a test bend: ${done.join(", ")}.`;
  return { strips, pdf: await pdf(strips, note) };
}
