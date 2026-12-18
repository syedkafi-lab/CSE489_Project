import http from "http";
import { createNexaOpsApp } from "./app";
import { attachSignalingServer } from "./realtime/signalingServer";
import { startReminderWorker } from "./workers/reminderWorker";

const { app, config, store, rateLimiter, emailService, pgClient, setOnRoomRevoked } = createNexaOpsApp();

const server = http.createServer(app);
// Vector #1 & Slow-Loris mitigation: strict HTTP parser & keepalive bounds
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 15_000;
server.maxHeadersCount = 64;

const signaling = attachSignalingServer({ server, config, store, rateLimiter });
setOnRoomRevoked((roomId) => signaling.evictGuest(roomId));
const reminderWorker = startReminderWorker(store, emailService, 30_000);

server.listen(config.port, () => {
  console.log(
    `[NexaOps API + WS Signaling + Reminder Worker] Listening on port ${config.port} (env=${config.nodeEnv}, trustProxy=${config.trustProxyHops})`
  );
});

async function shutdown(): Promise<void> {
  reminderWorker.stop();
  await signaling.close();
  server.close(async () => {
    await rateLimiter.close();
    await pgClient.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
