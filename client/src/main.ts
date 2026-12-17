import './style.css';
import { Scene3D } from './three/Scene3D';
import { ArenaClient } from './network/ArenaClient';

const container = document.getElementById('app');
if (container) {
  const arenaClient = new ArenaClient();

  arenaClient.connect().then(() => {
    new Scene3D(container, arenaClient);
  }).catch((error) => {
    console.error('Failed to connect to server:', error);
    // サーバー接続に失敗してもローカルプレイは継続
    new Scene3D(container);
  });
}
