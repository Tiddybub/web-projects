# local-gods-relay

The co-op WebSocket relay for LOCAL GODS. Pairs two players under a 4-letter
room code and forwards their state packets. Deployed on Render; the first
LOCAL GODS web game points at it via VITE_COOP_SERVER at build time.

Run locally: `npm install && npm start` (port 8081).
