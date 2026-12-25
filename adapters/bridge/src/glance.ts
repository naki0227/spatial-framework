import type { Glance, GlanceSurface } from "@spatial-framework/glance";

/** 表示はネイティブに任せ、内容をJSON文字列で渡す。 */
export class BridgeGlance implements GlanceSurface {
  readonly name = "bridge";
  readonly display = true;
  readonly speech = false;
  /** ネイティブで押されたボタンのidを渡す */
  press: (id: string) => void = () => {};
  readonly #post: (json: string) => void;

  constructor(post: (json: string) => void) {
    this.#post = post;
  }

  connect(onAction: (id: string) => void): void {
    this.press = onAction;
  }

  render(glance: Glance): void {
    this.#post(JSON.stringify(glance));
  }

  speak(): void {}
}
