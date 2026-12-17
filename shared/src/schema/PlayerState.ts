import { Schema, type } from '@colyseus/schema';

export class PlayerState extends Schema {
  @type('string') sessionId = '';
  @type('number') x = 0;
  @type('number') z = 0;
  @type('number') rotationY = 0;
  @type('number') hp = 100;
  @type('number') maxHp = 100;
  @type('boolean') isDead = false;
  @type('number') team = 0;
}
