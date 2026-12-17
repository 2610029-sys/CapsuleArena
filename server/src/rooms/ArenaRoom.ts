import { Room, Client } from '@colyseus/core';
import { RoomState } from '@shared/schema/RoomState';
import { PlayerState } from '@shared/schema/PlayerState';

export class ArenaRoom extends Room<RoomState> {
  maxClients = 10;
  autoDispose = false;

  // 最後のダメージ時刻を記録（送信者ごとに500ms制限）
  private lastDamageTime = new Map<string, number>();

  // 最後の位置更新時刻を記録（送信者ごとに50ms制限＝20Hz）
  private lastPositionTime = new Map<string, number>();

  // マップ範囲（外周壁の位置）
  private readonly mapLimit = 45;

  onCreate(options: any) {
    console.log('ArenaRoom created!', options);
    this.setState(new RoomState());

    // ダメージメッセージハンドラを登録
    this.onMessage('damage', (client, message) => {
      this.handleDamage(client);
    });

    // 位置更新メッセージハンドラを登録
    this.onMessage('position', (client, message) => {
      this.handlePosition(client, message);
    });
  }

  onJoin(client: Client, options?: any) {
    console.log('Player joined ArenaRoom:', client.sessionId);

    const playerState = new PlayerState();
    playerState.sessionId = client.sessionId;
    playerState.x = 0;
    playerState.z = 0;
    playerState.rotationY = 0;
    playerState.hp = 100;
    playerState.maxHp = 100;
    playerState.isDead = false;
    playerState.team = 0; // 0 = Red

    this.state.players.set(client.sessionId, playerState);

    // ダメージ制限用の初期化
    this.lastDamageTime.set(client.sessionId, 0);
  }

  onLeave(client: Client, consented?: boolean) {
    console.log('Player left ArenaRoom:', client.sessionId);
    this.state.players.delete(client.sessionId);
    this.lastDamageTime.delete(client.sessionId);
    this.lastPositionTime.delete(client.sessionId);
  }

  private handleDamage(client: Client): void {
    const now = Date.now();
    const lastTime = this.lastDamageTime.get(client.sessionId) ?? 0;

    // 500msのクールダウン制限
    if (now - lastTime < 500) {
      return;
    }

    this.lastDamageTime.set(client.sessionId, now);

    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    // 死亡済みプレイヤーはダメージを無視
    if (player.isDead) return;

    // サーバー側で固定ダメージ（10）を適用。クライアントからのダメージ量は無視。
    player.hp = Math.max(0, player.hp - 10);

    // HPが0になったら死亡状態にする
    if (player.hp <= 0) {
      player.isDead = true;
    }
  }

  private handlePosition(client: Client, message: any): void {
    const now = Date.now();
    const lastTime = this.lastPositionTime.get(client.sessionId) ?? 0;

    // 20Hzのレート制限（50ms）
    if (now - lastTime < 50) {
      return;
    }

    this.lastPositionTime.set(client.sessionId, now);

    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    const { x, z, rotationY } = message;

    // 型チェック
    if (typeof x !== 'number' || typeof z !== 'number' || typeof rotationY !== 'number') return;
    if (!isFinite(x) || !isFinite(z) || !isFinite(rotationY)) return;

    // マップ範囲チェック（外周壁の位置 ±45）
    if (x < -this.mapLimit || x > this.mapLimit || z < -this.mapLimit || z > this.mapLimit) return;

    // クライアントからの位置・向きのみを更新。HP、team、isDeadは変更不可。
    player.x = x;
    player.z = z;
    player.rotationY = rotationY;
  }
}
