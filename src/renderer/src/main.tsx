import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Clipboard,
  Clock3,
  FileSpreadsheet,
  Pause,
  Play,
  Search,
  Square,
  Upload,
  UserCheck,
  UserX,
  Wifi
} from "lucide-react";
import type { AppState, AttendanceRecord, AttendanceSession, RosterStudent } from "../../shared/types";
import { summarizeAttendance } from "../../shared/attendance";
import "./styles.css";

const emptyState: AppState = {
  roster: [],
  session: null,
  currentToken: null,
  challenge: null,
  attendance: [],
  auditLog: [],
  lanUrl: "",
  qrDataUrl: "",
  lastWorkbookPath: "",
  serverStatus: "尚未連線",
  appVersion: ""
};

function fmtTime(value?: string) {
  if (!value) return "尚未開始";
  return new Intl.DateTimeFormat("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(value));
}

function fmtFullTime(value: Date) {
  return new Intl.DateTimeFormat("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(value);
}

function statusLabel(status?: string) {
  const labels: Record<string, string> = {
    idle: "未開始",
    open: "點名中",
    paused: "已暫停",
    closed: "已結束",
    PRESENT: "已到",
    LATE: "遲到",
    FLAGGED: "待確認",
    DUPLICATE: "重複",
    MANUAL: "人工通過",
    ABSENT: "缺席"
  };
  return labels[status ?? "idle"] ?? status ?? "";
}

function App() {
  const api = window.attendance;
  if (!api) return <BridgeError />;

  const [state, setState] = useState<AppState>(emptyState);
  const [now, setNow] = useState(new Date());
  const [query, setQuery] = useState("");
  const [isDraggingRoster, setIsDraggingRoster] = useState(false);
  const [dropMessage, setDropMessage] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [sessionForm, setSessionForm] = useState<Partial<AttendanceSession>>({
    course_code: "CS101",
    course_name: "資料結構",
    class_date: new Date().toISOString().slice(0, 10),
    room: "工程五館 301",
    instructor: "授課教師",
    qr_ttl_seconds: 20,
    challenge_ttl_seconds: 20,
    beacon_policy: "flag-only",
    expected_beacon_id: "CLASSROOM-BEACON-DEMO"
  });

  useEffect(() => {
    void api.getState().then(setState);
    const off = api.onState(setState);
    const timer = window.setInterval(() => {
      setNow(new Date());
      void api.getState().then(setState);
    }, 1000);
    return () => {
      off();
      window.clearInterval(timer);
    };
  }, []);

  const counts = useMemo(() => summarizeAttendance(state.roster, state.attendance), [state.roster, state.attendance]);
  const filteredRoster = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return state.roster;
    return state.roster.filter((student) =>
      [student.student_id, student.name, student.department, student.gmail].some((value) => value.toLowerCase().includes(text))
    );
  }, [query, state.roster]);
  const selectedStudent = state.roster.find((student) => student.student_id === selectedStudentId) ?? filteredRoster[0];

  const latestByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    state.attendance.forEach((record) => map.set(record.student_id, record));
    return map;
  }, [state.attendance]);

  const copyLanUrl = async () => {
    await navigator.clipboard.writeText(state.lanUrl);
  };

  const startSession = () => api.startSession(sessionForm);
  const handleDialogImport = async () => {
    setDropMessage("正在開啟名冊...");
    try {
      const result = await api.importRoster();
      if (!result) {
        setDropMessage("已取消匯入");
        return;
      }
      setSelectedStudentId("");
      setDropMessage(`已匯入 ${result.fileName}，共 ${result.count} 位學生`);
    } catch (error) {
      setDropMessage(`匯入失敗：${error instanceof Error ? error.message : "無法讀取名冊"}`);
    }
  };

  const handleRosterDrop = async (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDraggingRoster(false);
    const file = event.dataTransfer.files.item(0);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setDropMessage("請拖放 .xlsx 名冊");
      return;
    }
    const path = api.getFilePath(file);
    if (!path) {
      setDropMessage("無法讀取檔案路徑");
      return;
    }
    setDropMessage("正在匯入名冊...");
    try {
      const result = await api.importRosterPath(path);
      setSelectedStudentId("");
      setDropMessage(`已匯入 ${result.fileName}，共 ${result.count} 位學生`);
    } catch (error) {
      setDropMessage(`匯入失敗：${error instanceof Error ? error.message : "無法讀取名冊"}`);
    }
  };

  return (
    <main
      className={`app-shell ${isDraggingRoster ? "dragging-file" : ""}`}
      onDragEnter={(event) => {
        event.preventDefault();
        setIsDraggingRoster(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setIsDraggingRoster(false);
      }}
      onDrop={handleRosterDrop}
    >
      <section
        className={`session-band ${isDraggingRoster ? "dragging" : ""}`}
      >
        <div className="brand-block">
          <div className="mark">點</div>
          <div>
            <h1>本機點名系統</h1>
            <p>{state.serverStatus}</p>
            <div className="app-meta">
              <span><Clock3 size={14} /> {fmtFullTime(now)}</span>
              <span>v{state.appVersion || "dev"}</span>
            </div>
          </div>
        </div>
        <div className="controls-grid">
          <label>
            課程代碼
            <input value={sessionForm.course_code ?? ""} onChange={(event) => setSessionForm({ ...sessionForm, course_code: event.target.value })} />
          </label>
          <label>
            課程名稱
            <input value={sessionForm.course_name ?? ""} onChange={(event) => setSessionForm({ ...sessionForm, course_name: event.target.value })} />
          </label>
          <label>
            日期
            <input type="date" value={sessionForm.class_date ?? ""} onChange={(event) => setSessionForm({ ...sessionForm, class_date: event.target.value })} />
          </label>
          <label>
            教室
            <input value={sessionForm.room ?? ""} onChange={(event) => setSessionForm({ ...sessionForm, room: event.target.value })} />
          </label>
          <label>
            教師
            <input value={sessionForm.instructor ?? ""} onChange={(event) => setSessionForm({ ...sessionForm, instructor: event.target.value })} />
          </label>
          <label>
            QR 更新
            <div className="number-with-unit">
              <input type="number" min={15} max={120} value={sessionForm.qr_ttl_seconds ?? 20} onChange={(event) => setSessionForm({ ...sessionForm, qr_ttl_seconds: Number(event.target.value) })} />
              <span>秒</span>
            </div>
            <small>15-120 秒</small>
          </label>
        </div>
        <div className="action-row">
          <button onClick={handleDialogImport} title="匯入名冊">
            <Upload size={18} /> 匯入名冊
          </button>
          <button onClick={() => api.loadDemoRoster()} title="載入示範名冊">
            <FileSpreadsheet size={18} /> Demo
          </button>
          <button className="primary" onClick={startSession} disabled={!state.roster.length} title="開始點名">
            <Play size={18} /> 開始點名
          </button>
          <button onClick={() => api.pauseSession()} disabled={!state.session || state.session.status === "closed"} title="暫停點名">
            <Pause size={18} /> 暫停點名
          </button>
          <button onClick={() => api.closeSession()} disabled={!state.session || state.session.status === "closed"} title="結束點名">
            <Square size={18} /> 結束點名
          </button>
          <button onClick={() => api.exportWorkbook()} title="匯出 Excel">
            <FileSpreadsheet size={18} /> 匯出 Excel
          </button>
        </div>
        <div className="roster-drop-zone">
          <Upload size={22} />
          <div>
            <strong>拖放 .xlsx 名冊到這裡</strong>
            <span>{dropMessage || `目前名冊 ${state.roster.length} 位學生，也可按「匯入名冊」選取檔案`}</span>
          </div>
        </div>
      </section>

      <section className="live-grid">
        <div className="qr-panel">
          <div className="panel-heading">
            <div>
              <span>學生掃描</span>
              <strong>{statusLabel(state.session?.status)}</strong>
            </div>
            <button className="icon-button" onClick={copyLanUrl} title="複製 LAN 網址">
              <Clipboard size={18} />
            </button>
          </div>
          <div className="qr-stage">
            {state.qrDataUrl ? <img src={state.qrDataUrl} alt="簽到 QR code" /> : <div className="qr-empty">載入名冊後開始點名</div>}
          </div>
          <div className="qr-meta">
            <span>QR 到期 {fmtTime(state.currentToken?.expires_at)}</span>
            <span>{state.lanUrl}</span>
          </div>
        </div>

        <div className="challenge-panel">
          <div className="challenge-label">驗證碼</div>
          <div className="challenge-code">{state.challenge?.code ?? "----"}</div>
          <div className="challenge-hint">英文字母不分大小寫</div>
          <div className="challenge-time">更新時間 {fmtTime(state.challenge?.issued_at)}</div>
          <div className="ble-status">
            <Wifi size={20} />
            <div>
              <strong>BLE / fallback</strong>
              <span>{state.session?.expected_beacon_id ?? "尚未設定教室訊號"}</span>
            </div>
          </div>
        </div>

        <div className="counter-grid">
          <Counter label="已到" value={counts.present} tone="ok" />
          <Counter label="遲到" value={counts.late} tone="late" />
          <Counter label="待確認" value={counts.flagged} tone="flag" />
          <Counter label="缺席" value={counts.absent} tone="absent" />
        </div>
      </section>

      <section className="table-band">
        <div className="table-tools">
          <div className="search-box">
            <Search size={18} />
            <input placeholder="搜尋學號、姓名、系所或 Gmail" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="review-actions">
            <select value={selectedStudent?.student_id ?? ""} onChange={(event) => setSelectedStudentId(event.target.value)}>
              {filteredRoster.map((student) => (
                <option key={student.student_id} value={student.student_id}>
                  {student.student_id} {student.name}
                </option>
              ))}
            </select>
            <button onClick={() => selectedStudent && api.manualPresent(selectedStudent.student_id)} disabled={!selectedStudent || !state.session}>
              <UserCheck size={18} /> 標記人工通過
            </button>
            <button onClick={() => selectedStudent && api.markAbsent(selectedStudent.student_id)} disabled={!selectedStudent || !state.session}>
              <UserX size={18} /> 標記缺席
            </button>
          </div>
        </div>
        <div className="data-table">
          <table>
            <thead>
              <tr>
                <th>座號</th>
                <th>學號</th>
                <th>姓名</th>
                <th>系級</th>
                <th>狀態</th>
                <th>時間</th>
                <th>風險</th>
                <th>訊號</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoster.map((student) => {
                const record = latestByStudent.get(student.student_id);
                return <RosterRow key={student.student_id} student={student} record={record} />;
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function BridgeError() {
  return (
    <main className="app-shell bridge-error">
      <section className="qr-panel">
        <h1>請使用 Electron App 視窗</h1>
        <p>瀏覽器版 localhost 只提供開發預覽，沒有 Electron preload 橋接，所以無法匯入名冊或存取本機檔案。請使用 npm run dev 開啟的「本機點名系統」桌面視窗。</p>
      </section>
    </main>
  );
}

function Counter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`counter ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function RosterRow({ student, record }: { student: RosterStudent; record?: AttendanceRecord }) {
  const risk = record?.risk_flags.join("、") || "";
  return (
    <tr>
      <td>{student.seat_no}</td>
      <td>{student.student_id}</td>
      <td>{student.name}</td>
      <td>{student.department} {student.grade}</td>
      <td><span className={`status-pill ${(record?.status ?? "ABSENT").toLowerCase()}`}>{statusLabel(record?.status ?? "ABSENT")}</span></td>
      <td>{fmtTime(record?.checked_at)}</td>
      <td title={risk}>{risk || "—"}</td>
      <td>{record ? `${record.proximity_score} / ${record.scan_method}` : "—"}</td>
    </tr>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
