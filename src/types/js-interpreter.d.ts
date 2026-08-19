/** Minimal typings for the untyped `js-interpreter` package. */
declare module 'js-interpreter' {
  type NativeFn = (...args: never[]) => unknown;

  export default class Interpreter {
    constructor(
      code: string,
      initFunc?: (interpreter: Interpreter, globalObject: object) => void,
    );
    setProperty(obj: object, name: string, value: unknown): void;
    createNativeFunction(fn: NativeFn): unknown;
    createAsyncFunction(fn: NativeFn): unknown;
    step(): boolean;
    run(): boolean;
  }
}
