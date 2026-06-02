import { EventEmitter } from "node:events";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { nanoid } from "nanoid";
import {
  demoRoster,
  summarizeAttendance,
  validateCheckIn
} from "../shared/attendance";
import type {
  AppState,
  AttendanceRecord,
  AttendanceSession,
  AuditEvent,
  CheckInPayload,
  QrToken,
  RosterStudent
} from "../shared/types";
import { createAttendanceWorkbook, readRosterWorkbook } from "./workbook";

type EventName = "changed";

function clampSeconds(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

interface ServiceOptions {
  dataDir: string;
  port: number;
  lanHost: string;
  appVersion: string;
}

export class AttendanceService extends EventEmitter {
  private state: AppState;
  private dataDir: string;
  private tokenUsed = new Set<string>();

  constructor(options: ServiceOptions) {
    super();
    this.dataDir = options.dataDir;
    this.state = {
      roster: [],
      session: null,
      currentToken: null,
      challenge: null,
      attendance: [],
      auditLog: [],
      lanUrl: `http://${options.lanHost}:${options.port}`,
      qrDataUrl: "",
      lastWorkbookPath: "",
      serverStatus: "啟動中",
      appVersion: options.appVersion
    };
  }

  override on(event: EventName, listener: () => void): this {
    return super.on(event, listener);
  }

  getState(): AppState {
    void this.refreshDynamic();
    return structuredClone(this.state);
  }

  setServerReady(lanHost: string, port: number) {
    this.state.lanUrl = `http://${lanHost}:${port}`;
    this.state.serverStatus = `LAN 簽到服務：${this.state.lanUrl}`;
    this.emit("changed");
  }

  async loadDemoRoster() {
    this.state.roster = demoRoster();
    await this.audit("demo_roster_loaded", "", "instructor", { count: this.state.roster.length });
    this.emit("changed");
  }

  async importRoster(path: string) {
    this.state.roster = await readRosterWorkbook(path);
    await this.audit("roster_imported", "", "instructor", { path, count: this.state.roster.length });
    this.emit("changed");
    return {
      path,
      fileName: basename(path),
      count: this.state.roster.length
    };
  }

  async startSession(input: Partial<AttendanceSession>) {
    const now = new Date();
    this.state.session = {
      session_id: `S-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${nanoid(6).toUpperCase()}`,
      session_secret: randomBytes(18).toString("hex"),
      course_code: input.course_code || "CS-LOCAL",
      course_name: input.course_name || "本機課堂點名",
      class_date: input.class_date || now.toISOString().slice(0, 10),
      room: input.room || "教室",
      instructor: input.instructor || "授課教師",
      opened_at: now.toISOString(),
      closed_at: "",
      qr_ttl_seconds: clampSeconds(Number(input.qr_ttl_seconds || 20), 15, 120),
      challenge_ttl_seconds: Number(input.challenge_ttl_seconds || 20),
      beacon_policy: input.beacon_policy || "flag-only",
      expected_beacon_id: input.expected_beacon_id || "CLASSROOM-BEACON-DEMO",
      status: "open",
      notes: input.notes || "BLE 不可用時採用本機網路與動態驗證碼並標記風險。"
    };
    this.state.attendance = [];
    this.state.auditLog = [];
    this.tokenUsed.clear();
    await this.audit("session_opened", this.state.session.session_id, "instructor", this.state.session);
    await this.rotateTokenAndChallenge();
    await this.autosaveWorkbook();
    this.emit("changed");
  }

  async pauseSession() {
    if (!this.state.session || this.state.session.status === "closed") return;
    this.state.session.status = this.state.session.status === "paused" ? "open" : "paused";
    await this.audit("session_status_changed", this.state.session.session_id, "instructor", { status: this.state.session.status });
    this.emit("changed");
  }

  async closeSession() {
    if (!this.state.session) return;
    this.state.session.status = "closed";
    this.state.session.closed_at = new Date().toISOString();
    await this.markMissingAbsent();
    await this.audit("session_closed", this.state.session.session_id, "instructor", summarizeAttendance(this.state.roster, this.state.attendance));
    await this.autosaveWorkbook();
    this.emit("changed");
  }

  async manualPresent(studentId: string) {
    const student = this.state.roster.find((item) => item.student_id === studentId);
    if (!student || !this.state.session) return;
    const now = new Date().toISOString();
    const record: AttendanceRecord = {
      attendance_id: randomUUID(),
      session_id: this.state.session.session_id,
      checked_at: now,
      student_id: student.student_id,
      department: student.department,
      grade: student.grade,
      name: student.name,
      gmail: student.gmail,
      status: "MANUAL",
      qr_token_id: "",
      qr_issued_at: "",
      qr_scanned_at: "",
      qr_expires_at: "",
      challenge_code: "",
      challenge_answered_at: now,
      beacon_id: "",
      beacon_name: "",
      beacon_seen_at: "",
      rssi_min_dbm: null,
      rssi_max_dbm: null,
      rssi_avg_dbm: null,
      rssi_sample_count: 0,
      proximity_score: 0,
      scan_method: "manual",
      device_fingerprint_hash: "",
      ip_address: "",
      user_agent: "",
      duplicate_of: "",
      risk_score: 0,
      risk_flags: [],
      instructor_review: "人工通過",
      notes: ""
    };
    this.state.attendance.push(record);
    await this.audit("manual_present", this.state.session.session_id, "instructor", { studentId });
    await this.autosaveWorkbook();
    this.emit("changed");
  }

  async markAbsent(studentId: string) {
    const student = this.state.roster.find((item) => item.student_id === studentId);
    if (!student || !this.state.session) return;
    const existing = this.state.attendance.find((item) => item.student_id === studentId && item.status === "ABSENT");
    if (existing) return;
    this.state.attendance.push(this.createAbsentRecord(student));
    await this.audit("manual_absent", this.state.session.session_id, "instructor", { studentId });
    await this.autosaveWorkbook();
    this.emit("changed");
  }

  async submitCheckIn(payload: CheckInPayload, ipAddress: string, userAgent: string) {
    await this.refreshDynamic();
    const now = new Date().toISOString();
    const token = this.state.currentToken;
    const record = validateCheckIn({
      payload,
      session: this.state.session,
      currentToken: token,
      tokenUsed: token ? this.tokenUsed.has(token.value) : false,
      challenge: this.state.challenge,
      roster: this.state.roster,
      attendance: this.state.attendance,
      now,
      ipAddress,
      userAgent,
      attendanceId: randomUUID()
    });

    if (token?.value === payload.token) {
      this.tokenUsed.add(token.value);
      this.state.currentToken = { ...token, reused: true };
    }

    this.state.attendance.push(record);
    await this.audit("student_check_in", record.session_id, "student", {
      studentId: record.student_id,
      status: record.status,
      riskFlags: record.risk_flags
    });
    await this.autosaveWorkbook();
    this.emit("changed");
    return record;
  }

  async exportWorkbook(targetPath?: string) {
    const outputPath =
      targetPath ||
      join(this.dataDir, `attendance-${this.state.session?.session_id ?? "draft"}.xlsx`);
    await mkdir(this.dataDir, { recursive: true });
    const buffer = await createAttendanceWorkbook(this.state);
    await writeFile(outputPath, Buffer.from(buffer));
    this.state.lastWorkbookPath = outputPath;
    await this.audit("workbook_exported", this.state.session?.session_id ?? "", "system", { outputPath });
    this.emit("changed");
    return outputPath;
  }

  getCheckInPage(token: string) {
    const safeToken = token.replaceAll('"', "");
    return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>課堂簽到</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Noto Sans TC","Segoe UI",sans-serif;background:#eef4f2;color:#17211f}
    main{min-height:100dvh;display:grid;place-items:center;padding:20px}
    form{width:min(420px,100%);background:#fff;border:1px solid #d8e1de;border-radius:8px;padding:22px;box-shadow:0 18px 60px rgba(22,41,36,.12)}
    h1{margin:0 0 6px;font-size:26px}.step{font-size:13px;color:#58706a;margin-bottom:20px}
    label{display:block;font-size:14px;font-weight:700;margin:16px 0 8px}
    input{width:100%;box-sizing:border-box;border:1px solid #b9c8c4;border-radius:6px;padding:13px 12px;font-size:18px}
    button{width:100%;border:0;border-radius:6px;background:#21645a;color:#fff;font-weight:800;font-size:16px;padding:14px;margin-top:18px}
    button.secondary{background:#e5efec;color:#17443d}.hint{color:#58706a;font-size:13px;line-height:1.45;margin:-2px 0 8px}.status{padding:12px;border-radius:6px;background:#f1f6f4;color:#244d46;margin-top:14px;line-height:1.45}
    .ok{background:#e1f5e9;color:#15592e}.warn{background:#fff3d6;color:#744d00}
  </style>
</head>
<body>
  <main>
    <form id="form">
      <h1>課堂簽到</h1>
      <div class="step">掃描 QR → 輸入學號 → 偵測教室訊號 → 輸入驗證碼 → 完成</div>
      <label for="studentId">學號</label>
      <input id="studentId" autocomplete="username" required />
      <button class="secondary" id="scan" type="button">偵測教室訊號</button>
      <div id="bleStatus" class="status">尚未偵測。若手機瀏覽器不支援 BLE，會使用本機網路 fallback 並留下風險紀錄。</div>
      <label for="challengeCode">4 碼驗證碼</label>
      <div class="hint">英文字母不分大小寫，例如 a1b2 與 A1B2 相同。</div>
      <input id="challengeCode" maxlength="4" required />
      <button type="submit">送出簽到</button>
      <div id="result" class="status"></div>
    </form>
  </main>
  <script>
    const token = "${safeToken}";
    const scannedAt = new Date().toISOString();
    let ble = {
      beacon_id: "",
      beacon_name: "",
      beacon_seen_at: "",
      rssi_min_dbm: null,
      rssi_max_dbm: null,
      rssi_avg_dbm: null,
      rssi_sample_count: 0,
      proximity_score: 0,
      scan_method: "fallback-network"
    };
    const hash = async (value) => {
      const bytes = new TextEncoder().encode(value);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(digest)).map((b)=>b.toString(16).padStart(2,"0")).join("");
    };
    document.querySelector("#scan").addEventListener("click", async () => {
      document.querySelector("#bleStatus").textContent = "偵測中";
      await new Promise((resolve) => setTimeout(resolve, 1400));
      ble = {
        beacon_id: "CLASSROOM-BEACON-DEMO",
        beacon_name: "教室訊號 fallback",
        beacon_seen_at: new Date().toISOString(),
        rssi_min_dbm: -74,
        rssi_max_dbm: -58,
        rssi_avg_dbm: -66,
        rssi_sample_count: 5,
        proximity_score: 76,
        scan_method: "fallback-network"
      };
      document.querySelector("#bleStatus").className = "status ok";
      document.querySelector("#bleStatus").textContent = "已偵測到教室訊號";
    });
    document.querySelector("#form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const result = document.querySelector("#result");
      result.className = "status";
      result.textContent = "送出中";
      const deviceFingerprintHash = await hash([navigator.userAgent, screen.width, screen.height, navigator.language].join("|"));
      const response = await fetch("/api/checkin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token,
          studentId: document.querySelector("#studentId").value,
          challengeCode: document.querySelector("#challengeCode").value,
          qrScannedAt: scannedAt,
          ble,
          deviceFingerprintHash
        })
      });
      const data = await response.json();
      if (data.status === "PRESENT") {
        result.className = "status ok";
        result.textContent = "已完成簽到";
      } else {
        result.className = "status warn";
        result.textContent = "需要教師確認：" + (data.risk_flags || []).join("、");
      }
    });
  </script>
</body>
</html>`;
  }

  private async refreshDynamic() {
    if (!this.state.session || this.state.session.status !== "open") return;
    const now = Date.now();
    if (!this.state.currentToken || now >= Date.parse(this.state.currentToken.expires_at)) {
      await this.rotateTokenAndChallenge();
    }
  }

  private async rotateTokenAndChallenge() {
    const session = this.state.session;
    if (!session) return;
    const now = new Date();
    const token: QrToken = {
      id: nanoid(10),
      value: createHash("sha256").update(`${session.session_secret}:${now.toISOString()}:${randomBytes(12).toString("hex")}`).digest("hex"),
      issued_at: now.toISOString(),
      expires_at: new Date(now.getTime() + session.qr_ttl_seconds * 1000).toISOString(),
      reused: false
    };
    const previous = this.state.challenge;
    const code = randomBytes(3).toString("hex").slice(0, 4).toUpperCase();
    this.state.currentToken = token;
    this.state.challenge = {
      code,
      issued_at: now.toISOString(),
      expires_at: new Date(now.getTime() + session.challenge_ttl_seconds * 1000).toISOString(),
      previous_code: previous?.code,
      previous_expires_at: previous ? new Date(now.getTime() + session.challenge_ttl_seconds * 1000).toISOString() : undefined
    };
    this.state.qrDataUrl = await QRCode.toDataURL(`${this.state.lanUrl}/checkin?token=${encodeURIComponent(token.value)}`, {
      margin: 1,
      width: 420,
      color: { dark: "#143c36", light: "#ffffff" }
    });
    await this.audit("token_rotated", session.session_id, "system", { tokenId: token.id, challenge: code });
  }

  private createAbsentRecord(student: RosterStudent): AttendanceRecord {
    const now = new Date().toISOString();
    return {
      attendance_id: randomUUID(),
      session_id: this.state.session?.session_id ?? "",
      checked_at: now,
      student_id: student.student_id,
      department: student.department,
      grade: student.grade,
      name: student.name,
      gmail: student.gmail,
      status: "ABSENT",
      qr_token_id: "",
      qr_issued_at: "",
      qr_scanned_at: "",
      qr_expires_at: "",
      challenge_code: "",
      challenge_answered_at: "",
      beacon_id: "",
      beacon_name: "",
      beacon_seen_at: "",
      rssi_min_dbm: null,
      rssi_max_dbm: null,
      rssi_avg_dbm: null,
      rssi_sample_count: 0,
      proximity_score: 0,
      scan_method: "",
      device_fingerprint_hash: "",
      ip_address: "",
      user_agent: "",
      duplicate_of: "",
      risk_score: 0,
      risk_flags: [],
      instructor_review: "",
      notes: "結束點名時自動標記"
    };
  }

  private async markMissingAbsent() {
    const decided = new Set(
      this.state.attendance.filter((record) => record.status !== "DUPLICATE" && record.status !== "FLAGGED").map((record) => record.student_id)
    );
    this.state.roster.forEach((student) => {
      if (!decided.has(student.student_id)) this.state.attendance.push(this.createAbsentRecord(student));
    });
  }

  private async autosaveWorkbook() {
    if (!this.state.session) return;
    await this.exportWorkbook(join(this.dataDir, "autosave.xlsx"));
  }

  private async audit(eventType: string, sessionId: string, actor: AuditEvent["actor"], details: unknown) {
    const event: AuditEvent = {
      event_id: randomUUID(),
      timestamp: new Date().toISOString(),
      event_type: eventType,
      session_id: sessionId,
      student_id: typeof details === "object" && details && "studentId" in details ? String(details.studentId) : "",
      actor,
      details_json: JSON.stringify(details)
    };
    this.state.auditLog.push(event);
    await mkdir(this.dataDir, { recursive: true });
    await appendFile(join(this.dataDir, "audit.jsonl"), `${JSON.stringify(event)}\n`, "utf8");
  }
}
