import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

@Injectable()
export class ProcessedEventsRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Verifica si ya procesamos este evento en este consumer group.
   * Usa INSERT ... ON CONFLICT para garantizar atomicidad.
   * Retorna true si ya estaba procesado (duplicado).
   */
  async checkAndMark(
    eventId: string,
    consumerGroup: string,
    manager?: EntityManager,
  ): Promise<boolean> {
    const mgr = manager ?? this.dataSource.manager;
    const result = await mgr.query<{ rowcount: string }[]>(
      `INSERT INTO processed_events (event_id, consumer_group)
       VALUES ($1, $2)
       ON CONFLICT (event_id, consumer_group) DO NOTHING`,
      [eventId, consumerGroup],
    );
    // Si no se insertó ninguna fila → ya existía → duplicado
    // result[1] es el rowCount en node-postgres
    const rowCount = (result as unknown as { rowCount?: number })?.rowCount ?? 1;
    return rowCount === 0;
  }

  async mark(
    eventId: string,
    consumerGroup: string,
    manager: EntityManager,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO processed_events (event_id, consumer_group)
       VALUES ($1, $2)
       ON CONFLICT (event_id, consumer_group) DO NOTHING`,
      [eventId, consumerGroup],
    );
  }
}
