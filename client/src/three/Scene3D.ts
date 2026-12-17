import * as THREE from 'three';
import { ArenaClient, OtherPlayer } from '../network/ArenaClient';

export class Scene3D {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private player!: THREE.Mesh;
  private animationId?: number;
  private keys: { w: boolean; a: boolean; s: boolean; d: boolean } = { w: false, a: false, s: false, d: false };
  private moveSpeed = 5;
  private rotationSpeed = 5;
  private lastTime = 0;
  private cameraOffset = new THREE.Vector3(0, 10, 8);
  private mousePosition = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private targetRotation = 0;
  private playerRadius = 0.4;
  private obstacleSeed = 0x5EED;
  private arenaClient: ArenaClient | null = null;
  private otherPlayers: Map<string, THREE.Mesh> = new Map();
  private spawnPoints: { red: Array<{ x: number; y: number; z: number }>; blue: Array<{ x: number; y: number; z: number }> } = {
    red: [],
    blue: []
  };
  private walls: Array<{
    mesh: THREE.Mesh;
    box: THREE.Box3;
    collidable: boolean;
  }> = [];

  constructor(container: HTMLElement, arenaClient?: ArenaClient) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111111);

    this.camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 1000);
    this.camera.position.set(0, 10, 8);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(this.renderer.domElement);

    this.arenaClient = arenaClient ?? null;

    this.addLights();
    this.addFloor();
    this.addWalls();
    this.generateSpawnPoints();
    this.addObstacles();
    this.addPlayer(this.spawnPoints.red[0] ?? { x: 0, y: 1, z: 0 });
    this.setupInput();
    this.animate();
    this.handleResize();

    if (this.arenaClient) {
      this.arenaClient.onStateChange((players) => {
        this.updateOtherPlayers(players);
      });
    }
  }

  private addLights(): void {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(5, 10, 5);
    this.scene.add(directionalLight);
  }

  private addFloor(): void {
    const geometry = new THREE.PlaneGeometry(90, 90);
    const material = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const floor = new THREE.Mesh(geometry, material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    this.scene.add(floor);
  }

  private addWalls(): void {
    const wallSize = 90;

    const createWall = (
      geometry: THREE.BoxGeometry,
      position: THREE.Vector3,
      opacity: number
    ) => {
      const material = new THREE.MeshStandardMaterial({
        color: 0x555555,
        transparent: opacity < 1.0,
        depthWrite: opacity >= 1.0,
        opacity: opacity
      });
      const wall = new THREE.Mesh(geometry, material);
      wall.position.copy(position);
      this.scene.add(wall);

      const box = new THREE.Box3().setFromObject(wall);
      this.walls.push({ mesh: wall, box, collidable: true });
    };

    createWall(new THREE.BoxGeometry(wallSize, 4, 0.5), new THREE.Vector3(0, 2, -45), 1.0);
    createWall(new THREE.BoxGeometry(wallSize, 4, 0.5), new THREE.Vector3(0, 2, 45), 0.35);
    createWall(new THREE.BoxGeometry(0.5, 4, wallSize), new THREE.Vector3(-45, 2, 0), 1.0);
    createWall(new THREE.BoxGeometry(0.5, 4, wallSize), new THREE.Vector3(45, 2, 0), 1.0);
  }

  private generateSpawnPoints(): void {
    const mapHalf = 45;
    const centerMinDistance = 20;
    const centerMaxDistance = 30;
    const minAllyDistance = 3;
    const minEnemyDistance = 20;
    const wallSafeMargin = 5;
    const maxAttempts = 400;
    const perTeamMax = 4;

    let seed = this.obstacleSeed + 1;
    const random = (): number => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
      t = Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const randInt = (min: number, max: number): number => {
      return Math.floor(random() * (max - min + 1)) + min;
    };

    const randFloat = (min: number, max: number): number => {
      return min + random() * (max - min);
    };

    // 対角線の向きをシードで決定（0: 左下-右上, 1: 左上-右下）
    const diagonalType = randInt(0, 1);

    const teamAreas: { red: { minX: number; maxX: number; minZ: number; maxZ: number }; blue: { minX: number; maxX: number; minZ: number; maxZ: number } } =
      diagonalType === 0
        ? {
            red: { minX: -mapHalf + wallSafeMargin, maxX: -centerMinDistance, minZ: -mapHalf + wallSafeMargin, maxZ: -centerMinDistance },
            blue: { minX: centerMinDistance, maxX: mapHalf - wallSafeMargin, minZ: centerMinDistance, maxZ: mapHalf - wallSafeMargin }
          }
        : {
            red: { minX: -mapHalf + wallSafeMargin, maxX: -centerMinDistance, minZ: centerMinDistance, maxZ: mapHalf - wallSafeMargin },
            blue: { minX: centerMinDistance, maxX: mapHalf - wallSafeMargin, minZ: -mapHalf + wallSafeMargin, maxZ: -centerMinDistance }
          };

    const generateTeamSpawns = (
      team: 'red' | 'blue',
      area: { minX: number; maxX: number; minZ: number; maxZ: number },
      enemySpawns: Array<{ x: number; y: number; z: number }>
    ): Array<{ x: number; y: number; z: number }> => {
      const spawns: Array<{ x: number; y: number; z: number }> = [];

      for (let i = 0; i < perTeamMax; i++) {
        let placed = false;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const x = randFloat(area.minX, area.maxX);
          const z = randFloat(area.minZ, area.maxZ);
          const y = 1;

          // 中央からの距離チェック（20未満は除外）
          const distToCenter = Math.sqrt(x * x + z * z);
          if (distToCenter < centerMinDistance) continue;

          // 敵チームスポーンとの距離チェック
          let tooCloseToEnemy = false;
          for (const enemy of enemySpawns) {
            const dist = Math.sqrt((x - enemy.x) ** 2 + (z - enemy.z) ** 2);
            if (dist < minEnemyDistance) {
              tooCloseToEnemy = true;
              break;
            }
          }
          if (tooCloseToEnemy) continue;

          // 味方スポーンとの距離チェック（重ならない、近づきすぎない）
          let tooCloseToAlly = false;
          for (const ally of spawns) {
            const dist = Math.sqrt((x - ally.x) ** 2 + (z - ally.z) ** 2);
            if (dist < minAllyDistance) {
              tooCloseToAlly = true;
              break;
            }
          }
          if (tooCloseToAlly) continue;

          // 障害物・外周壁との重なりチェック
          const testBox = new THREE.Box3(
            new THREE.Vector3(x - 0.4, 0, z - 0.4),
            new THREE.Vector3(x + 0.4, 2, z + 0.4)
          );
          let overlapsObstacle = false;
          for (const wall of this.walls) {
            if (testBox.intersectsBox(wall.box)) {
              overlapsObstacle = true;
              break;
            }
          }
          if (overlapsObstacle) continue;

          spawns.push({ x, y, z });
          placed = true;
          break;
        }

        if (!placed) {
          break;
        }
      }

      return spawns;
    };

    // 先に一方のチームを配置し、もう一方は敵位置を考慮して配置
    this.spawnPoints.red = generateTeamSpawns('red', teamAreas.red, []);
    this.spawnPoints.blue = generateTeamSpawns('blue', teamAreas.blue, this.spawnPoints.red);

    // デバッグ出力（ゲーム画面に影響しないコンソールログのみ）
    console.log('[CapsuleArena] Spawn points generated:', {
      seed: this.obstacleSeed,
      diagonalType,
      red: this.spawnPoints.red,
      blue: this.spawnPoints.blue
    });
  }

  private addObstacles(): void {
    const mapHalf = 45;
    const minObstacles = 40;
    const maxObstacles = 50;
    const wallSafeMargin = 3;
    const spawnSafeRadius = 8;

    // シードベースの簡易乱数生成器 (mulberry32)
    let seed = this.obstacleSeed;
    const random = (): number => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
      t = Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const randInt = (min: number, max: number): number => {
      return Math.floor(random() * (max - min + 1)) + min;
    };

    const createSmallObstacle = (position: THREE.Vector3): boolean => {
      const material = new THREE.MeshStandardMaterial({
        color: 0x888888,
        transparent: false,
        depthWrite: true,
        opacity: 1.0
      });
      const obstacle = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), material);
      obstacle.position.copy(position);
      this.scene.add(obstacle);

      const box = new THREE.Box3().setFromObject(obstacle);

      for (const wall of this.walls) {
        if (box.intersectsBox(wall.box)) return false;
      }

      this.walls.push({ mesh: obstacle, box, collidable: true });
      return true;
    };

    const createLargeObstacle = (position: THREE.Vector3): boolean => {
      const material = new THREE.MeshStandardMaterial({
        color: 0x777777,
        transparent: false,
        depthWrite: true,
        opacity: 1.0
      });
      const obstacle = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 6), material);
      obstacle.position.copy(position);
      this.scene.add(obstacle);

      const box = new THREE.Box3().setFromObject(obstacle);

      for (const wall of this.walls) {
        if (box.intersectsBox(wall.box)) return false;
      }

      this.walls.push({ mesh: obstacle, box, collidable: true });
      return true;
    };

    const createMediumObstacle = (position: THREE.Vector3): boolean => {
      const material = new THREE.MeshStandardMaterial({
        color: 0x777777,
        transparent: false,
        depthWrite: true,
        opacity: 1.0
      });
      const obstacle = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 4), material);
      obstacle.position.copy(position);
      this.scene.add(obstacle);

      const box = new THREE.Box3().setFromObject(obstacle);

      for (const wall of this.walls) {
        if (box.intersectsBox(wall.box)) return false;
      }

      this.walls.push({ mesh: obstacle, box, collidable: true });
      return true;
    };

    const createLShapedObstacle = (posA: THREE.Vector3, posB: THREE.Vector3): boolean => {
      const material = new THREE.MeshStandardMaterial({
        color: 0x777777,
        transparent: false,
        depthWrite: true,
        opacity: 1.0
      });

      const obstacleA = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4), material);
      obstacleA.position.copy(posA);
      this.scene.add(obstacleA);
      const boxA = new THREE.Box3().setFromObject(obstacleA);

      const obstacleB = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 2), material);
      obstacleB.position.copy(posB);
      this.scene.add(obstacleB);
      const boxB = new THREE.Box3().setFromObject(obstacleB);

      for (const wall of this.walls) {
        if (boxA.intersectsBox(wall.box) || boxB.intersectsBox(wall.box)) return false;
      }

      this.walls.push({ mesh: obstacleA, box: boxA, collidable: true });
      this.walls.push({ mesh: obstacleB, box: boxB, collidable: true });
      return true;
    };

    const applyOffset = (x: number, z: number): THREE.Vector3 => {
      const offsetX = (random() - 0.5) * 6;
      const offsetZ = (random() - 0.5) * 6;
      return new THREE.Vector3(x + offsetX, 1.5, z + offsetZ);
    };

    const isTooCloseToSpawn = (x: number, z: number): boolean => {
      const allSpawns = [...this.spawnPoints.red, ...this.spawnPoints.blue];
      for (const spawn of allSpawns) {
        const dist = Math.sqrt((x - spawn.x) ** 2 + (z - spawn.z) ** 2);
        if (dist < spawnSafeRadius) return true;
      }
      return false;
    };

    const layout: Array<{
      type: 'large' | 'medium' | 'small' | 'lshape';
      x: number;
      z: number;
      z2?: number;
    }> = [
      { type: 'large', x: 0, z: 0 },
      { type: 'medium', x: 0, z: 15 },
      { type: 'medium', x: 0, z: -15 },
      { type: 'medium', x: 15, z: 0 },
      { type: 'medium', x: -15, z: 0 },
      { type: 'large', x: 22, z: 22 },
      { type: 'large', x: -22, z: 22 },
      { type: 'large', x: 22, z: -22 },
      { type: 'large', x: -22, z: -22 },
      { type: 'medium', x: 0, z: 34 },
      { type: 'medium', x: 0, z: -34 },
      { type: 'medium', x: 34, z: 0 },
      { type: 'medium', x: -34, z: 0 },
      { type: 'large', x: 34, z: 34 },
      { type: 'large', x: -34, z: 34 },
      { type: 'large', x: 34, z: -34 },
      { type: 'large', x: -34, z: -34 },
      { type: 'lshape', x: 12, z: 12, z2: 8 },
      { type: 'lshape', x: -12, z: 12, z2: 8 },
      { type: 'lshape', x: 12, z: -12, z2: -8 },
      { type: 'lshape', x: -12, z: -12, z2: -8 },
      { type: 'lshape', x: 28, z: 28, z2: 24 },
      { type: 'lshape', x: -28, z: 28, z2: 24 },
      { type: 'lshape', x: 28, z: -28, z2: -24 },
      { type: 'lshape', x: -28, z: -28, z2: -24 },
      { type: 'medium', x: 0, z: 25 },
      { type: 'medium', x: 0, z: -25 },
      { type: 'medium', x: 25, z: 0 },
      { type: 'medium', x: -25, z: 0 },
      { type: 'medium', x: 40, z: 10 },
      { type: 'medium', x: 40, z: -10 },
      { type: 'medium', x: -40, z: 10 },
      { type: 'medium', x: -40, z: -10 },
      { type: 'medium', x: 10, z: 40 },
      { type: 'medium', x: -10, z: 40 },
      { type: 'medium', x: 10, z: -40 },
      { type: 'medium', x: -10, z: -40 },
    ];

    for (const item of layout) {
      const pos = applyOffset(item.x, item.z);

      if (isTooCloseToSpawn(pos.x, pos.z)) continue;

      if (item.type === 'large') {
        createLargeObstacle(pos);
      } else if (item.type === 'medium') {
        createMediumObstacle(pos);
      } else if (item.type === 'lshape') {
        const pos2 = applyOffset(item.x, item.z2 !== undefined ? item.z2 : item.z);
        if (!isTooCloseToSpawn(pos2.x, pos2.z)) {
          createLShapedObstacle(pos, pos2);
        }
      }
    }

    const targetCount = randInt(minObstacles, maxObstacles);

    const cellCount = 10;
    const cellSize = (mapHalf * 2) / cellCount;
    const candidates: THREE.Vector3[] = [];
    const gridMin = -mapHalf + wallSafeMargin;
    const gridMax = mapHalf - wallSafeMargin;

    for (let cx = 0; cx < cellCount; cx++) {
      for (let cz = 0; cz < cellCount; cz++) {
        const cellMinX = -mapHalf + cx * cellSize + wallSafeMargin;
        const cellMaxX = -mapHalf + (cx + 1) * cellSize - wallSafeMargin;
        const cellMinZ = -mapHalf + cz * cellSize + wallSafeMargin;
        const cellMaxZ = -mapHalf + (cz + 1) * cellSize - wallSafeMargin;

        if (cellMinX >= cellMaxX || cellMinZ >= cellMaxZ) continue;

        const attempts = 30;
        for (let a = 0; a < attempts; a++) {
          const x = cellMinX + random() * (cellMaxX - cellMinX);
          const z = cellMinZ + random() * (cellMaxZ - cellMinZ);
          candidates.push(new THREE.Vector3(x, 1.5, z));
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    for (const candidate of candidates) {
      const obstacleCount = this.walls.length - 4;
      if (obstacleCount >= targetCount) break;

      if (isTooCloseToSpawn(candidate.x, candidate.z)) continue;

      const box = new THREE.Box3(
        new THREE.Vector3(candidate.x - 1, 0, candidate.z - 1),
        new THREE.Vector3(candidate.x + 1, 3, candidate.z + 1)
      );

      let overlaps = false;
      for (const wall of this.walls) {
        if (box.intersectsBox(wall.box)) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps) {
        createSmallObstacle(candidate);
      }
    }
  }

  private addPlayer(spawnPos: { x: number; y: number; z: number }): void {
    const geometry = new THREE.CapsuleGeometry(0.4, 1, 4, 8);
    const material = new THREE.MeshStandardMaterial({ color: 0x00ff88 });
    this.player = new THREE.Mesh(geometry, material);
    this.player.position.set(spawnPos.x, spawnPos.y, spawnPos.z);
    this.scene.add(this.player);
  }

  private handleResize(): void {
    window.addEventListener('resize', () => {
      const container = this.renderer.domElement.parentElement as HTMLElement;
      const width = container.clientWidth;
      const height = container.clientHeight;

      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();

      this.renderer.setSize(width, height);
    });
  }

  private setupInput(): void {
    const onKeyDown = (event: KeyboardEvent) => {
      switch (event.code) {
        case 'KeyW':
          this.keys.w = true;
          break;
        case 'KeyA':
          this.keys.a = true;
          break;
        case 'KeyS':
          this.keys.s = true;
          break;
        case 'KeyD':
          this.keys.d = true;
          break;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      switch (event.code) {
        case 'KeyW':
          this.keys.w = false;
          break;
        case 'KeyA':
          this.keys.a = false;
          break;
        case 'KeyS':
          this.keys.s = false;
          break;
        case 'KeyD':
          this.keys.d = false;
          break;
      }
    };

    const onBlur = () => {
      this.keys.w = false;
      this.keys.a = false;
      this.keys.s = false;
      this.keys.d = false;
    };

    const onMouseMove = (event: MouseEvent) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.mousePosition.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousemove', onMouseMove);

    const self = this as unknown as {
      _onKeyDown?: typeof onKeyDown;
      _onKeyUp?: typeof onKeyUp;
      _onBlur?: typeof onBlur;
      _onMouseMove?: typeof onMouseMove;
    };
    self._onKeyDown = onKeyDown;
    self._onKeyUp = onKeyUp;
    self._onBlur = onBlur;
    self._onMouseMove = onMouseMove;
  }

  private animate(): void {
    this.animationId = requestAnimationFrame(() => this.animate());

    const now = performance.now();
    const deltaTime = (now - this.lastTime) / 1000;
    this.lastTime = now;

    this.handleMovement(deltaTime);
    this.handleCameraFollow(deltaTime);
    this.camera.lookAt(this.player.position);
    this.handleMouseAim();
    this.handlePlayerRotation(deltaTime);

    // サーバーに位置・向きを送信（最大20Hz）
    if (this.arenaClient && this.arenaClient.isConnected()) {
      this.arenaClient.sendPosition(
        this.player.position.x,
        this.player.position.z,
        this.player.rotation.y
      );
    }

    this.renderer.render(this.scene, this.camera);
  }

  private handleMouseAim(): void {
    this.raycaster.setFromCamera(this.mousePosition, this.camera);

    const target = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, target)) {
      return;
    }

    const direction = new THREE.Vector3().subVectors(target, this.player.position);
    direction.y = 0;

    if (direction.lengthSq() > 0.0001) {
      this.targetRotation = Math.atan2(direction.x, direction.z);
    }
  }

  private handlePlayerRotation(deltaTime: number): void {
    let angleDiff = this.targetRotation - this.player.rotation.y;

    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const rotationStep = this.rotationSpeed * deltaTime;
    if (Math.abs(angleDiff) > rotationStep) {
      this.player.rotation.y += Math.sign(angleDiff) * rotationStep;
    } else {
      this.player.rotation.y += angleDiff;
    }
  }

  private handleMovement(deltaTime: number): void {
    const direction = new THREE.Vector3(0, 0, 0);

    if (this.keys.w) direction.z -= 1;
    if (this.keys.s) direction.z += 1;
    if (this.keys.a) direction.x -= 1;
    if (this.keys.d) direction.x += 1;

    if (direction.length() === 0) {
      return;
    }

    direction.normalize();
    const move = direction.clone().multiplyScalar(this.moveSpeed * deltaTime);

    const currentPos = this.player.position;
    const originalX = currentPos.x;
    const originalZ = currentPos.z;

    // 優先順位1: X・Z両方を移動する候補（元の入力方向）
    const candidateOriginal = new THREE.Vector3(
      originalX + move.x, currentPos.y, originalZ + move.z
    );
    if (!this.checkCollision(candidateOriginal)) {
      this.player.position.x = candidateOriginal.x;
      this.player.position.z = candidateOriginal.z;
      return;
    }

    // 優先順位2: X軸のみの移動候補（元の座標から判定）
    const candidateX = new THREE.Vector3(
      originalX + move.x, currentPos.y, originalZ
    );
    const xSafe = !this.checkCollision(candidateX);

    // 優先順位3: Z軸のみの移動候補（元の座標から判定）
    const candidateZ = new THREE.Vector3(
      originalX, currentPos.y, originalZ + move.z
    );
    const zSafe = !this.checkCollision(candidateZ);

    const newX = xSafe ? candidateX.x : originalX;
    const newZ = zSafe ? candidateZ.z : originalZ;

    // 両軸が移動する場合、合成後の最終位置を必ず衝突判定する
    if (xSafe && zSafe) {
      const candidateFinal = new THREE.Vector3(newX, currentPos.y, newZ);
      if (!this.checkCollision(candidateFinal)) {
        this.player.position.x = newX;
        this.player.position.z = newZ;
      } else {
        // 合成後が衝突する場合、X軸のみを適用（Z軸は適用しない）
        this.player.position.x = newX;
      }
    } else if (xSafe) {
      this.player.position.x = newX;
    } else if (zSafe) {
      this.player.position.z = newZ;
    }
    // 両方unsafeの場合は移動しない
  }

  private checkCollision(position: THREE.Vector3): boolean {
    const playerBox = new THREE.Box3(
      new THREE.Vector3(position.x - this.playerRadius, 0, position.z - this.playerRadius),
      new THREE.Vector3(position.x + this.playerRadius, 2, position.z + this.playerRadius)
    );

    return this.walls.some((wall) => wall.collidable && playerBox.intersectsBox(wall.box));
  }

  private handleCameraFollow(deltaTime: number): void {
    const targetPosition = this.player.position.clone().add(this.cameraOffset);
    const lerpFactor = 1 - Math.pow(1 - 0.1, deltaTime * 60);
    this.camera.position.lerp(targetPosition, lerpFactor);
  }

  private updateOtherPlayers(players: Map<string, OtherPlayer>): void {
    // 退出したプレイヤーのメッシュを削除
    for (const [sessionId, mesh] of this.otherPlayers) {
      if (!players.has(sessionId)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) {
          material.forEach(m => m.dispose());
        } else {
          material.dispose();
        }
        this.otherPlayers.delete(sessionId);
      }
    }

    // 残存プレイヤーの位置・向きを更新、新規プレイヤーはメッシュを作成
    for (const [sessionId, playerData] of players) {
      let mesh = this.otherPlayers.get(sessionId);
      if (!mesh) {
        const geometry = new THREE.CapsuleGeometry(0.4, 1, 4, 8);
        const material = new THREE.MeshStandardMaterial({ color: 0x0088ff });
        mesh = new THREE.Mesh(geometry, material);
        this.scene.add(mesh);
        this.otherPlayers.set(sessionId, mesh);
      }

      mesh.position.set(playerData.x, 1, playerData.z);
      mesh.rotation.y = playerData.rotationY;
    }
  }

  public dispose(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }

    const self = this as unknown as {
      _onKeyDown?: (event: KeyboardEvent) => void;
      _onKeyUp?: (event: KeyboardEvent) => void;
      _onBlur?: () => void;
      _onMouseMove?: (event: MouseEvent) => void;
    };
    if (self._onKeyDown) window.removeEventListener('keydown', self._onKeyDown);
    if (self._onKeyUp) window.removeEventListener('keyup', self._onKeyUp);
    if (self._onBlur) window.removeEventListener('blur', self._onBlur);
    if (self._onMouseMove) window.removeEventListener('mousemove', self._onMouseMove);

    // 他プレイヤーメッシュをクリーンアップ
    for (const [, mesh] of this.otherPlayers) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) {
        material.forEach(m => m.dispose());
      } else {
        material.dispose();
      }
    }
    this.otherPlayers.clear();

    window.removeEventListener('resize', () => {});
    this.renderer.dispose();
  }
}
