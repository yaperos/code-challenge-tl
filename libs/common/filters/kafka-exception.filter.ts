import { Catch, Logger } from '@nestjs/common';
import { BaseRpcExceptionFilter, RpcException } from '@nestjs/microservices';
import { Observable, throwError } from 'rxjs';

@Catch()
export class KafkaExceptionFilter extends BaseRpcExceptionFilter {
  private readonly logger = new Logger(KafkaExceptionFilter.name);

  catch(exception: unknown): Observable<never> {
    this.logger.error('Unhandled Kafka exception', exception);
    const rpcException =
      exception instanceof RpcException
        ? exception
        : new RpcException(String(exception));
    return throwError(() => rpcException);
  }
}
