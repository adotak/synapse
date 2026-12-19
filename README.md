# Synapse

Synapse is a small, real-time chat application. The first version focuses on one thing: letting people exchange text messages in a shared chat room.

## Project prompt

> Build Synapse as a simple, beginner-friendly, real-time chat application. Keep the first version focused on chatting and avoid adding features that are not required for the core experience.
>
> ### First version
> - Let a visitor choose a display name and enter one shared chat room.
> - Let people send and receive text messages instantly without refreshing the page.
> - Show each message's sender, content, and time.
> - Show who is online and when another participant is typing.
> - Display a clear connection state and handle empty messages gracefully.
> - Keep the layout responsive, accessible, and visually original.
> - Keep the latest 100 messages in server memory; they do not need to survive a server restart.
> - Limit each connected guest session to five messages per rolling 10 seconds.
>
> ### Keep the scope small
> Do not add accounts, profiles, multiple rooms, private conversations, roles, reactions, file uploads, or other advanced features yet. Build and verify the single-room chat first.
>
> ### Technical direction
> Use the technologies already present in this repository: React with Vite for the client, and Node.js with Express and Socket.IO for the server. Keep the code straightforward, explain important decisions, and avoid adding dependencies unless they are necessary.
>
> ### Work process
> Start by inspecting the existing code. Then implement the smallest complete version of the chat experience, run the available checks, and summarize how to start and test both the client and server. Do not replace working project structure without a clear need.

## Current stack

- **Client:** React, Vite, Socket.IO Client
- **Server:** Node.js, Express, Socket.IO

This project is intended to grow gradually. Add persistence, accounts, and more chat features only after the basic shared-room experience works well.

## Run locally

1. In a terminal, install and start the server:

   ```powershell
   cd server
   npm ci
   npm run dev
   ```

2. In a second terminal, install and start the client:

   ```powershell
   cd client
   npm ci
   npm run dev
   ```

3. Open `http://localhost:3000` in two browser tabs, choose a display name in each, and send a message to test live delivery.

## Run server tests

From the `server` directory, run:

```powershell
npm test
```
