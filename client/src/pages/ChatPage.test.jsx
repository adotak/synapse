import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { io } from 'socket.io-client';
import ChatPage, { mergeMessages, resolveSocketUrl } from './ChatPage';

vi.mock('socket.io-client', () => ({
  io: vi.fn(),
}));

function createSocket() {
  const handlers = new Map();

  return {
    connected: false,
    on: vi.fn((event, handler) => handlers.set(event, handler)),
    off: vi.fn((event, handler) => {
      if (handlers.get(event) === handler) handlers.delete(event);
    }),
    emit: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    trigger(event, ...args) {
      handlers.get(event)?.(...args);
    },
  };
}

describe('ChatPage', () => {
  let socket;

  beforeEach(() => {
    vi.clearAllMocks();
    socket = createSocket();
    vi.mocked(io).mockReturnValue(socket);
  });

  it('uses localhost only in development when no server URL is configured', () => {
    expect(resolveSocketUrl('', true)).toBe('http://localhost:5000');
    expect(resolveSocketUrl('', false)).toBe('');
    expect(resolveSocketUrl('https://chat.example.com', false))
      .toBe('https://chat.example.com');
  });

  async function joinChat(displayName = 'Avery') {
    const user = userEvent.setup();
    render(<ChatPage />);

    await user.type(screen.getByRole('textbox', { name: 'Display name' }), displayName);
    await user.click(screen.getByRole('button', { name: 'Join chat' }));

    await waitFor(() => expect(io).toHaveBeenCalledOnce());
    act(() => {
      socket.connected = true;
      socket.trigger('connect');
    });

    return user;
  }

  it('joins with a trimmed display name and shows shared chat updates', async () => {
    await joinChat('  Avery  ');

    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(socket.emit).toHaveBeenCalledWith('joinChat', { displayName: 'Avery' });

    act(() => {
      socket.trigger('chatHistory', [{
        id: 'history-1',
        displayName: 'Morgan',
        content: 'Welcome back',
        createdAt: '2026-12-19T00:00:00.000Z',
      }]);
      socket.trigger('onlineUsers', [
        { id: 'self', displayName: 'Avery' },
        { id: 'other', displayName: 'Morgan' },
      ]);
      socket.trigger('typingUpdate', {
        id: 'other',
        displayName: 'Morgan',
        isTyping: true,
      });
    });

    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'People in the room' }))
      .toHaveTextContent('Online now 2');
    expect(screen.getByText('Morgan is typing…')).toBeInTheDocument();

    act(() => {
      socket.trigger('typingUpdate', {
        id: 'other',
        displayName: 'Morgan',
        isTyping: false,
      });
    });
    expect(screen.queryByText('Morgan is typing…')).not.toBeInTheDocument();
  });

  it('emits typing state and sends a trimmed message', async () => {
    const user = await joinChat();
    const composer = screen.getByRole('textbox', { name: 'Write a message' });

    await user.type(composer, 'Hello there');
    expect(socket.emit).toHaveBeenCalledWith('typing', { isTyping: true });

    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(socket.emit).toHaveBeenCalledWith('typing', { isTyping: false });
    expect(socket.emit).toHaveBeenCalledWith('sendChatMessage', { content: 'Hello there' });
    expect(composer).toHaveValue('');
  });

  it('gives back a message the server rejected', async () => {
    const user = await joinChat();
    const composer = screen.getByRole('textbox', { name: 'Write a message' });

    await user.type(composer, 'Too fast');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(composer).toHaveValue('');

    act(() => {
      socket.trigger('chatError', { error: 'You are sending messages too quickly.' });
    });
    expect(composer).toHaveValue('Too fast');
    expect(screen.getByRole('alert')).toHaveTextContent('too quickly');
  });

  it('shows connection errors and disables sending after disconnect', async () => {
    await joinChat();

    act(() => {
      socket.trigger('disconnect');
    });

    expect(screen.getByRole('status')).toHaveTextContent('Connecting');
    expect(screen.getByRole('textbox', { name: 'Write a message' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

    act(() => {
      socket.trigger('connect_error');
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not connect to chat. Check that the server is running.',
    );
    expect(screen.getByRole('status')).toHaveTextContent('Connection issue');
  });

  it('keeps shown messages when a restarted server has forgotten them', () => {
    const at = (id, second) => ({ id, createdAt: `2026-01-01T00:00:0${second}.000Z` });
    expect(mergeMessages([at('a', 1), at('b', 2)], []).map((m) => m.id)).toEqual(['a', 'b']);
    expect(mergeMessages([at('c', 3)], [at('a', 1), at('c', 3)]).map((m) => m.id)).toEqual(['a', 'c']);
  });

  it('lets go of the connection when quiet, and rejoins on the next tap', async () => {
    await joinChat();
    vi.useFakeTimers();
    act(() => { document.dispatchEvent(new Event('pointerdown')); });
    act(() => { vi.advanceTimersByTime(10 * 60_000); });
    expect(socket.disconnect).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent('Paused');

    act(() => { document.dispatchEvent(new Event('pointerdown')); });
    expect(socket.connect).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
