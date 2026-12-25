import type {
  CapabilityKey,
  CapabilityState,
  Command,
  GrabStrategy,
  HostEvent,
  PlatformAdapter,
  PresentationKind,
} from "@spatial-framework/core";

export { BridgeGlance } from "./glance.ts";

/** JSからネイティブへ */
export type ToNative =
  | { readonly type: "apply"; readonly commands: readonly Command[] }
  | { readonly type: "capability"; readonly call: number; readonly key: CapabilityKey }
  | {
      readonly type: "open";
      readonly call: number;
      readonly id: string;
      readonly kind: PresentationKind;
    }
  | { readonly type: "close"; readonly call: number; readonly id: string };

/** ネイティブからJSへ */
export type ToScript =
  | { readonly type: "events"; readonly events: readonly HostEvent[] }
  | { readonly type: "reply"; readonly call: number; readonly value?: unknown }
  | { readonly type: "failed"; readonly call: number; readonly reason: string };

/** ネイティブが起動時に渡す、変わらない情報 */
export interface NativeInfo {
  readonly name: string;
  readonly strategies: Readonly<Record<PresentationKind, readonly GrabStrategy[]>>;
}

interface Waiting {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

/** Kotlin / Swiftで書いたアダプターを、JSON文字列の往復だけで使う。JSエンジンの種類には依存しない。 */
export class BridgeAdapter implements PlatformAdapter {
  readonly name: string;
  readonly #info: NativeInfo;
  readonly #post: (json: string) => void;
  readonly #waiting = new Map<number, Waiting>();
  #sink: (events: readonly HostEvent[]) => void = () => {};
  #calls = 0;

  constructor(info: NativeInfo, post: (json: string) => void) {
    this.name = info.name;
    this.#info = info;
    this.#post = post;
  }

  /** ネイティブから届いた文字列を渡す */
  receive(json: string): void {
    const message: ToScript = JSON.parse(json);
    if (message.type === "events") {
      this.#sink(message.events);
      return;
    }
    const waiting = this.#waiting.get(message.call);
    this.#waiting.delete(message.call);
    if (message.type === "failed") waiting?.reject(new Error(message.reason));
    else waiting?.resolve(message.value);
  }

  connect(sink: (events: readonly HostEvent[]) => void): void {
    this.#sink = sink;
  }
  grabStrategies(kind: PresentationKind): readonly GrabStrategy[] {
    return this.#info.strategies[kind];
  }
  apply(commands: readonly Command[]): void {
    this.#send({ type: "apply", commands });
  }
  async capability(key: CapabilityKey): Promise<CapabilityState> {
    return (await this.#call((call) => ({ type: "capability", call, key }))) as CapabilityState;
  }
  async open(id: string, kind: PresentationKind): Promise<void> {
    await this.#call((call) => ({ type: "open", call, id, kind }));
  }
  async close(id: string): Promise<void> {
    await this.#call((call) => ({ type: "close", call, id }));
  }
  /** 実体はネイティブ側にあり、JSからは触れない。Kotlin / Swiftの同名の入口を使う。 */
  native(_id: string): undefined {
    return undefined;
  }

  #send(message: ToNative): void {
    this.#post(JSON.stringify(message));
  }
  #call(build: (call: number) => ToNative): Promise<unknown> {
    const call = this.#calls++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(call, { resolve, reject });
      this.#send(build(call));
    });
  }
}
