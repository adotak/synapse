// Vercel runs this file as the chat server. Other hosts use `npm start`.
const { createChatServer } = require('../index');

module.exports = createChatServer({
  clientUrl: process.env.CLIENT_URL || 'https://adotak.github.io',
}).httpServer;
