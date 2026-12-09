import http from "http";
import { createNexaOpsApp } from "./app";
import { attachSignalingServer } from "./realtime/signalingServer";

const { app, config, store, rateLimiter, pgClient } = createNexaOpsApp();

const server = http.createServer(app);
// Vector #1 & Slow-Loris mitigation: strict HTTP parser & keepalive bounds
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 15_000;
server.maxHeadersCount = 64;

const signaling = attachSignalingServer({ server, config, store, rateLimiter });

server.listen(config.port, () => {
  console.log(
    `[NexaOps API + WS Signaling] Listening on port ${config.port} (env=${config.nodeEnv}, trustProxy=${config.trustProxyHops})`
  );
});

async function shutdown(): Promise<void> {
  await signaling.close();
  server.close(async () => {
    await rateLimiter.close();
    await pgClient.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
