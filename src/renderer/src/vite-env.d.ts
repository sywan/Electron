/// <reference types="vite/client" />

import type { AttendanceApi } from "../../preload/preload";

declare global {
  interface Window {
    attendance: AttendanceApi;
  }
}
