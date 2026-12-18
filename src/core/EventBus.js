import Phaser from 'phaser';

// Jedna współdzielona instancja; nazwy zdarzeń w docs/EVENTS.md.
export class EventBus extends Phaser.Events.EventEmitter {}

export const eventBus = new EventBus();
