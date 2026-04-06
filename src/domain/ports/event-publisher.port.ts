export const EVENT_PUBLISHER_PORT = Symbol('EventPublisherPort');

export interface EventPublisherPort {
  publish(topic: string, key: string, payload: object): Promise<void>;
}
