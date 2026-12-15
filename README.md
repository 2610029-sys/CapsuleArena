# Capsule Arena

Multiplayer game built with Three.js, Vite, TypeScript, and Colyseus.

## Project Structure

```
client/    # Vite + TypeScript + Three.js + Colyseus.js (frontend)
server/    # Colyseus server (Node.js + TypeScript)
shared/    # Shared types and schemas (TypeScript)
```

## Getting Started

### Prerequisites

- Node.js >= 18
- npm >= 10

### Installation

```bash
npm install
```

### Development

Start the client:

```bash
npm run dev
```

Start the server:

```bash
npm run dev:server
```

### Build

Build the client:

```bash
npm run build
```

Build the server:

```bash
npm run build:server
```

### Environment

Copy `.env.example` to `.env` and adjust values as needed. Do not commit `.env`.

## Collaboration

This project uses npm workspaces for a monorepo structure. Each package (`client`, `server`, `shared`) has its own `package.json`.

- `shared`: Common TypeScript types and Colyseus schemas used by both client and server
- `client`: Vite dev server, Three.js rendering, Colyseus.js client
- `server`: Colyseus game server, room logic, state authority
## Project Overview

AIゲーム「CapsuleArena」の開発プロジェクトです。
