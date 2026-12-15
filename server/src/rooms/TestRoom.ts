import { Room, Client } from '@colyseus/core';

export class TestRoom extends Room {
  maxClients = 10;
  autoDispose = false;

  onCreate(options: any) {
    console.log('TestRoom created!', options);
    this.setState({ clients: 0, messages: [] as string[] });

    this.onMessage('*', (client, type, message) => {
      console.log('Message from', client.sessionId, ':', type, message);
      this.state.messages.push(`Client ${client.sessionId}: ${JSON.stringify(message)}`);
      this.broadcast('message', { from: client.sessionId, type, message });
    });
  }

  onJoin(client: Client, options?: any, auth?: any) {
    console.log('Client joined:', client.sessionId);
    this.state.clients += 1;
    this.state.messages.push(`Client ${client.sessionId} joined`);
    this.broadcast('state', this.state);
  }

  onLeave(client: Client, consented?: boolean) {
    console.log('Client left:', client.sessionId);
    this.state.clients -= 1;
    this.state.messages.push(`Client ${client.sessionId} left`);
    this.broadcast('state', this.state);
  }
}
