export const CONSUMER_ACK_REPOSITORY_PORT = Symbol('ConsumerAckRepositoryPort');

export interface ConsumerAckRepositoryPort {
  exists(eventId: string, consumerName: string): Promise<boolean>;
  save(eventId: string, consumerName: string): Promise<void>;
}
