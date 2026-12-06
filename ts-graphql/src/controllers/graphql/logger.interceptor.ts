/**
 * Method interceptor that logs resolver calls.
 *
 * `createMethodInterceptor(LogOutput, LoggerInterceptor, {value})` registers the
 * decorator with the injector and stores `LoggerInterceptor` plus the decorator
 * arguments as method metadata. The injector builds one interceptor instance per
 * decorated method, which is why the `@Inject() logger` resolves normally and why
 * the label given to `LogOutput(...)` arrives as `method.decoratorArgs`, not as a
 * parameter of `invoke`.
 *
 * `method.invoke()` runs the original method; the result is only inspected, never
 * replaced, so the resolver sees no difference.
 */

import {createMethodInterceptor, Inject, Injectable, Interceptor, Logger, Method} from "@typeix/resty";

@Injectable()
class LoggerInterceptor implements Interceptor {
  @Inject() private logger: Logger;

  async invoke(method: Method): Promise<any> {
    let result = await method.invoke();
    this.logger.debug([
      `Injected arguments: ${this.prettyPrint(method.methodArgs)}`,
      `Result ${this.prettyPrint(result)}`,
      `With decorator args: ${this.prettyPrint(method.decoratorArgs)}`
    ].join("\n"));
    return result;
  }

  private prettyPrint(value: any): string {
    return JSON.stringify(value, null, " ");
  }
}


export function LogOutput(value) {
  return createMethodInterceptor(LogOutput, LoggerInterceptor, {value});
}
