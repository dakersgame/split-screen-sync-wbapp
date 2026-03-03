# Multi-Layer Synced Video Web App

A web application for synchronized video playback across multiple devices with user-selectable video sections and audio/visual layers.

## Features

- **Synchronized Playback**: All connected devices play a 68-second video loop in perfect sync
- **Video Splits**: Choose which 1/3 of the video to display (left, center, right)
- **Audio/Visual Layers**: 3 separate video files with different content
  - **Layer A**: Vocals
  - **Layer B**: Piano
  - **Layer C**: Drums
- **Two-Tier Sync**: NTP-style clock sync with adaptive drift correction
- **Real-time Status**: Connection status, sync quality, drift metrics, and client count indicators
- **Debug Panel**: Press 'd' or double-tap to view sync diagnostics (RTT, clock offset, drift velocity)

## Quick Start

```bash
# Install dependencies
cd server
npm install

# Start the server
npm start
```

The server will start at `http://localhost:3000`

## Accessing from Multiple Devices

### On Your Computer
Open `http://localhost:3000` in your browser

### On Your Phone/Tablet (same WiFi network)
1. Find your computer's local IP address (shown in server console)
2. Open `http://YOUR_LOCAL_IP:3000` on your mobile device

Example: `http://192.168.1.100:3000`

## How It Works

### NTP-Style Clock Synchronization
The server maintains a master clock (`loopStartServerTime`) that all clients sync to:
1. On connect, clients perform a burst of 10 NTP-style ping/pong exchanges to measure RTT and clock offset
2. The median offset (with outlier rejection via IQR) is used to estimate server time from the local clock
3. Periodic pings every 5 seconds maintain accuracy
4. Every 100ms, the server broadcasts sync pulses with the loop timing parameters

### Two-Tier Drift Correction
Instead of hard-seeking the video on every sync pulse, clients independently calculate expected position and apply tiered corrections:
- **Drift < 20ms** (dead zone): Normal playback at 1.0x — no correction needed
- **Drift 20-80ms** (nudge zone): Adjust playback rate by 2% to gradually converge
- **Drift > 80ms** (seek zone): Hard seek to correct position with 300ms cooldown

### Web Audio API
Audio is routed through the Web Audio API for reliable unmuting on mobile devices. Tap the screen to initialize audio context (browser security requirement).

## Project Structure

```
sync-video-app/
├── server/
│   ├── package.json      # Server dependencies
│   └── server.js         # Express + Socket.io server
├── client/
│   └── public/
│       ├── index.html    # Complete client (HTML + CSS + JS)
│       ├── layer-a.m4v   # Layer A video (Vocals)
│       ├── layer-b.m4v   # Layer B video (Piano)
│       └── layer-c.m4v   # Layer C video (Drums)
└── README.md
```

## Configuration

Edit `server/server.js` to customize:

```javascript
const PORT = process.env.PORT || 3000;           // Server port
const LOOP_DURATION_MS = 68 * 1000;              // Loop length in milliseconds
const VIDEO_URLS = {
  a: '/layer-a.m4v',  // Layer 1 - Vocals
  b: '/layer-b.m4v',  // Layer 2 - Piano
  c: '/layer-c.m4v'   // Layer 3 - Drums
};
```

## API Reference

### WebSocket Events

#### Server → Client
- `video-urls`: Sent once on connection with all layer video URLs
  ```json
  {
    "a": "/layer-a.m4v",
    "b": "/layer-b.m4v",
    "c": "/layer-c.m4v"
  }
  ```
- `sync-pulse`: Sync state broadcast (every 100ms)
  ```json
  {
    "t": 5000,
    "d": 68000,
    "ls": 1234567890
  }
  ```
  - `t`: Current position in loop (ms)
  - `d`: Loop duration (ms)
  - `ls`: Loop start server timestamp (ms since epoch)
- `ntp-pong`: Response to NTP ping with server timestamps
  ```json
  {
    "t1": 1234567890,
    "t2": 1234567891,
    "t3": 1234567891
  }
  ```
- `clients-update`: Client count and state update
  ```json
  {
    "totalClients": 5,
    "clients": [...]
  }
  ```

#### Client → Server
- `ntp-ping`: Clock synchronization request
  ```json
  { "t1": 1234567890 }
  ```
- `update-choice`: Update split/layer selection
  ```json
  {
    "videoSplit": 2,
    "layer": "b"
  }
  ```

### HTTP Endpoints
- `GET /`: Serve client HTML
- `GET /health`: Server health check (returns position, client count, loop info)

## Browser Compatibility

- Chrome 66+ (recommended)
- Firefox 60+
- Safari 12+
- Edge 79+

**Note**: Web Audio API requires user interaction to initialize (browser security requirement).

## Deployment

### Render.com (Recommended)

1. Push code to GitHub
2. Create new Web Service on Render
3. Set:
   - Build Command: `cd server && npm install`
   - Start Command: `cd server && npm start`
4. Deploy

### Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm install
COPY . .
EXPOSE 3000
CMD ["node", "server/server.js"]
```

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 3000 | Server port |

## Troubleshooting

### Video not playing
- Click/tap the screen to initialize audio and start playback
- Check browser console for autoplay policy errors

### Devices not syncing
- Ensure all devices are connected to the same server
- Check the connection status indicator (green = connected)
- Verify network allows WebSocket connections
- Press 'd' to open debug panel and check RTT, clock offset, and drift values

### No audio
- Tap the screen to initialize Web Audio API
- Check browser console for audio context errors

### High latency/drift
- Move closer to WiFi router
- Reduce network congestion
- The two-tier sync will correct drift: nudge for 20-80ms, hard seek for >80ms

## Testing Checklist

- [ ] Server starts without errors
- [ ] Client loads and connects to WebSocket
- [ ] Video plays on first device
- [ ] Second device syncs within 80ms
- [ ] Changing split shows different video section
- [ ] Changing layer switches to different video file
- [ ] Audio persists after layer switch
- [ ] Sync status shows correct state
- [ ] Multiple devices show same client count
- [ ] Video stays in sync (within 20ms dead zone)
- [ ] No jarring jumps during sync
- [ ] Works on mobile devices
- [ ] Reconnection works after network drop
- [ ] Tab visibility re-sync works (background tab, return)
- [ ] Debug panel shows accurate drift velocity

## License

MIT
