require('dotenv').config();

const { randomUUID } = require('crypto');
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

// One exact address, without Socket.IO's usual trailing slash, so it also works as a Vercel function.
const socketPath = '/api/socket';
const chatRoom = 'shared-chat';
const maxChatHistory = 100;
const maxMessagesPerWindow = 5;
const messageWindowMs = 10_000;

function createChatServer({ clientUrl = process.env.CLIENT_URL || 'http://localhost:3000' } = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    path: socketPath,
    addTrailingSlash: false,
    cors: { origin: clientUrl, methods: ['GET', 'POST'] },
    // Browsers don't apply CORS to WebSockets, so other sites are turned away here.
    allowRequest: (req, callback) => {
      const { origin } = req.headers;
      callback(null, !origin || origin === clientUrl);
    },
  });
  const chatHistory = [];

  function getOnlineUsers() {
    const socketIds = io.sockets.adapter.rooms.get(chatRoom) || new Set();
    return Array.from(socketIds)
      .map((socketId) => io.sockets.sockets.get(socketId))
      .filter((socket) => socket?.data.displayName)
      .map((socket) => ({
        id: socket.id,
        displayName: socket.data.displayName,
      }));
  }

  function broadcastOnlineUsers() {
    io.to(chatRoom).emit('onlineUsers', getOnlineUsers());
  }

  function setTypingStatus(socket, isTyping) {
    if (!socket.rooms.has(chatRoom) || !socket.data.displayName) return;

    if (socket.data.typingTimeout) {
      clearTimeout(socket.data.typingTimeout);
      delete socket.data.typingTimeout;
    }

    const wasTyping = socket.data.isTyping === true;
    if (wasTyping !== isTyping) {
      socket.data.isTyping = isTyping;
      socket.to(chatRoom).emit('typingUpdate', {
        id: socket.id,
        displayName: socket.data.displayName,
        isTyping,
      });
    }

    if (isTyping) {
      socket.data.typingTimeout = setTimeout(() => setTypingStatus(socket, false), 2000);
    }
  }

  app.use(cors({ origin: clientUrl }));
  app.use(express.json());

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', message: 'Synapse chat server is running.' });
  });

  io.on('connection', (socket) => {
    socket.on('joinChat', (payload = {}) => {
      const displayName = typeof payload?.displayName === 'string'
        ? payload.displayName.trim().slice(0, 32)
        : '';

      if (!displayName) {
        socket.emit('chatError', { error: 'A display name is required to join.' });
        return;
      }

      socket.data.displayName = displayName;
      socket.join(chatRoom);
      socket.emit('chatHistory', chatHistory);
      broadcastOnlineUsers();
    });

    socket.on('typing', (payload = {}) => {
      setTypingStatus(socket, payload?.isTyping === true);
    });

    socket.on('sendChatMessage', (payload = {}) => {
      setTypingStatus(socket, false);

      if (!socket.rooms.has(chatRoom) || !socket.data.displayName) {
        socket.emit('chatError', { error: 'Join the chat before sending a message.' });
        return;
      }

      const content = typeof payload?.content === 'string' ? payload.content.trim() : '';
      if (!content || content.length > 1000) {
        socket.emit('chatError', { error: 'Messages must be between 1 and 1000 characters.' });
        return;
      }

      const now = Date.now();
      const messageTimestamps = (socket.data.messageTimestamps || [])
        .filter((timestamp) => timestamp > now - messageWindowMs);

      if (messageTimestamps.length >= maxMessagesPerWindow) {
        socket.data.messageTimestamps = messageTimestamps;
        socket.emit('chatError', {
          error: 'You are sending messages too quickly. Please wait before trying again.',
        });
        return;
      }

      messageTimestamps.push(now);
      socket.data.messageTimestamps = messageTimestamps;

      const message = {
        id: randomUUID(),
        displayName: socket.data.displayName,
        content,
        createdAt: new Date().toISOString(),
      };

      chatHistory.push(message);
      if (chatHistory.length > maxChatHistory) chatHistory.shift();
      io.to(chatRoom).emit('chatMessage', message);
    });

    socket.on('leaveChat', () => {
      setTypingStatus(socket, false);
      socket.leave(chatRoom);
      delete socket.data.displayName;
      delete socket.data.isTyping;
      broadcastOnlineUsers();
    });

    socket.on('disconnecting', () => {
      setTypingStatus(socket, false);
    });

    socket.on('disconnect', () => {
      broadcastOnlineUsers();
    });
  });

  return { app, httpServer, io };
}

if (require.main === module) {
  const { httpServer } = createChatServer();
  const port = process.env.PORT || 5000;
  httpServer.listen(port, () => {
    console.log(`Synapse chat server is running on http://localhost:${port}`);
  });
}

module.exports = { createChatServer };
