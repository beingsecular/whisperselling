const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  : '*';

app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
    credentials: true,
  })
);

// Serve static frontend so the app also works 100% standalone on Heroku
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'whisperselling.xyz',
    online: io.engine.clientsCount,
    creator: 'https://t.me/Be5ng',
  });
});

// Fallback for SPA / invite links like /?room=ABC123
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  maxHttpBufferSize: 15 * 1024 * 1024, // 15 MB for view-once images & voice notes
  pingTimeout: 60000,
  pingInterval: 25000,
});

// In-memory state (no messages or media are ever stored on disk)
const rooms = new Map(); // roomId -> { type: 'couple'|'random', members: Set<socketId> }
const userRoom = new Map(); // socketId -> roomId
const userMeta = new Map(); // socketId -> { name: string }
let randomQueue = []; // array of socketIds waiting for random match

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function broadcastOnlineCount() {
  io.emit('online-count', io.engine.clientsCount);
}

function removeFromQueue(socketId) {
  randomQueue = randomQueue.filter((id) => id !== socketId);
}

function leaveCurrentRoom(socket, notifyPartner = true) {
  removeFromQueue(socket.id);
  const roomId = userRoom.get(socket.id);
  if (!roomId) return;

  const room = rooms.get(roomId);
  socket.leave(roomId);
  userRoom.delete(socket.id);

  if (room) {
    room.members.delete(socket.id);
    if (notifyPartner) {
      socket.to(roomId).emit('partner-left', {
        roomType: room.type,
        message: 'Partner left the chat.',
      });
    }
    if (room.members.size === 0) {
      rooms.delete(roomId);
    }
  }
}

function getPartnerInfo(roomId, mySocketId) {
  const room = rooms.get(roomId);
  if (!room) return null;
  for (const id of room.members) {
    if (id !== mySocketId) {
      return { id, ...(userMeta.get(id) || { name: 'Partner' }) };
    }
  }
  return null;
}

io.on('connection', (socket) => {
  userMeta.set(socket.id, { name: 'Anonymous' });
  broadcastOnlineCount();

  // Set nickname
  socket.on('set-profile', ({ name }) => {
    const clean = String(name || 'Anonymous').trim().slice(0, 24) || 'Anonymous';
    userMeta.set(socket.id, { name: clean });
  });

  // 1. CREATE COUPLE ROOM
  socket.on('create-couple-room', ({ name } = {}) => {
    leaveCurrentRoom(socket);
    if (name) {
      userMeta.set(socket.id, {
        name: String(name).trim().slice(0, 24) || 'Anonymous',
      });
    }

    const code = generateRoomCode();
    rooms.set(code, { type: 'couple', members: new Set([socket.id]) });
    userRoom.set(socket.id, code);
    socket.join(code);

    socket.emit('room-created', {
      roomId: code,
      type: 'couple',
    });
  });

  // 2. JOIN COUPLE ROOM
  socket.on('join-couple-room', ({ roomId, name } = {}) => {
    const code = String(roomId || '').trim().toUpperCase();
    if (!code) {
      return socket.emit('room-error', { message: 'Please enter a valid room code.' });
    }

    const room = rooms.get(code);
    if (!room || room.type !== 'couple') {
      return socket.emit('room-error', { message: 'Room not found. Check the code and try again.' });
    }

    if (room.members.has(socket.id)) {
      return;
    }

    if (room.members.size >= 2) {
      return socket.emit('room-error', { message: 'This couple room is already full (max 2 people).' });
    }

    leaveCurrentRoom(socket);
    if (name) {
      userMeta.set(socket.id, {
        name: String(name).trim().slice(0, 24) || 'Anonymous',
      });
    }

    room.members.add(socket.id);
    userRoom.set(socket.id, code);
    socket.join(code);

    const partner = getPartnerInfo(code, socket.id);
    const me = userMeta.get(socket.id);

    socket.emit('room-joined', {
      roomId: code,
      type: 'couple',
      partnerName: partner ? partner.name : 'Partner',
    });

    socket.to(code).emit('partner-joined', {
      roomId: code,
      partnerName: me ? me.name : 'Partner',
    });
  });

  // 3. RANDOM MATCHMAKING
  socket.on('find-random', ({ name } = {}) => {
    leaveCurrentRoom(socket);
    if (name) {
      userMeta.set(socket.id, {
        name: String(name).trim().slice(0, 24) || 'Stranger',
      });
    }

    // Filter out disconnected sockets from queue
    randomQueue = randomQueue.filter((id) => io.sockets.sockets.has(id) && id !== socket.id);

    if (randomQueue.length > 0) {
      const partnerId = randomQueue.shift();
      const partnerSocket = io.sockets.sockets.get(partnerId);

      if (partnerSocket) {
        const roomId = 'RND-' + generateRoomCode();
        rooms.set(roomId, {
          type: 'random',
          members: new Set([socket.id, partnerId]),
        });
        userRoom.set(socket.id, roomId);
        userRoom.set(partnerId, roomId);

        socket.join(roomId);
        partnerSocket.join(roomId);

        const me = userMeta.get(socket.id) || { name: 'Stranger' };
        const partner = userMeta.get(partnerId) || { name: 'Stranger' };

        socket.emit('random-matched', {
          roomId,
          type: 'random',
          partnerName: partner.name,
        });
        partnerSocket.emit('random-matched', {
          roomId,
          type: 'random',
          partnerName: me.name,
        });
        return;
      }
    }

    // No one waiting yet -> add to queue
    randomQueue.push(socket.id);
    socket.emit('waiting-random');
  });

  socket.on('cancel-random', () => {
    removeFromQueue(socket.id);
  });

  socket.on('leave-room', () => {
    leaveCurrentRoom(socket, true);
  });

  // 4. CHAT MESSAGES (Text, Normal Image, One-Time View Image, Voice Note)
  socket.on('chat-message', (payload) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId || !payload) return;

    const sender = userMeta.get(socket.id) || { name: 'Partner' };
    const msg = {
      id: payload.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: payload.type || 'text', // 'text' | 'image' | 'view-once' | 'voice'
      text: payload.type === 'text' ? String(payload.text || '').slice(0, 2000) : undefined,
      media: payload.media || undefined,
      duration: payload.duration || undefined,
      senderName: sender.name,
      timestamp: Date.now(),
    };

    socket.to(roomId).emit('chat-message', msg);
  });

  // Notify sender when a one-time image has been opened
  socket.on('view-once-opened', ({ msgId }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId || !msgId) return;
    socket.to(roomId).emit('view-once-opened', { msgId });
  });

  // Typing indicator
  socket.on('typing', ({ isTyping }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('typing', { isTyping: Boolean(isTyping) });
  });

  // 5. WEBRTC AUDIO & VIDEO CALL SIGNALING
  socket.on('call-request', ({ callType }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId) return;
    const caller = userMeta.get(socket.id) || { name: 'Partner' };
    socket.to(roomId).emit('call-incoming', {
      callType: callType === 'video' ? 'video' : 'audio',
      callerName: caller.name,
    });
  });

  socket.on('call-accept', ({ callType }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('call-accepted', { callType });
  });

  socket.on('call-reject', () => {
    const roomId = userRoom.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('call-rejected');
  });

  socket.on('call-end', () => {
    const roomId = userRoom.get(socket.id);
    if (!roomId) return;
    socket.to(roomId).emit('call-ended');
  });

  socket.on('webrtc-offer', ({ offer }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId || !offer) return;
    socket.to(roomId).emit('webrtc-offer', { offer });
  });

  socket.on('webrtc-answer', ({ answer }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId || !answer) return;
    socket.to(roomId).emit('webrtc-answer', { answer });
  });

  socket.on('webrtc-ice-candidate', ({ candidate }) => {
    const roomId = userRoom.get(socket.id);
    if (!roomId || !candidate) return;
    socket.to(roomId).emit('webrtc-ice-candidate', { candidate });
  });

  // Disconnect cleanup
  socket.on('disconnect', () => {
    leaveCurrentRoom(socket, true);
    userMeta.delete(socket.id);
    broadcastOnlineCount();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Whisper server running on port ${PORT}`);
});
