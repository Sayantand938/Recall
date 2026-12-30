import { v7 as uuidv7 } from 'uuid';

/** Generate a UUID v7 identifier. UUIDv7 embeds a 48-bit Unix epoch
 *  millisecond timestamp followed by random bits, so IDs are globally
 *  unique and sort roughly by creation time — ideal for sync-friendly
 *  primary keys across decks, notes, cards, and tags. */
export function createId(): string {
  return uuidv7();
}
