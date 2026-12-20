// Tiny 2-player relay for LOCAL GODS co-op. No game logic lives here - it
// pairs two sockets under a 4-letter room code and then forwards every
// message verbatim to the other side. Deploy target is Render (sets PORT);
// local dev runs on 8081 to match the client's default in src/net.js.
//
// Stability (v2): a heartbeat ping kills sockets that silently died, and a
// dropped player gets a 30s grace window to reconnect with {t:'rejoin'}
// before the room gives up on them - so a wifi blip no longer ends the run.
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const PORT = process.env.PORT || 8081
const GRACE_MS = 30000        // how long a dropped player may take to come back
const HEARTBEAT_MS = 30000    // ping cadence; browsers answer pongs automatically

// Ambiguous letters (I/O read as 1/0 over voice chat) are left out - the code
// gets read aloud to a friend, so every letter must be unmistakable.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

// code -> { slots: [ws|null, ws|null], graceTimers: [timer|null, timer|null] }
const rooms = new Map()

function makeCode () {
  let code
  do {
    code = ''
    for (let i = 0; i < 4; i++) {
      code += LETTERS[Math.floor(Math.random() * LETTERS.length)]
    }
  } while (rooms.has(code))
  return code
}

function sendJson (ws, obj) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj))
}

function otherOf (room, ws) {
  return room.slots[0] === ws ? room.slots[1] : room.slots[0]
}

function dropRoomIfDead (code) {
  const room = rooms.get(code)
  if (room && !room.slots[0] && !room.slots[1]) {
    room.graceTimers.forEach(t => t && clearTimeout(t))
    rooms.delete(code)
    console.log(`[relay] room ${code} closed`)
  }
}

// A plain HTTP 200 on / so Render's health checks (and a curl) can tell the
// relay is alive - everything real happens over the WebSocket upgrade.
const http = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' })
  res.end('local gods relay ok\n')
})
const wss = new WebSocketServer({ server: http })
http.listen(PORT)

wss.on('connection', ws => {
  ws.roomCode = null
  ws.playerIndex = null
  ws.peer = null
  ws.isAlive = true
  ws.on('pong', () => { ws.isAlive = true })

  ws.on('message', data => {
    // Once paired, everything is opaque game traffic - forward it untouched
    // and never parse it. Only unpaired sockets speak the control protocol.
    if (ws.peer) {
      if (ws.peer.readyState === ws.peer.OPEN) ws.peer.send(data.toString())
      return
    }

    let msg
    try { msg = JSON.parse(data) } catch { return }

    if (msg.t === 'host' && !ws.roomCode) {
      const code = makeCode()
      rooms.set(code, { slots: [ws, null], graceTimers: [null, null] })
      ws.roomCode = code
      ws.playerIndex = 0
      sendJson(ws, { t: 'hosted', code, playerIndex: 0 })
    } else if (msg.t === 'join') {
      const code = String(msg.code || '').toUpperCase()
      const room = rooms.get(code)
      if (!room || room.slots[1] || !room.slots[0] ||
          room.slots[0].readyState !== room.slots[0].OPEN) {
        sendJson(ws, { t: 'error', msg: 'no game with that code' })
        return
      }
      room.slots[1] = ws
      ws.roomCode = code
      ws.playerIndex = 1
      ws.peer = room.slots[0]
      room.slots[0].peer = ws
      sendJson(ws, { t: 'joined', playerIndex: 1 })
      sendJson(room.slots[0], { t: 'peer-joined' })
      console.log(`[relay] room ${code} paired`)
    } else if (msg.t === 'rejoin') {
      // A dropped player coming back inside the grace window reclaims the
      // exact slot they left; a wrong/expired code reads as a dead game.
      const code = String(msg.code || '').toUpperCase()
      const idx = msg.playerIndex === 0 ? 0 : 1
      const room = rooms.get(code)
      if (!room || room.slots[idx]) {
        sendJson(ws, { t: 'error', msg: 'that game is gone' })
        return
      }
      if (room.graceTimers[idx]) {
        clearTimeout(room.graceTimers[idx])
        room.graceTimers[idx] = null
      }
      room.slots[idx] = ws
      ws.roomCode = code
      ws.playerIndex = idx
      const peer = otherOf(room, ws)
      if (peer) { ws.peer = peer; peer.peer = ws }
      sendJson(ws, { t: 'rejoined', playerIndex: idx })
      sendJson(peer, { t: 'peer-back' })
      console.log(`[relay] room ${code} player ${idx} rejoined`)
    }
  })

  ws.on('close', () => {
    const code = ws.roomCode
    const room = code && rooms.get(code)
    if (!room) return
    const idx = ws.playerIndex
    room.slots[idx] = null
    if (ws.peer) { ws.peer.peer = null }

    const peer = otherOf(room, ws)
    if (peer) {
      // The friend stays in the room; the dropped side has GRACE_MS to
      // rejoin before this becomes a real departure.
      sendJson(peer, { t: 'peer-reconnecting' })
      room.graceTimers[idx] = setTimeout(() => {
        room.graceTimers[idx] = null
        if (!room.slots[idx]) {
          const stillThere = otherOf(room, ws)
          sendJson(stillThere, { t: 'peer-left' })
          console.log(`[relay] room ${code} player ${idx} timed out`)
          dropRoomIfDead(code)
        }
      }, GRACE_MS)
    } else {
      dropRoomIfDead(code)
    }
  })

  ws.on('error', () => {})
})

// Heartbeat: a socket that misses one whole interval without ponging is dead
// (laptop lid closed, cable pulled) - terminate it so the room's close/grace
// path runs instead of the friend waiting on a corpse forever.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue }
    ws.isAlive = false
    ws.ping()
  }
}, HEARTBEAT_MS)

console.log(`[relay] listening on ${PORT}`)
