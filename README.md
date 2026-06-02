# 本機點名系統

一頁式本機大學課堂點名 App。教師在桌機執行 Electron App，App 同時啟動 LAN 簽到頁，學生用手機掃描動態 QR 後輸入學號與驗證碼完成簽到。

## 執行

```bash
npm install
npm run dev
```

開發模式會啟動 Electron + Vite + 本機 LAN 簽到服務。畫面上會顯示學生可掃描的 QR 與 LAN URL。

簽到服務預設使用 `47321`。如果該 port 已被先前的 Electron 視窗或其他程式占用，App 會自動改用下一個可用 port，畫面上的 LAN URL 與 QR 會同步更新。

## 功能

- 單頁教師儀表板，無登入、無雲端、無角色管理。
- 點擊匯入或直接拖放 `Roster` 名冊 `.xlsx`，也可使用 Demo 名冊。
- 開始點名後產生 `session_id`、`session_secret`、動態 QR、4 碼驗證碼與教室訊號設定。
- QR token 預設 20 秒輪換，可設定 15 到 120 秒；驗證碼預設 20 秒輪換。
- 學生簽到頁採手機優先設計，流程為掃描 QR、輸入學號、偵測教室訊號、輸入驗證碼、完成。
- 可疑紀錄不會靜默拒絕，會存為 `FLAGGED` 並保留風險欄位供教師確認。
- 每次簽到會立即寫入本機狀態、自動儲存 Excel，並附加 JSONL audit log。

## Excel Schema

輸出的 workbook 包含四個 sheet：

- `Roster`: `student_id`, `department`, `grade`, `class_group`, `name`, `gmail`, `enrolled_status`, `seat_no`, `notes`
- `Sessions`: `session_id`, `course_code`, `course_name`, `class_date`, `room`, `instructor`, `opened_at`, `closed_at`, `qr_ttl_seconds`, `challenge_ttl_seconds`, `beacon_policy`, `expected_beacon_id`, `status`, `notes`
- `Attendance`: `attendance_id`, `session_id`, `checked_at`, `student_id`, `department`, `grade`, `name`, `gmail`, `status`, `qr_token_id`, `qr_issued_at`, `qr_scanned_at`, `qr_expires_at`, `challenge_code`, `challenge_answered_at`, `beacon_id`, `beacon_name`, `beacon_seen_at`, `rssi_min_dbm`, `rssi_max_dbm`, `rssi_avg_dbm`, `rssi_sample_count`, `proximity_score`, `scan_method`, `device_fingerprint_hash`, `ip_address`, `user_agent`, `duplicate_of`, `risk_score`, `risk_flags`, `instructor_review`, `notes`
- `Audit_Log`: `event_id`, `timestamp`, `event_type`, `session_id`, `student_id`, `actor`, `details_json`

## BLE 限制與 fallback

真正的手機 BLE 掃描在純瀏覽器中不穩定，且不同平台支援度差異很大。本 App 保留 BLE evidence 欄位與 adapter 概念，但目前的學生頁使用 practical fallback：本機 LAN、動態 QR、現場驗證碼、裝置 fingerprint hash 與風險標記。若日後要做真正 BLE 近距離驗證，可接 Capacitor、React Native companion 或原生 wrapper。

## 測試

```bash
npm test
```

測試涵蓋 QR 過期、重複簽到、風險評分、workbook sheet 生成，以及結束點名時自動標記缺席。
