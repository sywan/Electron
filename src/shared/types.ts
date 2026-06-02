export type AttendanceStatus =
  | "PRESENT"
  | "LATE"
  | "FLAGGED"
  | "DUPLICATE"
  | "MANUAL"
  | "ABSENT";

export type RiskFlag =
  | "QR_EXPIRED"
  | "QR_REUSED"
  | "NO_BLE_SIGNAL"
  | "WEAK_BLE_SIGNAL"
  | "CHALLENGE_MISMATCH"
  | "DUPLICATE_STUDENT"
  | "DUPLICATE_DEVICE"
  | "UNKNOWN_STUDENT"
  | "OUTSIDE_ATTENDANCE_WINDOW"
  | "NETWORK_ANOMALY";

export type SessionStatus = "idle" | "open" | "paused" | "closed";

export interface RosterStudent {
  student_id: string;
  department: string;
  grade: string;
  class_group: string;
  name: string;
  gmail: string;
  enrolled_status: string;
  seat_no: string;
  notes: string;
}

export interface AttendanceSession {
  session_id: string;
  session_secret: string;
  course_code: string;
  course_name: string;
  class_date: string;
  room: string;
  instructor: string;
  opened_at: string;
  closed_at: string;
  qr_ttl_seconds: number;
  challenge_ttl_seconds: number;
  beacon_policy: "required" | "flag-only" | "fallback";
  expected_beacon_id: string;
  status: SessionStatus;
  notes: string;
}

export interface QrToken {
  id: string;
  value: string;
  issued_at: string;
  expires_at: string;
  reused: boolean;
}

export interface ChallengeWindow {
  code: string;
  issued_at: string;
  expires_at: string;
  previous_code?: string;
  previous_expires_at?: string;
}

export interface BleEvidence {
  beacon_id: string;
  beacon_name: string;
  beacon_seen_at: string;
  rssi_min_dbm: number | null;
  rssi_max_dbm: number | null;
  rssi_avg_dbm: number | null;
  rssi_sample_count: number;
  proximity_score: number;
  scan_method: "ble" | "fallback-network" | "manual-challenge" | "simulated";
}

export interface AttendanceRecord {
  attendance_id: string;
  session_id: string;
  checked_at: string;
  student_id: string;
  department: string;
  grade: string;
  name: string;
  gmail: string;
  status: AttendanceStatus;
  qr_token_id: string;
  qr_issued_at: string;
  qr_scanned_at: string;
  qr_expires_at: string;
  challenge_code: string;
  challenge_answered_at: string;
  beacon_id: string;
  beacon_name: string;
  beacon_seen_at: string;
  rssi_min_dbm: number | null;
  rssi_max_dbm: number | null;
  rssi_avg_dbm: number | null;
  rssi_sample_count: number;
  proximity_score: number;
  scan_method: string;
  device_fingerprint_hash: string;
  ip_address: string;
  user_agent: string;
  duplicate_of: string;
  risk_score: number;
  risk_flags: RiskFlag[];
  instructor_review: string;
  notes: string;
}

export interface AuditEvent {
  event_id: string;
  timestamp: string;
  event_type: string;
  session_id: string;
  student_id: string;
  actor: "instructor" | "student" | "system";
  details_json: string;
}

export interface AppState {
  roster: RosterStudent[];
  session: AttendanceSession | null;
  currentToken: QrToken | null;
  challenge: ChallengeWindow | null;
  attendance: AttendanceRecord[];
  auditLog: AuditEvent[];
  lanUrl: string;
  qrDataUrl: string;
  lastWorkbookPath: string;
  serverStatus: string;
  appVersion: string;
}

export interface RosterImportResult {
  path: string;
  fileName: string;
  count: number;
}

export interface CheckInPayload {
  token: string;
  studentId: string;
  challengeCode: string;
  qrScannedAt: string;
  ble: BleEvidence;
  deviceFingerprintHash: string;
}
