const assert = require('node:assert/strict');
const { afterEach, beforeEach, describe, it } = require('node:test');
const { io: createClient } = require('socket.io-client');
const { createChatServer } = require('../index');

function waitForEvent(socket, eventName, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handleEvent);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeout);

    function handleEvent(payload) {
      clearTimeout(timer);
      resolve(payload);
    }

    socket.once(eventName, handleEvent);
  });
}

describe('chat, presence, and typing', () => {
  let httpServer;
  let io;
  let url;
  let clients;

  beforeEach(async () => {
    clients = new Set();
    ({ httpServer, io } = createChatServer());
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterEach(async () => {
    for (const client of clients) client.disconnect();
    await new Promise((resolve) => io.close(resolve));
  });

  async function connect(extraHeaders = {}) {
    const client = createClient(url, {
      path: '/api/socket',
      addTrailingSlash: false,
      transports: ['websocket'],
      reconnection: false,
      extraHeaders,
    });
    clients.add(client);

    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  }

  async function join(client, displayName) {
    const history = waitForEvent(client, 'chatHistory');
    client.emit('joinChat', { displayName });
    return history;
  }

  it('delivers valid messages to participants and includes them in later history', async () => {
    const sender = await connect();
    const receiver = await connect();
    await join(sender, 'Sender');
    await join(receiver, 'Receiver');

    const senderMessage = waitForEvent(sender, 'chatMessage');
    const receiverMessage = waitForEvent(receiver, 'chatMessage');
    sender.emit('sendChatMessage', { content: 'Hello, chat!' });

    const [sent, received] = await Promise.all([senderMessage, receiverMessage]);
    assert.deepEqual(received, sent);
    assert.equal(sent.displayName, 'Sender');
    assert.equal(sent.content, 'Hello, chat!');
    assert.ok(Number.isFinite(Date.parse(sent.createdAt)));

    const lateJoiner = await connect();
    assert.deepEqual(await join(lateJoiner, 'Late joiner'), [sent]);
  });

  it('rejects empty and overlong messages without broadcasting or storing them', async () => {
    const sender = await connect();
    const receiver = await connect();
    await join(sender, 'Sender');
    await join(receiver, 'Receiver');

    const unexpectedMessages = [];
    receiver.on('chatMessage', (message) => unexpectedMessages.push(message));
    const invalidMessages = [
      { content: '   ', error: 'Messages must be between 1 and 1000 characters.' },
      { content: 'x'.repeat(1001), error: 'Messages must be between 1 and 1000 characters.' },
    ];

    for (const invalidMessage of invalidMessages) {
      const error = waitForEvent(sender, 'chatError');
      sender.emit('sendChatMessage', { content: invalidMessage.content });
      assert.deepEqual(await error, { error: invalidMessage.error });
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(unexpectedMessages, []);

    const lateJoiner = await connect();
    assert.deepEqual(await join(lateJoiner, 'Late joiner'), []);
  });

  it('limits each guest to five messages per rolling ten seconds', async () => {
    const sender = await connect();
    const receiver = await connect();
    await join(sender, 'Sender');
    await join(receiver, 'Receiver');

    const receivedMessages = [];
    receiver.on('chatMessage', (message) => receivedMessages.push(message));
    for (let index = 1; index <= 5; index += 1) {
      const sentMessage = waitForEvent(sender, 'chatMessage');
      const receivedMessage = waitForEvent(receiver, 'chatMessage');
      sender.emit('sendChatMessage', { content: `Message ${index}` });
      const [sent, received] = await Promise.all([sentMessage, receivedMessage]);
      assert.deepEqual(received, sent);
      assert.equal(sent.content, `Message ${index}`);
    }

    const rateLimitError = waitForEvent(sender, 'chatError');
    sender.emit('sendChatMessage', { content: 'Message 6' });
    assert.deepEqual(await rateLimitError, {
      error: 'You are sending messages too quickly. Please wait before trying again.',
    });
    assert.equal(receivedMessages.length, 5);

    const receiverMessage = waitForEvent(receiver, 'chatMessage');
    receiver.emit('sendChatMessage', { content: 'Receiver message' });
    assert.equal((await receiverMessage).content, 'Receiver message');

    await new Promise((resolve) => setTimeout(resolve, 10_100));
    const allowedAgain = waitForEvent(sender, 'chatMessage');
    sender.emit('sendChatMessage', { content: 'Window expired' });
    assert.equal((await allowedAgain).content, 'Window expired');
  });

  it('keeps only the latest 100 messages in chat history', async () => {
    const senders = await Promise.all(
      Array.from({ length: 21 }, () => connect()),
    );
    await Promise.all(
      senders.map((sender, index) => join(sender, `Sender ${index + 1}`)),
    );

    for (let index = 0; index <= 100; index += 1) {
      const sender = senders[Math.floor(index / 5)];
      const message = waitForEvent(sender, 'chatMessage');
      sender.emit('sendChatMessage', { content: `Message ${index}` });
      await message;
    }

    const lateJoiner = await connect();
    const history = await join(lateJoiner, 'Late joiner');
    assert.equal(history.length, 100);
    assert.deepEqual(
      history.map((message) => message.content),
      Array.from({ length: 100 }, (_, index) => `Message ${index + 1}`),
    );
  });

  it('updates the online roster when users join, leave, and disconnect', async () => {
    const first = await connect();
    const firstRoster = waitForEvent(first, 'onlineUsers');
    await join(first, 'First');
    assert.deepEqual((await firstRoster).map((user) => user.displayName), ['First']);

    const second = await connect();
    const rosterAfterJoin = waitForEvent(first, 'onlineUsers');
    await join(second, 'Second');
    assert.deepEqual(
      (await rosterAfterJoin).map((user) => user.displayName),
      ['First', 'Second'],
    );

    const rosterAfterLeave = waitForEvent(first, 'onlineUsers');
    second.emit('leaveChat');
    assert.deepEqual(
      (await rosterAfterLeave).map((user) => user.displayName),
      ['First'],
    );

    const third = await connect();
    const rosterAfterThirdJoin = waitForEvent(first, 'onlineUsers');
    await join(third, 'Third');
    await rosterAfterThirdJoin;

    const rosterAfterDisconnect = waitForEvent(first, 'onlineUsers');
    third.disconnect();
    assert.deepEqual(
      (await rosterAfterDisconnect).map((user) => user.displayName),
      ['First'],
    );
  });

  it('broadcasts explicit typing changes and clears typing when a message is sent', async () => {
    const sender = await connect();
    const receiver = await connect();
    await join(sender, 'Sender');
    await join(receiver, 'Receiver');

    const started = waitForEvent(receiver, 'typingUpdate');
    sender.emit('typing', { isTyping: true });
    assert.deepEqual(await started, {
      id: sender.id,
      displayName: 'Sender',
      isTyping: true,
    });

    const stopped = waitForEvent(receiver, 'typingUpdate');
    sender.emit('typing', { isTyping: false });
    assert.equal((await stopped).isTyping, false);

    const restarted = waitForEvent(receiver, 'typingUpdate');
    sender.emit('typing', { isTyping: true });
    assert.equal((await restarted).isTyping, true);

    const cleared = waitForEvent(receiver, 'typingUpdate');
    const message = waitForEvent(receiver, 'chatMessage');
    sender.emit('sendChatMessage', { content: 'Hello' });
    assert.equal((await cleared).isTyping, false);
    assert.equal((await message).content, 'Hello');
  });

  it('automatically clears typing after the idle timeout', async () => {
    const sender = await connect();
    const receiver = await connect();
    await join(sender, 'Sender');
    await join(receiver, 'Receiver');

    const started = waitForEvent(receiver, 'typingUpdate');
    sender.emit('typing', { isTyping: true });
    assert.equal((await started).isTyping, true);

    const expired = waitForEvent(receiver, 'typingUpdate', 4000);
    assert.equal((await expired).isTyping, false);
  });

  it('only accepts browsers on the chat page', async () => {
    await connect({ origin: 'http://localhost:3000' });
    await assert.rejects(connect({ origin: 'https://elsewhere.example' }));
  });
});
