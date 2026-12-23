const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Estrutura em memória: roomId -> { p1: socketId | null, p2: socketId | null }
const rooms = new Map();

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, { p1: null, p2: null });
  }
  return rooms.get(roomId);
}

function leaveCurrentRoom(socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (room) {
    if (room.p1 === socket.id) room.p1 = null;
    if (room.p2 === socket.id) room.p2 = null;

    socket.to(roomId).emit('peer-left');

    if (!room.p1 && !room.p2) {
      rooms.delete(roomId);
    }
  }

  socket.leave(roomId);
  socket.data.roomId = null;
  socket.data.role = null;
}

io.on('connection', (socket) => {
  socket.on('join-room', (rawRoomId) => {
    const roomId = String(rawRoomId || 'ARENA1')
      .trim()
      .toUpperCase()
      .slice(0, 12) || 'ARENA1';

    if (socket.data.roomId && socket.data.roomId !== roomId) {
      leaveCurrentRoom(socket);
    }

    const room = getOrCreateRoom(roomId);

    if (room.p1 === socket.id || room.p2 === socket.id) {
      socket.emit('role', { role: socket.data.role, roomId });
      return;
    }

    let role = null;
    if (!room.p1) {
      room.p1 = socket.id;
      role = 'p1';
    } else if (!room.p2) {
      room.p2 = socket.id;
      role = 'p2';
    } else {
      socket.emit('room-full', { roomId });
      return;
    }

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.role = role;

    socket.emit('role', { role, roomId });

    if (room.p1 && room.p2) {
      io.to(roomId).emit('room-ready', { roomId });
    }
  });

  socket.on('p2-input', (inputs) => {
    const roomId = socket.data.roomId;
    if (!roomId || socket.data.role !== 'p2') return;
    socket.to(roomId).emit('p2-input', inputs);
  });

  socket.on('state-sync', (state) => {
    const roomId = socket.data.roomId;
    if (!roomId || socket.data.role !== 'p1') return;
    socket.to(roomId).emit('state-sync', state);
  });

  socket.on('match-event', (payload) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    socket.to(roomId).emit('match-event', payload);
  });

  socket.on('disconnect', () => {
    leaveCurrentRoom(socket);
  });
});

server.listen(PORT, () => {
  console.log(`Rangel Fighters 2 rodando em http://localhost:${PORT}`);
});
