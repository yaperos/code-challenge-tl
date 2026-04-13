// Kafka puede redeliverar mensajes — execute() debe tolerar duplicados sin efecto secundario.
export interface ISagaStep<TCommand> {
  execute(command: TCommand): Promise<void>;
}
