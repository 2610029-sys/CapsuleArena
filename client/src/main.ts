import './style.css';
import { Scene3D } from './three/Scene3D';

const container = document.getElementById('app');
if (container) {
  new Scene3D(container);
}

console.log('Capsule Arena client initialized');
