import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { demoRoster, riskScore, validateCheckIn } from "../src/shared/attendance";
import type { AppState, AttendanceSession, BleEvidence, CheckInPayload, QrToken } from "../src/shared/types";
import { createAttendanceWorkbook } from "../src/main/workbook";
import { AttendanceService } from "../src/main/attendanceService";

const now = new Date("2026-06-03T02:00:00.000Z");

function session(status: AttendanceSession["status"] = "open"): AttendanceSession {
  return {
    session_id: "S-TEST",
    session_secret: "secret",
    course_code: "CS101",
    course_name: "資料結構",
    class_date: "2026-06-03",
    room: "R301",
    instructor: "教師",
    opened_at: now.toISOString(),
    closed_at: "",
    qr_ttl_seconds: 20,
    challenge_ttl_seconds: 20,
    beacon_policy: "flag-only",
    expected_beacon_id: "CLASSROOM-BEACON-DEMO",
    status,
    notes: ""
  };
}

function token(expiresAt = new Date(now.getTime() + 20_000).toISOString()): QrToken {
  return {
    id: "token-1",
    value: "token-value",
    issued_at: now.toISOString(),
    expires_at: expiresAt,
    reused: false
  };
}

function ble(overrides: Partial<BleEvidence> = {}): BleEvidence {
  return {
    beacon_id: "CLASSROOM-BEACON-DEMO",
    beacon_name: "教室訊號",
    beacon_seen_at: now.toISOString(),
    rssi_min_dbm: -72,
    rssi_max_dbm: -61,
    rssi_avg_dbm: -66,
    rssi_sample_count: 5,
    proximity_score: 76,
    scan_method: "fallback-network",
    ...overrides
  };
}

function payload(overrides: Partial<CheckInPayload> = {}): CheckInPayload {
  return {
    token: "token-value",
    studentId: "B11201001",
    challengeCode: "A1B2",
    qrScannedAt: now.toISOString(),
    ble: ble(),
    deviceFingerprintHash: "device-1",
    ...overrides
  };
}

describe("attendance validation", () => {
  it("flags expired QR tokens", () => {
    const record = validateCheckIn({
      payload: payload(),
      session: session(),
      currentToken: token(new Date(now.getTime() - 1000).toISOString()),
      tokenUsed: false,
      challenge: { code: "A1B2", issued_at: now.toISOString(), expires_at: new Date(now.getTime() + 1000).toISOString() },
      roster: demoRoster(),
      attendance: [],
      now: now.toISOString(),
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      attendanceId: "A1"
    });

    expect(record.status).toBe("FLAGGED");
    expect(record.risk_flags).toContain("QR_EXPIRED");
  });

  it("marks duplicate student check-ins", () => {
    const first = validateCheckIn({
      payload: payload(),
      session: session(),
      currentToken: token(),
      tokenUsed: false,
      challenge: { code: "A1B2", issued_at: now.toISOString(), expires_at: new Date(now.getTime() + 1000).toISOString() },
      roster: demoRoster(),
      attendance: [],
      now: now.toISOString(),
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      attendanceId: "A1"
    });
    const second = validateCheckIn({
      payload: payload({ deviceFingerprintHash: "device-2" }),
      session: session(),
      currentToken: token(),
      tokenUsed: false,
      challenge: { code: "A1B2", issued_at: now.toISOString(), expires_at: new Date(now.getTime() + 1000).toISOString() },
      roster: demoRoster(),
      attendance: [first],
      now: new Date(now.getTime() + 1000).toISOString(),
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      attendanceId: "A2"
    });

    expect(first.status).toBe("PRESENT");
    expect(second.status).toBe("DUPLICATE");
    expect(second.duplicate_of).toBe("A1");
    expect(second.risk_flags).toContain("DUPLICATE_STUDENT");
  });

  it("weights risk flags for instructor review", () => {
    expect(riskScore(["NO_BLE_SIGNAL", "CHALLENGE_MISMATCH"])).toBe(75);
    expect(riskScore(["UNKNOWN_STUDENT", "DUPLICATE_STUDENT", "QR_REUSED"])).toBe(100);
  });
});

describe("workbook generation", () => {
  it("creates the required workbook sheets", async () => {
    const state: AppState = {
      roster: demoRoster(),
      session: session("closed"),
      currentToken: null,
      challenge: null,
      attendance: [],
      auditLog: [],
      lanUrl: "http://127.0.0.1:47321",
      qrDataUrl: "",
      lastWorkbookPath: "",
      serverStatus: "test",
      appVersion: "0.1.0"
    };
    const buffer = await createAttendanceWorkbook(state);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    expect(workbook.getWorksheet("Roster")).toBeTruthy();
    expect(workbook.getWorksheet("Sessions")).toBeTruthy();
    expect(workbook.getWorksheet("Attendance")).toBeTruthy();
    expect(workbook.getWorksheet("Audit_Log")).toBeTruthy();
  });
});

describe("session lifecycle", () => {
  it("marks missing roster students absent on close", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "attendance-test-"));
    const service = new AttendanceService({ dataDir, port: 47321, lanHost: "127.0.0.1", appVersion: "0.1.0" });
    await service.loadDemoRoster();
    await service.startSession(session());
    await service.closeSession();

    const state = service.getState();
    expect(state.session?.status).toBe("closed");
    expect(state.attendance.filter((record) => record.status === "ABSENT")).toHaveLength(state.roster.length);
  });
});
