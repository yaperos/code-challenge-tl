import { v4 as uuidv4 } from 'uuid';

export class OutboxEvent {
  readonly id: string;
  readonly aggregateId: string;
  readonly topic: string;
  readonly payload: object;
  private _published: boolean;
  readonly createdAt: Date;

  private constructor(props: {
    id: string;
    aggregateId: string;
    topic: string;
    payload: object;
    published: boolean;
    createdAt: Date;
  }) {
    this.id = props.id;
    this.aggregateId = props.aggregateId;
    this.topic = props.topic;
    this.payload = props.payload;
    this._published = props.published;
    this.createdAt = props.createdAt;
  }

  get published(): boolean {
    return this._published;
  }

  static create(props: {
    aggregateId: string;
    topic: string;
    payload: object;
  }): OutboxEvent {
    return new OutboxEvent({
      id: uuidv4(),
      aggregateId: props.aggregateId,
      topic: props.topic,
      payload: props.payload,
      published: false,
      createdAt: new Date(),
    });
  }

  static reconstitute(props: {
    id: string;
    aggregateId: string;
    topic: string;
    payload: object;
    published: boolean;
    createdAt: Date;
  }): OutboxEvent {
    return new OutboxEvent(props);
  }

  markAsPublished(): void {
    this._published = true;
  }
}
