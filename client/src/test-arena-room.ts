import { Client } from 'colyseus.js';

async function testArenaRoom() {
  const client = new Client('ws://localhost:2567');

  try {
    console.log('[TestArenaRoom] Connecting to ws://localhost:2567...');
    const room = await client.joinOrCreate('arena_room');

    console.log('[TestArenaRoom] Joined arena_room');
    console.log('[TestArenaRoom] My sessionId:', room.sessionId);

    // 状態変更を先に登録（初期状態到着前にコールバックを設定するため）
    room.onStateChange((state) => {
      console.log('[TestArenaRoom] State changed:');
      state.players.forEach((player: any, sessionId: string) => {
        console.log(
          `[TestArenaRoom]   Player ${sessionId.substring(0, 8)}... HP=${player.hp}/${player.maxHp} isDead=${player.isDead} team=${player.team}`
        );
      });
    });

    // 初期状態が届くまで待機（タイムアウト付き）
    console.log('[TestArenaRoom] Waiting for initial state...');
    const stateTimeoutMs = 5000;
    const stateStartTime = Date.now();

    let ownPlayer: any = null;
    while (!ownPlayer) {
      ownPlayer = room.state.players?.get(room.sessionId);
      if (!ownPlayer) {
        if (Date.now() - stateStartTime > stateTimeoutMs) {
          throw new Error('Initial state did not arrive within timeout');
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    // 初期状態の取得完了
    console.log('[TestArenaRoom] Initial HP:', ownPlayer.hp, '/', ownPlayer.maxHp);
    console.log('[TestArenaRoom] Initial isDead:', ownPlayer.isDead);

    // ダメージテストを実行済みかどうかのフラグ（重複開始防止）
    let damageTestStarted = false;

    // ダメージテスト実行関数
    const runDamageTest = async (): Promise<void> => {
      if (damageTestStarted) return;
      damageTestStarted = true;

      const maxAttempts = 15;
      const intervalMs = 600; // サーバー側500msクールダウンを超える間隔

      console.log(
        `[TestArenaRoom] Starting damage test: ${maxAttempts} attempts at ${intervalMs}ms intervals`
      );

      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));

        console.log(`[TestArenaRoom] Sending damage attempt ${i + 1}/${maxAttempts}`);
        room.send('damage', {});

        // 送信直後の状態を表示
        const player = room.state.players.get(room.sessionId);
        if (player) {
          console.log(
            `[TestArenaRoom]   After damage: HP=${player.hp}/${player.maxHp} isDead=${player.isDead}`
          );

          if (player.isDead) {
            console.log('[TestArenaRoom] Player is dead. Sending one more damage to verify it is ignored...');
            room.send('damage', {});
            await new Promise((resolve) => setTimeout(resolve, intervalMs));
            const playerAfterExtra = room.state.players.get(room.sessionId);
            if (playerAfterExtra) {
              console.log(
                `[TestArenaRoom]   After extra damage: HP=${playerAfterExtra.hp}/${playerAfterExtra.maxHp} isDead=${playerAfterExtra.isDead}`
              );
            }
            break;
          }
        }
      }

      console.log('[TestArenaRoom] Damage test completed. Leaving room...');
      room.leave();
      console.log('[TestArenaRoom] Left room. Test finished.');
    };

    // 初期状態確認後にダメージテストを開始
    runDamageTest();
  } catch (error) {
    console.error('[TestArenaRoom] Error:', error);
  }
}

testArenaRoom();
