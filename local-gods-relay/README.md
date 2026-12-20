# local-gods-relay

The co-op WebSocket relay for LOCAL GODS. Pairs two players under a 4-letter
room code and forwards their state packets. Deployed on Render; the game
(Tiddybub/local-gods) points at it via VITE_COOP_SERVER at build time.

SOURCE OF TRUTH: `server/` inside Tiddybub/local-gods. If the relay changes
there, copy relay.mjs + package.json here and push - Render redeploys on push.

Run locally: `npm install && npm start` (port 8081).
