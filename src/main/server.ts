import cors from "cors";
import express from "express";
import type { Server } from "node:http";
import type { AttendanceService } from "./attendanceService";

export interface CheckInServer {
  server: Server;
  port: number;
}

export function startCheckInServer(service: AttendanceService, preferredPort: number): Promise<CheckInServer> {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "256kb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/checkin", (req, res) => {
    const token = String(req.query.token ?? "");
    res.type("html").send(service.getCheckInPage(token));
  });

  app.post("/api/checkin", async (req, res) => {
    try {
      const record = await service.submitCheckIn(
        req.body,
        req.ip ?? req.socket.remoteAddress ?? "",
        String(req.headers["user-agent"] ?? "")
      );
      res.json(record);
    } catch (error) {
      res.status(400).json({
        status: "FLAGGED",
        risk_flags: ["NETWORK_ANOMALY"],
        message: error instanceof Error ? error.message : "unknown error"
      });
    }
  });

  const listen = (port: number, attemptsLeft: number): Promise<CheckInServer> =>
    new Promise((resolve, reject) => {
      const server = app.listen(port, "0.0.0.0");
      server.once("listening", () => resolve({ server, port }));
      server.once("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "EADDRINUSE" && attemptsLeft > 0) {
          resolve(listen(port + 1, attemptsLeft - 1));
          return;
        }
        reject(error);
      });
    });

  return listen(preferredPort, 20);
}
