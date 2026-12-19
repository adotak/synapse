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

## Production setup

The client builds to a static site in `client/dist`. The server is a separate Node.js service that must support long-lived Socket.IO/WebSocket connections. GitHub Pages, Vercel, and Netlify can host the static client, but they do not replace the separately hosted chat server.

Set these environment variables when preparing a production build and server:

- **Client build:** `VITE_SOCKET_URL` is the public origin of the chat server, for example `https://chat.example.com`. Vite embeds `VITE_*` values in the public client bundle; never put secrets in them.
- **Server:** `CLIENT_URL` is the exact public origin of the client, and `PORT` should use the port assigned by the hosting platform. For local development, the server defaults to `http://localhost:3000` and port `5000`.

For a GitHub Pages project site served from `/synapse/`, set `VITE_BASE_PATH=/synapse/` for the client build. Other hosts and custom-domain Pages sites use the default `/` base path. GitHub Pages can serve the client, but live chat will remain unavailable until `VITE_SOCKET_URL` points to a running chat server.

Messages and rate-limit state are currently held in server memory. They are lost when the server restarts, and this single-process setup is not yet configured for horizontally scaled production.

## Validate changes

The repository's GitHub Actions workflow runs the client tests and build, plus server integration tests, for pushes to `main` and pull requests targeting `main`. Run the same checks locally:

```powershell
cd client
npm ci
npm test
npm run build

cd ..\server
npm ci
npm test
```

## Run server tests

From the `server` directory, run:

```powershell
npm test
```
