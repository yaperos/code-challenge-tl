// No todos los pasos son reversibles — forzar compensate() en todos rompería FX y Receipt.
export interface ICompensable<TCommand> {
  compensate(command: TCommand): Promise<void>;
}
