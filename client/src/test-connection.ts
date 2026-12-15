import { Client } from 'colyseus.js';

async function testConnection() {
  const client = new Client('ws://localhost:2567');

  try {
    console.log('Attempting to connect to Colyseus server...');
    const room = await client.joinOrCreate('test_room');
    console.log('SUCCESS: Connected to room:', room.roomId);

    room.onStateChange((state) => {
      console.log('State updated:', JSON.stringify(state));
    });

    room.onMessage('message', (message) => {
      console.log('Received server message:', JSON.stringify(message));
    });

    room.send('hello', { text: 'hello from client' });

    setTimeout(() => {
      room.leave();
      console.log('Left room, test complete');
    }, 3000);
  } catch (error) {
    console.error('FAILED: Connection error:', error);
  }
}

testConnection();
