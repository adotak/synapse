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

The client builds to a static site in `client/dist`. The server is a separate Node.js service that must support long-lived Socket.IO/WebSocket connections. GitHub Pages can host the static client, but not the chat server.

Set these environment variables when preparing a production build and server:

- **Client build:** `VITE_SOCKET_URL` is the public origin of the chat server, for example `https://chat.example.com`. For GitHub Pages, set it as a repository Actions variable named `VITE_SOCKET_URL`. Vite embeds `VITE_*` values in the public client bundle; never put secrets in them.
- **Server:** `CLIENT_URL` is the exact public origin of the client, and `PORT` should use the port assigned by the hosting platform. For local development, the server defaults to `http://localhost:3000` and port `5000`.

The GitHub Actions workflow deploys the client to GitHub Pages after CI passes on `main`; it can also be run manually from the Actions tab. Before the first deployment, set **Settings > Pages > Build and deployment > Source** to **GitHub Actions**. The project-site build uses `/synapse/` as its base path. Other hosts and custom-domain Pages sites use the default `/` base path.

GitHub Pages only serves the static client. The chat UI can load without `VITE_SOCKET_URL`, but joining the room will show a configuration error until that variable points to a running chat server. The server's `CLIENT_URL` should be the Pages origin (for example, `https://adotak.github.io`), without the `/synapse/` path.

### Deploy the chat server to Vercel (free)

`server/vercel.json` and `server/api/` hold the setup.

1. In Vercel, import this repository and set the **Root Directory** to `server`.
2. On GitHub, open **Settings > Secrets and variables > Actions > Variables** and add `VITE_SOCKET_URL` with the project's address, for example `https://synapse-chat.vercel.app`.
3. Run the `CI` workflow on `main` to publish the client with the new address.

To host the page somewhere else, set `CLIENT_URL` in Vercel to its origin.

Good to know about the free plan:

- Vercel closes each connection after 5 minutes. The page reconnects by itself and keeps the messages it already shows.
- Messages live in one server's memory. In a busy moment Vercel can start a second server, and people on different servers won't see each other. Fixing that needs a shared store such as Redis.
- Quiet pages (10 minutes) and hidden pages (2 minutes) disconnect to save the free allowance, and rejoin on the next tap.

Any other Node.js host works too: use `/server` as the root folder, set `CLIENT_URL` to the page's origin (without `/synapse/`), and use `/api/health` as the health check.

Do not put the public server URL in a secret: it is bundled into the client. Never put private credentials in `VITE_*` variables.

Messages and rate-limit state are currently held in server memory. They are lost when the server restarts, and this single-process setup is not yet configured for horizontally scaled production.

## Validate changes

The repository's GitHub Actions workflow runs client linting, tests, and build plus server integration tests for pushes to `main` and pull requests targeting `main`. Successful `main` pushes also deploy the client to GitHub Pages. Run the checks locally:

```powershell
cd client
npm ci
npm run lint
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
