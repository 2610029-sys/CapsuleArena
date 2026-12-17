import './polyfills';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { TestRoom } from './rooms/TestRoom';
import { ArenaRoom } from './rooms/ArenaRoom';

async function main() {
  const port = Number(process.env.PORT) || 2567;
  const gameServer = new Server({
    transport: new WebSocketTransport(),
    greet: true,
  });

  gameServer.define('test_room', TestRoom as any);
  gameServer.define('arena_room', ArenaRoom);

  await gameServer.listen(port);

  console.log(`Colyseus server listening on port ${port}`);
}

main().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
