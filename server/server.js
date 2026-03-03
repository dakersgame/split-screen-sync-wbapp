const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
const httpServer = createServer(app);

// Configuration
const PORT = process.env.PORT || 3000;
const LOOP_DURATION_MS = 68 * 1000; // 68 seconds video (in milliseconds)

// Layer video URLs - served locally from client/public/
const VIDEO_URLS = {
  a: '/layer-a.m4v',  // Layer 1 - Vocals
  b: '/layer-b.m4v',  // Layer 2 - Piano
  c: '/layer-c.m4v'   // Layer 3 - Drums
};

// NTP-style sync: track loop start as actual server timestamp
let loopStartServerTime = Date.now();

console.log('Sync Config: Loop duration =', LOOP_DURATION_MS / 1000, 'seconds (NTP-style sync)');

// Enable CORS for development
app.use(cors());

// Serve static files from client/public
app.use(express.static(path.join(__dirname, '../client/public')));

// Socket.io setup
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Client registry
const clients = new Map();

// Diagnostic logging
const DEBUG_SYNC = true;
let syncBroadcastCount = 0;
let lastSyncLogTime = 0;

function syncLog(stage, clientId, message, data = null) {
  if (!DEBUG_SYNC) return;
  const shortId = clientId ? clientId.substring(0, 8) : 'SERVER';
  const dataStr = data ? ` | ${JSON.stringify(data)}` : '';
  console.log(`[SYNC:${stage}] [${shortId}] ${message}${dataStr}`);
}

/**
 * Get current position in loop (in milliseconds)
 */
function getCurrentPositionMs() {
  return (Date.now() - loopStartServerTime) % LOOP_DURATION_MS;
}

/**
 * Get current sync state to broadcast to clients (NTP-style)
 */
function getSyncState() {
  return {
    t: getCurrentPositionMs(),           // position in loop (ms)
    d: LOOP_DURATION_MS,                  // loop duration (ms)
    ls: loopStartServerTime              // loop start server time
  };
}

/**
 * Get sanitized client list for broadcasting
 */
function getClientList() {
  const clientList = [];
  clients.forEach((client, id) => {
    clientList.push({
      id: id.substring(0, 8), // Shortened ID for privacy
      videoSplit: client.videoSplit,
      layer: client.layer,
      connectedAt: client.connectedAt
    });
  });
  return clientList;
}

/**
 * Broadcast updated client list to all connected clients
 */
function broadcastClientsUpdate() {
  const update = {
    totalClients: clients.size,
    clients: getClientList()
  };
  io.emit('clients-update', update);
}

// WebSocket connection handling
io.on('connection', (socket) => {
  syncLog(1, socket.id, 'Client connected', { remoteAddress: socket.handshake.address });

  // Register new client with default choices
  clients.set(socket.id, {
    id: socket.id,
    connectedAt: Date.now(),
    videoSplit: 1,
    layer: 'a',
    pingCount: 0,
    lastPingTime: 0
  });

  // Send video URLs once on connection
  socket.emit('video-urls', VIDEO_URLS);

  // Send current state immediately to new client
  const initialState = getSyncState();
  socket.emit('sync-pulse', initialState);
  syncLog(1, socket.id, 'Sent initial sync-pulse', {
    positionMs: initialState.t,
    loopStartServerTime: initialState.ls
  });

  // Broadcast updated client count to all
  broadcastClientsUpdate();

  // NTP-style ping/pong for RTT measurement
  socket.on('ntp-ping', ({ t1 }) => {
    const serverTime = Date.now();
    const t2 = serverTime;
    const t3 = serverTime;

    const client = clients.get(socket.id);
    if (client) {
      // Rate limit: minimum 20ms between pings
      if (serverTime - client.lastPingTime < 20) {
        return;
      }
      client.pingCount++;
      client.lastPingTime = serverTime;

      // Log every 10th ping or first 5 pings
      if (client.pingCount <= 5 || client.pingCount % 10 === 0) {
        syncLog(2, socket.id, `NTP ping #${client.pingCount} received`, {
          t1, t2, t3,
          clientClockDelta: t2 - t1
        });
      }
    }

    socket.emit('ntp-pong', { t1, t2, t3 });
  });

  // Handle client choice updates
  socket.on('update-choice', (data) => {
    const client = clients.get(socket.id);
    if (client) {
      if (data.videoSplit && [1, 2, 3].includes(data.videoSplit)) {
        client.videoSplit = data.videoSplit;
      }
      if (data.layer && ['a', 'b', 'c'].includes(data.layer)) {
        client.layer = data.layer;
      }
      broadcastClientsUpdate();
      console.log(`Client ${socket.id.substring(0, 8)} updated: split=${client.videoSplit}, layer=${client.layer}`);
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
    clients.delete(socket.id);
    broadcastClientsUpdate();
  });
});

// Broadcast sync pulse every 100ms (NTP-style with server timestamp)
setInterval(() => {
  const state = getSyncState();
  io.emit('sync-pulse', state);

  // Log sync broadcast every 10 seconds
  syncBroadcastCount++;
  const now = Date.now();
  if (now - lastSyncLogTime >= 10000) {
    syncLog('B', null, `Broadcasting sync pulses`, {
      clients: clients.size,
      positionMs: state.t,
      positionSec: (state.t / 1000).toFixed(1),
      loopStartServerTime: state.ls,
      broadcastsSinceLast: syncBroadcastCount
    });
    syncBroadcastCount = 0;
    lastSyncLogTime = now;
  }
}, 100);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    connectedClients: clients.size,
    currentPositionMs: getCurrentPositionMs(),
    loopDurationMs: LOOP_DURATION_MS,
    loopStartServerTime: loopStartServerTime
  });
});

// Start server
httpServer.listen(PORT, () => {
  console.log(`
${'='.repeat(56)}
  Sync Video Server Running
${'='.repeat(56)}
  Local:    http://localhost:${PORT}
  Network:  http://YOUR_LOCAL_IP:${PORT}

  Loop Duration: ${LOOP_DURATION_MS / 1000} seconds
  Videos: layer-a.m4v, layer-b.m4v, layer-c.m4v
${'='.repeat(56)}
  `);

  // Log local IP addresses for easy mobile access
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  console.log('  Available on your network:');
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`    http://${net.address}:${PORT}`);
      }
    }
  }
  console.log('');
});
