import { Client, Room } from 'colyseus.js';
import { RoomState } from '../../../shared/src/schema/RoomState';
import { PlayerState } from '../../../shared/src/schema/PlayerState';

export interface OtherPlayer {
  sessionId: string;
  x: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  isDead: boolean;
  team: number;
}

export class ArenaClient {
  private client: Client;
  private room: Room<RoomState> | null = null;
  private connected = false;
  private joined = false;

  private lastSendTime = 0;
  private readonly sendInterval = 50; // 20Hz = 50ms

  private onStateChangeCallback?: (players: Map<string, OtherPlayer>) => void;
  private onConnectCallback?: () => void;
  private onDisconnectCallback?: () => void;

  constructor() {
    this.client = new Client('ws://localhost:2567');
  }

  async connect(): Promise<void> {
    try {
      this.room = await this.client.joinOrCreate<RoomState>('arena_room');
      this.connected = true;
      this.joined = true;

      this.room.onStateChange((state) => {
        if (this.onStateChangeCallback) {
          const players = new Map<string, OtherPlayer>();
          state.players.forEach((player, sessionId) => {
            players.set(sessionId, {
              sessionId,
              x: player.x,
              z: player.z,
              rotationY: player.rotationY,
              hp: player.hp,
              maxHp: player.maxHp,
              isDead: player.isDead,
              team: player.team,
            });
          });
          this.onStateChangeCallback(players);
        }
      });

      this.room.onLeave(() => {
        this.connected = false;
        this.joined = false;
        if (this.onDisconnectCallback) {
          this.onDisconnectCallback();
        }
      });

      if (this.onConnectCallback) {
        this.onConnectCallback();
      }
    } catch (error) {
      console.error('Failed to connect to arena room:', error);
      throw error;
    }
  }

  sendPosition(x: number, z: number, rotationY: number): void {
    if (!this.room || !this.joined) return;

    const now = Date.now();
    if (now - this.lastSendTime < this.sendInterval) return;

    this.lastSendTime = now;
    this.room.send('position', { x, z, rotationY });
  }

  getMySessionId(): string | null {
    return this.room?.sessionId ?? null;
  }

  getOtherPlayers(): Map<string, OtherPlayer> {
    const players = new Map<string, OtherPlayer>();
    if (!this.room) return players;

    const mySessionId = this.room.sessionId;
    this.room.state.players.forEach((player, sessionId) => {
      if (sessionId !== mySessionId) {
        players.set(sessionId, {
          sessionId,
          x: player.x,
          z: player.z,
          rotationY: player.rotationY,
          hp: player.hp,
          maxHp: player.maxHp,
          isDead: player.isDead,
          team: player.team,
        });
      }
    });
    return players;
  }

  isConnected(): boolean {
    return this.connected;
  }

  onConnect(callback: () => void): void {
    this.onConnectCallback = callback;
  }

  onDisconnect(callback: () => void): void {
    this.onDisconnectCallback = callback;
  }

  onStateChange(callback: (players: Map<string, OtherPlayer>) => void): void {
    this.onStateChangeCallback = callback;
  }

  disconnect(): void {
    if (this.room) {
      this.room.leave();
      this.room = null;
    }
    this.connected = false;
    this.joined = false;
  }
}
