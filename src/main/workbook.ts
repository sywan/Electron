import ExcelJS from "exceljs";
import {
  ATTENDANCE_COLUMNS,
  AUDIT_COLUMNS,
  ROSTER_COLUMNS,
  SESSION_COLUMNS
} from "../shared/attendance";
import type { AppState, AttendanceRecord, AuditEvent, RosterStudent } from "../shared/types";

function styleHeader(worksheet: ExcelJS.Worksheet) {
  const header = worksheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF2F5F73" }
  };
  header.alignment = { vertical: "middle", horizontal: "center" };
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: worksheet.columnCount }
  };
}

function addSheet<T extends object>(workbook: ExcelJS.Workbook, name: string, columns: readonly string[], rows: T[]) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns.map((key) => ({
    header: key,
    key,
    width: Math.min(Math.max(key.length + 4, 14), 34)
  }));
  rows.forEach((row) => {
    const normalized: Record<string, unknown> = {};
    const source = row as Record<string, unknown>;
    columns.forEach((key) => {
      const value = source[key];
      normalized[key] = Array.isArray(value) ? value.join(",") : value ?? "";
    });
    sheet.addRow(normalized);
  });
  styleHeader(sheet);
  sheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE4E8EB" } },
        bottom: { style: "thin", color: { argb: "FFE4E8EB" } }
      };
    });
  });
}

export async function createAttendanceWorkbook(state: AppState): Promise<ExcelJS.Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Local Attendance App";
  workbook.created = new Date();
  workbook.modified = new Date();

  addSheet<RosterStudent>(workbook, "Roster", ROSTER_COLUMNS, state.roster);
  addSheet(workbook, "Sessions", SESSION_COLUMNS, state.session ? [state.session] : []);
  addSheet<AttendanceRecord>(workbook, "Attendance", ATTENDANCE_COLUMNS, state.attendance);
  addSheet<AuditEvent>(workbook, "Audit_Log", AUDIT_COLUMNS, state.auditLog);

  return workbook.xlsx.writeBuffer();
}

export async function readRosterWorkbook(path: string): Promise<RosterStudent[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(path);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    throw new Error(`無法讀取 Excel 名冊，請確認檔案是一般 .xlsx workbook。(${message})`);
  }
  const sheet = workbook.getWorksheet("Roster") ?? workbook.worksheets[0];
  if (!sheet) throw new Error("找不到可讀取的工作表。請確認名冊包含 Roster sheet 或第一個 sheet 有 student_id 欄位。");

  const headerRow = sheet.getRow(1);
  const headers = new Map<string, number>();
  headerRow.eachCell((cell, columnNumber) => {
    headers.set(String(cell.value ?? "").trim(), columnNumber);
  });

  if (!headers.has("student_id")) {
    throw new Error("名冊缺少 student_id 欄位。請使用 examples/demo-roster.xlsx 的欄位格式。");
  }

  const roster = sheet
    .getRows(2, sheet.rowCount - 1)
    ?.map((row) => {
      const get = (key: string) => String(row.getCell(headers.get(key) ?? 0).value ?? "").trim();
      return {
        student_id: get("student_id"),
        department: get("department"),
        grade: get("grade"),
        class_group: get("class_group"),
        name: get("name"),
        gmail: get("gmail"),
        enrolled_status: get("enrolled_status"),
        seat_no: get("seat_no"),
        notes: get("notes")
      };
    })
    .filter((student) => student.student_id) ?? [];

  if (!roster.length) throw new Error("名冊沒有可匯入的學生資料。");
  return roster;
}
