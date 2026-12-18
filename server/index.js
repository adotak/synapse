require('dotenv').config();

const { randomUUID } = require('crypto');
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
  },
});

const chatRoom = 'shared-chat';
const maxChatHistory = 100;
const chatHistory = [];

app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
}));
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
  });

  socket.on('sendChatMessage', (payload = {}) => {
    if (!socket.rooms.has(chatRoom) || !socket.data.displayName) {
      socket.emit('chatError', { error: 'Join the chat before sending a message.' });
      return;
    }

    const content = typeof payload?.content === 'string' ? payload.content.trim() : '';
    if (!content || content.length > 1000) {
      socket.emit('chatError', { error: 'Messages must be between 1 and 1000 characters.' });
      return;
    }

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
    socket.leave(chatRoom);
    delete socket.data.displayName;
  });
});

const port = process.env.PORT || 5000;
httpServer.listen(port, () => {
  console.log(`Synapse chat server is running on http://localhost:${port}`);
});
