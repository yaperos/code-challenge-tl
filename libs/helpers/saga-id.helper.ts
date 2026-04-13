import { v4 as uuidv4 } from 'uuid';

export function generateSagaId(): string {
  return uuidv4();
}
