import fs from "node:fs/promises";
import { resolve } from "node:path";
import ExcelJS from "exceljs";

const outputDir = resolve(process.cwd(), "examples");

const rosterColumns = [
  "student_id",
  "department",
  "grade",
  "class_group",
  "name",
  "gmail",
  "enrolled_status",
  "seat_no",
  "notes"
];

const sessionColumns = [
  "session_id",
  "course_code",
  "course_name",
  "class_date",
  "room",
  "instructor",
  "opened_at",
  "closed_at",
  "qr_ttl_seconds",
  "challenge_ttl_seconds",
  "beacon_policy",
  "expected_beacon_id",
  "status",
  "notes"
];

const attendanceColumns = [
  "attendance_id",
  "session_id",
  "checked_at",
  "student_id",
  "department",
  "grade",
  "name",
  "gmail",
  "status",
  "qr_token_id",
  "qr_issued_at",
  "qr_scanned_at",
  "qr_expires_at",
  "challenge_code",
  "challenge_answered_at",
  "beacon_id",
  "beacon_name",
  "beacon_seen_at",
  "rssi_min_dbm",
  "rssi_max_dbm",
  "rssi_avg_dbm",
  "rssi_sample_count",
  "proximity_score",
  "scan_method",
  "device_fingerprint_hash",
  "ip_address",
  "user_agent",
  "duplicate_of",
  "risk_score",
  "risk_flags",
  "instructor_review",
  "notes"
];

const auditColumns = ["event_id", "timestamp", "event_type", "session_id", "student_id", "actor", "details_json"];

const rosterRows = [
  ["B11201001", "資訊工程學系", "二", "A", "王昱安", "b11201001@gm.ncu.edu.tw", "ENROLLED", "01", ""],
  ["B11201002", "資訊工程學系", "二", "A", "林品妤", "b11201002@gm.ncu.edu.tw", "ENROLLED", "02", ""],
  ["B11201003", "資訊工程學系", "二", "A", "陳柏翰", "b11201003@gm.ncu.edu.tw", "ENROLLED", "03", ""],
  ["B11201004", "資訊工程學系", "二", "A", "張雅婷", "b11201004@gm.ncu.edu.tw", "ENROLLED", "04", ""],
  ["B11201005", "資訊工程學系", "二", "A", "黃子軒", "b11201005@gm.ncu.edu.tw", "ENROLLED", "05", ""],
  ["B11201006", "資訊工程學系", "二", "A", "李佳蓉", "b11201006@gm.ncu.edu.tw", "ENROLLED", "06", ""]
];

function addSheet(workbook, name, columns, rows) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns.map((key) => ({
    header: key,
    key,
    width: Math.min(Math.max(key.length + 4, 14), 34)
  }));
  rows.forEach((row) => {
    const values = {};
    columns.forEach((column, index) => {
      values[column] = row[index] ?? "";
    });
    sheet.addRow(values);
  });
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF2F5F73" }
  };
  header.alignment = { vertical: "middle", horizontal: "center" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length }
  };
}

async function saveWorkbook(workbook, path) {
  workbook.creator = "Local Attendance App";
  workbook.created = new Date();
  workbook.modified = new Date();
  await workbook.xlsx.writeFile(path);
}

await fs.mkdir(outputDir, { recursive: true });

const rosterWorkbook = new ExcelJS.Workbook();
addSheet(rosterWorkbook, "Roster", rosterColumns, rosterRows);
await saveWorkbook(rosterWorkbook, resolve(outputDir, "demo-roster.xlsx"));

const fullWorkbook = new ExcelJS.Workbook();
addSheet(fullWorkbook, "Roster", rosterColumns, rosterRows);
addSheet(fullWorkbook, "Sessions", sessionColumns, [
  [
    "S-DEMO-20260603",
    "CS101",
    "資料結構",
    "2026-06-03",
    "工程五館 301",
    "授課教師",
    "2026-06-03T01:00:00.000Z",
    "2026-06-03T02:00:00.000Z",
    20,
    20,
    "flag-only",
    "CLASSROOM-BEACON-DEMO",
    "closed",
    "範例資料：瀏覽器 BLE 不穩定時使用 fallback 並保留風險欄位。"
  ]
]);
addSheet(fullWorkbook, "Attendance", attendanceColumns, [
  [
    "A-DEMO-001",
    "S-DEMO-20260603",
    "2026-06-03T01:04:12.000Z",
    "B11201001",
    "資訊工程學系",
    "二",
    "王昱安",
    "b11201001@gm.ncu.edu.tw",
    "PRESENT",
    "qr-demo-001",
    "2026-06-03T01:04:00.000Z",
    "2026-06-03T01:04:08.000Z",
    "2026-06-03T01:04:20.000Z",
    "A1B2",
    "2026-06-03T01:04:12.000Z",
    "CLASSROOM-BEACON-DEMO",
    "教室訊號 fallback",
    "2026-06-03T01:04:10.000Z",
    -74,
    -58,
    -66,
    5,
    76,
    "fallback-network",
    "demo-device-hash-001",
    "192.168.68.12",
    "Mobile Safari",
    "",
    0,
    "",
    "",
    ""
  ],
  [
    "A-DEMO-002",
    "S-DEMO-20260603",
    "2026-06-03T01:07:35.000Z",
    "B11201002",
    "資訊工程學系",
    "二",
    "林品妤",
    "b11201002@gm.ncu.edu.tw",
    "FLAGGED",
    "qr-demo-003",
    "2026-06-03T01:07:20.000Z",
    "2026-06-03T01:07:33.000Z",
    "2026-06-03T01:07:40.000Z",
    "9F3C",
    "2026-06-03T01:07:35.000Z",
    "",
    "",
    "",
    "",
    "",
    "",
    0,
    0,
    "fallback-network",
    "demo-device-hash-002",
    "192.168.68.41",
    "Chrome Android",
    "",
    30,
    "NO_BLE_SIGNAL",
    "待教師確認",
    "示範可疑紀錄，不靜默拒絕。"
  ]
]);
addSheet(fullWorkbook, "Audit_Log", auditColumns, [
  [
    "E-DEMO-001",
    "2026-06-03T01:00:00.000Z",
    "session_opened",
    "S-DEMO-20260603",
    "",
    "instructor",
    "{\"course_code\":\"CS101\",\"room\":\"工程五館 301\"}"
  ],
  [
    "E-DEMO-002",
    "2026-06-03T01:04:12.000Z",
    "student_check_in",
    "S-DEMO-20260603",
    "B11201001",
    "student",
    "{\"status\":\"PRESENT\",\"riskFlags\":[]}"
  ]
]);
await saveWorkbook(fullWorkbook, resolve(outputDir, "demo-attendance-workbook.xlsx"));
