import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

export function resolveSocketUrl(configuredUrl, isDevelopment) {
  return configuredUrl || (isDevelopment ? 'http://localhost:5000' : '');
}

const socketUrl = resolveSocketUrl(import.meta.env.VITE_SOCKET_URL, import.meta.env.DEV);

const wakeUpMs = 90_000;
const wakingMessage = 'Waking up the chat server. This can take about a minute.';

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function ChatPage() {
  const [nameInput, setNameInput] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [draft, setDraft] = useState('');
  const [connectionState, setConnectionState] = useState('disconnected');
  const [error, setError] = useState('');
  const socketRef = useRef(null);
  const messagesEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const lastSentRef = useRef('');

  // Free hosts put an idle server to sleep; start waking it while the visitor types a name.
  useEffect(() => {
    if (socketUrl) fetch(`${socketUrl}/api/health`).catch(() => {});
  }, []);

  useEffect(() => {
    if (!displayName) return undefined;

    if (!socketUrl) {
      setConnectionState('error');
      setError('Chat server URL is not configured for this deployment.');
      return undefined;
    }

    const socket = io(socketUrl, { autoConnect: false });
    socketRef.current = socket;
    const startedAt = Date.now();
    let hasConnected = false;
    setConnectionState('connecting');
    setError('');
    const wakingTimer = setTimeout(() => {
      if (!hasConnected) setError(wakingMessage);
    }, 4000);

    const handleConnect = () => {
      hasConnected = true;
      setConnectionState('connected');
      setError('');
      socket.emit('joinChat', { displayName });
    };
    const handleDisconnect = () => {
      setConnectionState('disconnected');
      setOnlineUsers([]);
      setTypingUsers([]);
    };
    const handleConnectError = () => {
      // Socket.IO keeps retrying, so a sleeping server is not an error yet.
      if (!hasConnected && Date.now() - startedAt < wakeUpMs) {
        setError(wakingMessage);
        return;
      }
      setConnectionState('error');
      setError('Could not connect to chat. Check that the server is running.');
    };
    const handleHistory = (history) => {
      setMessages(Array.isArray(history) ? history : []);
    };
    const handleOnlineUsers = (users) => {
      setOnlineUsers(Array.isArray(users) ? users : []);
    };
    const handleTypingUpdate = (update) => {
      if (!update?.id || !update.displayName) return;

      setTypingUsers((current) => {
        if (update.isTyping) {
          return current.some((user) => user.id === update.id)
            ? current
            : [...current, { id: update.id, displayName: update.displayName }];
        }

        return current.filter((user) => user.id !== update.id);
      });
    };
    const handleNewMessage = (message) => {
      setMessages((current) => (
        current.some((item) => item.id === message.id)
          ? current
          : [...current, message]
      ));
    };
    const handleChatError = (payload) => {
      setError(payload?.error || 'The message could not be sent.');
      // Give a rejected message back, unless the person has already started another one.
      const rejected = lastSentRef.current;
      lastSentRef.current = '';
      if (rejected) setDraft((current) => current || rejected);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('chatHistory', handleHistory);
    socket.on('onlineUsers', handleOnlineUsers);
    socket.on('typingUpdate', handleTypingUpdate);
    socket.on('chatMessage', handleNewMessage);
    socket.on('chatError', handleChatError);
    socket.connect();

    return () => {
      clearTimeout(wakingTimer);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('chatHistory', handleHistory);
      socket.off('onlineUsers', handleOnlineUsers);
      socket.off('typingUpdate', handleTypingUpdate);
      socket.off('chatMessage', handleNewMessage);
      socket.off('chatError', handleChatError);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
      socket.emit('leaveChat');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [displayName]);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [messages]);

  const joinChat = (event) => {
    event.preventDefault();
    const name = nameInput.trim();
    if (!name) {
      setError('Enter a display name to join.');
      return;
    }

    setError('');
    setDisplayName(name.slice(0, 32));
  };

  const sendMessage = (event) => {
    event.preventDefault();
    const content = draft.trim();
    const socket = socketRef.current;
    if (!content || !socket?.connected) return;

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;
    socket.emit('typing', { isTyping: false });
    socket.emit('sendChatMessage', { content });
    lastSentRef.current = content;
    setDraft('');
    setError('');
  };

  const handleDraftChange = (event) => {
    const nextDraft = event.target.value;
    setDraft(nextDraft);

    const socket = socketRef.current;
    if (!socket?.connected) return;

    const isTyping = Boolean(nextDraft.trim());
    socket.emit('typing', { isTyping });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;

    if (isTyping) {
      typingTimerRef.current = setTimeout(() => {
        if (socket.connected) socket.emit('typing', { isTyping: false });
        typingTimerRef.current = null;
      }, 1500);
    }
  };

  const stopTyping = () => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;

    const socket = socketRef.current;
    if (socket?.connected) socket.emit('typing', { isTyping: false });
  };

  const leaveChat = () => {
    stopTyping();
    setDisplayName('');
    setMessages([]);
    setOnlineUsers([]);
    setTypingUsers([]);
    setDraft('');
    setConnectionState('disconnected');
    setError('');
  };

  if (!displayName) {
    return (
      <main className="simple-chat-page">
        <section className="simple-chat-join-card" aria-labelledby="join-title">
          <div className="simple-chat-brand">Synapse</div>
          <h1 id="join-title">A room to talk</h1>
          <p>Choose a display name to join the shared chat.</p>
          {error && <div className="simple-chat-error" role="alert">{error}</div>}
          <form className="simple-chat-join-form" onSubmit={joinChat}>
            <label htmlFor="display-name">Display name</label>
            <input
              id="display-name"
              type="text"
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value)}
              maxLength={32}
              autoComplete="nickname"
              autoFocus
              required
            />
            <button type="submit">Join chat</button>
          </form>
        </section>
      </main>
    );
  }

  const statusText = {
    connecting: 'Connecting',
    connected: 'Connected',
    disconnected: 'Disconnected',
    error: 'Connection issue',
  }[connectionState];

  return (
    <main className="simple-chat-page">
      <section className="simple-chat-room" aria-label="Shared chat">
        <header className="simple-chat-header">
          <div>
            <div className="simple-chat-brand">Synapse</div>
            <h1>Shared room</h1>
          </div>
          <div className="simple-chat-header-actions">
            <span className={`simple-chat-status is-${connectionState}`} role="status">
              <span className="simple-chat-status-dot" />
              {statusText}
            </span>
            <button type="button" className="simple-chat-leave" onClick={leaveChat}>
              Change name
            </button>
          </div>
        </header>

        <section className="simple-chat-presence" aria-label="People in the room">
          <strong>Online now <span>{onlineUsers.length}</span></strong>
          <ul>
            {onlineUsers.map((user) => (
              <li key={user.id}>
                <span className="simple-chat-presence-dot" />
                {user.displayName}
              </li>
            ))}
          </ul>
        </section>

        <div
          className="simple-chat-messages"
          role="log"
          aria-label="Chat messages"
          aria-live="polite"
          aria-relevant="additions"
        >
          {messages.length === 0 ? (
            <div className="simple-chat-empty">
              <h2>Start the conversation</h2>
              <p>Your message will appear here for everyone in the room.</p>
            </div>
          ) : (
            messages.map((message) => (
              <article className="simple-chat-message" key={message.id}>
                <div className="simple-chat-avatar" aria-hidden="true">
                  {message.displayName.charAt(0).toUpperCase()}
                </div>
                <div className="simple-chat-message-body">
                  <div className="simple-chat-message-meta">
                    <strong>{message.displayName}</strong>
                    <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
                  </div>
                  <p>{message.content}</p>
                </div>
              </article>
            ))
          )}
          {typingUsers.length > 0 && (
            <p className="simple-chat-typing" role="status">
              {typingUsers.length === 1
                ? `${typingUsers[0].displayName} is typing…`
                : `${typingUsers.map((user) => user.displayName).join(', ')} are typing…`}
            </p>
          )}
          <div ref={messagesEndRef} />
        </div>

        {error && <div className="simple-chat-error simple-chat-inline-error" role="alert">{error}</div>}
        <form className="simple-chat-compose" onSubmit={sendMessage}>
          <label className="sr-only" htmlFor="chat-message">Write a message</label>
          <input
            id="chat-message"
            type="text"
            value={draft}
            onChange={handleDraftChange}
            onBlur={stopTyping}
            maxLength={1000}
            placeholder={connectionState === 'connected' ? 'Write a message…' : 'Waiting for connection…'}
            disabled={connectionState !== 'connected'}
          />
          <button type="submit" disabled={connectionState !== 'connected' || !draft.trim()}>
            Send
          </button>
        </form>
      </section>
    </main>
  );
}
