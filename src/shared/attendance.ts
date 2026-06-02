import type {
  AttendanceRecord,
  AttendanceSession,
  BleEvidence,
  ChallengeWindow,
  CheckInPayload,
  QrToken,
  RiskFlag,
  RosterStudent
} from "./types";

export const ROSTER_COLUMNS = [
  "student_id",
  "department",
  "grade",
  "class_group",
  "name",
  "gmail",
  "enrolled_status",
  "seat_no",
  "notes"
] as const;

export const SESSION_COLUMNS = [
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
] as const;

export const ATTENDANCE_COLUMNS = [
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
] as const;

export const AUDIT_COLUMNS = [
  "event_id",
  "timestamp",
  "event_type",
  "session_id",
  "student_id",
  "actor",
  "details_json"
] as const;

export function demoRoster(): RosterStudent[] {
  return [
    ["B11201001", "資訊工程學系", "二", "A", "王昱安", "b11201001@gm.ncu.edu.tw", "ENROLLED", "01", ""],
    ["B11201002", "資訊工程學系", "二", "A", "林品妤", "b11201002@gm.ncu.edu.tw", "ENROLLED", "02", ""],
    ["B11201003", "資訊工程學系", "二", "A", "陳柏翰", "b11201003@gm.ncu.edu.tw", "ENROLLED", "03", ""],
    ["B11201004", "資訊工程學系", "二", "A", "張雅婷", "b11201004@gm.ncu.edu.tw", "ENROLLED", "04", ""],
    ["B11201005", "資訊工程學系", "二", "A", "黃子軒", "b11201005@gm.ncu.edu.tw", "ENROLLED", "05", ""],
    ["B11201006", "資訊工程學系", "二", "A", "李佳蓉", "b11201006@gm.ncu.edu.tw", "ENROLLED", "06", ""]
  ].map(([student_id, department, grade, class_group, name, gmail, enrolled_status, seat_no, notes]) => ({
    student_id,
    department,
    grade,
    class_group,
    name,
    gmail,
    enrolled_status,
    seat_no,
    notes
  }));
}

export function validChallenge(answer: string, challenge: ChallengeWindow | null, nowMs: number): boolean {
  if (!challenge) return false;
  const normalized = answer.trim().toUpperCase();
  if (normalized === challenge.code && nowMs <= Date.parse(challenge.expires_at)) return true;
  return Boolean(
    challenge.previous_code &&
      normalized === challenge.previous_code &&
      challenge.previous_expires_at &&
      nowMs <= Date.parse(challenge.previous_expires_at)
  );
}

export function computeBleRisk(ble: BleEvidence, nowMs: number): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const seenMs = Date.parse(ble.beacon_seen_at);
  if (!ble.beacon_id || !Number.isFinite(seenMs) || nowMs - seenMs > 10_000) {
    flags.push("NO_BLE_SIGNAL");
  } else if (ble.proximity_score < 60 || (ble.rssi_avg_dbm !== null && ble.rssi_avg_dbm < -82)) {
    flags.push("WEAK_BLE_SIGNAL");
  }
  return flags;
}

export function riskScore(flags: RiskFlag[]): number {
  const weights: Record<RiskFlag, number> = {
    QR_EXPIRED: 35,
    QR_REUSED: 55,
    NO_BLE_SIGNAL: 30,
    WEAK_BLE_SIGNAL: 18,
    CHALLENGE_MISMATCH: 45,
    DUPLICATE_STUDENT: 60,
    DUPLICATE_DEVICE: 35,
    UNKNOWN_STUDENT: 65,
    OUTSIDE_ATTENDANCE_WINDOW: 50,
    NETWORK_ANOMALY: 20
  };
  return Math.min(
    100,
    flags.reduce((total, flag) => total + weights[flag], 0)
  );
}

interface ValidateInput {
  payload: CheckInPayload;
  session: AttendanceSession | null;
  currentToken: QrToken | null;
  tokenUsed: boolean;
  challenge: ChallengeWindow | null;
  roster: RosterStudent[];
  attendance: AttendanceRecord[];
  now: string;
  ipAddress: string;
  userAgent: string;
  attendanceId: string;
}

export function validateCheckIn(input: ValidateInput): AttendanceRecord {
  const {
    payload,
    session,
    currentToken,
    tokenUsed,
    challenge,
    roster,
    attendance,
    now,
    ipAddress,
    userAgent,
    attendanceId
  } = input;
  const nowMs = Date.parse(now);
  const studentId = payload.studentId.trim().toUpperCase();
  const student = roster.find((item) => item.student_id.toUpperCase() === studentId);
  const duplicate = attendance.find(
    (item) => item.session_id === session?.session_id && item.student_id.toUpperCase() === studentId && item.status !== "DUPLICATE"
  );
  const duplicateDevice = attendance.find(
    (item) =>
      item.session_id === session?.session_id &&
      item.device_fingerprint_hash &&
      item.device_fingerprint_hash === payload.deviceFingerprintHash
  );

  const flags: RiskFlag[] = [];
  if (!session || session.status !== "open") flags.push("OUTSIDE_ATTENDANCE_WINDOW");
  if (!student) flags.push("UNKNOWN_STUDENT");
  if (!currentToken || currentToken.value !== payload.token || nowMs > Date.parse(currentToken.expires_at)) flags.push("QR_EXPIRED");
  if (tokenUsed || currentToken?.reused) flags.push("QR_REUSED");
  if (!validChallenge(payload.challengeCode, challenge, nowMs)) flags.push("CHALLENGE_MISMATCH");
  if (duplicate) flags.push("DUPLICATE_STUDENT");
  if (duplicateDevice && duplicateDevice.student_id.toUpperCase() !== studentId) flags.push("DUPLICATE_DEVICE");
  flags.push(...computeBleRisk(payload.ble, nowMs));

  const score = riskScore([...new Set(flags)]);
  const uniqueFlags = [...new Set(flags)];
  const status = duplicate ? "DUPLICATE" : uniqueFlags.length > 0 ? "FLAGGED" : "PRESENT";
  const matchedStudent = student ?? {
    student_id: studentId,
    department: "",
    grade: "",
    class_group: "",
    name: "",
    gmail: "",
    enrolled_status: "",
    seat_no: "",
    notes: ""
  };

  return {
    attendance_id: attendanceId,
    session_id: session?.session_id ?? "",
    checked_at: now,
    student_id: studentId,
    department: matchedStudent.department,
    grade: matchedStudent.grade,
    name: matchedStudent.name,
    gmail: matchedStudent.gmail,
    status,
    qr_token_id: currentToken?.id ?? "",
    qr_issued_at: currentToken?.issued_at ?? "",
    qr_scanned_at: payload.qrScannedAt,
    qr_expires_at: currentToken?.expires_at ?? "",
    challenge_code: payload.challengeCode.trim().toUpperCase(),
    challenge_answered_at: now,
    beacon_id: payload.ble.beacon_id,
    beacon_name: payload.ble.beacon_name,
    beacon_seen_at: payload.ble.beacon_seen_at,
    rssi_min_dbm: payload.ble.rssi_min_dbm,
    rssi_max_dbm: payload.ble.rssi_max_dbm,
    rssi_avg_dbm: payload.ble.rssi_avg_dbm,
    rssi_sample_count: payload.ble.rssi_sample_count,
    proximity_score: payload.ble.proximity_score,
    scan_method: payload.ble.scan_method,
    device_fingerprint_hash: payload.deviceFingerprintHash,
    ip_address: ipAddress,
    user_agent: userAgent,
    duplicate_of: duplicate?.attendance_id ?? "",
    risk_score: score,
    risk_flags: uniqueFlags,
    instructor_review: status === "FLAGGED" ? "待教師確認" : "",
    notes: ""
  };
}

export function summarizeAttendance(roster: RosterStudent[], records: AttendanceRecord[]) {
  const validStudentIds = new Set(
    records.filter((record) => record.status === "PRESENT" || record.status === "LATE" || record.status === "MANUAL").map((record) => record.student_id)
  );
  return {
    present: records.filter((record) => record.status === "PRESENT" || record.status === "MANUAL").length,
    late: records.filter((record) => record.status === "LATE").length,
    flagged: records.filter((record) => record.status === "FLAGGED").length,
    absent: Math.max(0, roster.length - validStudentIds.size),
    duplicate: records.filter((record) => record.status === "DUPLICATE").length
  };
}
