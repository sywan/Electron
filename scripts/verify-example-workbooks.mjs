import { resolve } from "node:path";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const files = [
  {
    path: resolve(process.cwd(), "examples/demo-roster.xlsx"),
    ranges: ["Roster!A1:I7"],
    sheets: ["Roster"]
  },
  {
    path: resolve(process.cwd(), "examples/demo-attendance-workbook.xlsx"),
    ranges: ["Roster!A1:I7", "Sessions!A1:N2", "Attendance!A1:AF3", "Audit_Log!A1:G3"],
    sheets: ["Roster", "Sessions", "Attendance", "Audit_Log"]
  }
];

for (const file of files) {
  const input = await FileBlob.load(file.path);
  const workbook = await SpreadsheetFile.importXlsx(input);
  for (const range of file.ranges) {
    const result = await workbook.inspect({
      kind: "table",
      range,
      include: "values,formulas",
      tableMaxRows: 8,
      tableMaxCols: 32
    });
    if (!result.ndjson.includes("student_id") && range.includes("Roster")) {
      throw new Error(`Roster headers missing in ${file.path}`);
    }
  }
  const errors = await workbook.inspect({
    kind: "match",
    searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
    options: { useRegex: true, maxResults: 50 },
    summary: "formula error scan"
  });
  if (errors.ndjson.includes('"kind":"cell"')) {
    throw new Error(`Formula error marker found in ${file.path}: ${errors.ndjson}`);
  }
  for (const sheetName of file.sheets) {
    await workbook.render({ sheetName, scale: 1 });
  }
}

console.log("example workbook verification passed");
