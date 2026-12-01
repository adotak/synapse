const assert = require('node:assert/strict');
const { after, before, describe, it } = require('node:test');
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

describe('presence and typing', () => {
  let httpServer;
  let io;
  let url;
  const clients = new Set();

  before(async () => {
    ({ httpServer, io } = createChatServer());
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${httpServer.address().port}`;
  });

  after(async () => {
    for (const client of clients) client.disconnect();
    await new Promise((resolve) => io.close(resolve));
  });

  async function connect() {
    const client = createClient(url, {
      transports: ['websocket'],
      reconnection: false,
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
    await history;
  }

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
});
