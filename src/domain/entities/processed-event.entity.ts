@Entity('processed_events')
@Index(['eventId', 'consumerName'], { unique: true }) // Clave única para evitar duplicados
export class ProcessedEvent {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  eventId: string;

  @Column()
  consumerName: string;

  @CreateDateColumn()
  createdAt: Date;
}