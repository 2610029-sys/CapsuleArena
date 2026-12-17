import { Schema, type } from '@colyseus/schema';
import { MapSchema } from '@colyseus/schema';
import { PlayerState } from './PlayerState';

export class RoomState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}
