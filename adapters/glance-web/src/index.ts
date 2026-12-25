import type { Glance, GlanceSurface } from "@spatial-framework/glance";

/**
 * ふつうのHTMLで表示する。方向キーと決定だけの機器でも動くよう、操作は標準のbuttonに任せ、
 * 選択の移動はブラウザに任せる。
 */
export class WebGlance implements GlanceSurface {
  readonly name = "glance-web";
  readonly display = true;
  readonly speech = "speechSynthesis" in globalThis;
  readonly #title = document.createElement("h1");
  readonly #detail = document.createElement("p");
  readonly #actions = document.createElement("div");
  #onAction: (id: string) => void = () => {};

  constructor(root: HTMLElement) {
    root.append(this.#title, this.#detail, this.#actions);
  }

  connect(onAction: (id: string) => void): void {
    this.#onAction = onAction;
  }

  render({ title, detail = "", actions = [] }: Glance): void {
    this.#title.textContent = title;
    this.#detail.textContent = detail;
    const old = new Map([...this.#actions.children].map((b) => [(b as HTMLElement).dataset.id, b]));
    actions.forEach(({ id, label, disabled = false }, index) => {
      const button = old.get(id) ?? this.#button(id);
      old.delete(id);
      if (button.textContent !== label) button.textContent = label;
      // disabled属性にすると選択が外れる。押しても無視するのはGlanceViewの役目
      button.setAttribute("aria-disabled", String(disabled));
      // 置き直すと選択が外れるので、位置が変わる時だけ動かす
      const here = this.#actions.children[index];
      if (here !== button) this.#actions.insertBefore(button, here ?? null);
    });
    for (const button of old.values()) button.remove();
    // 決定ボタンだけの機器でも操作できるように、選択がなければ先頭を選ぶ
    if (document.activeElement === document.body) {
      (this.#actions.firstElementChild as HTMLElement | null)?.focus();
    }
  }

  speak(text: string): void {
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = document.documentElement.lang;
    speechSynthesis.speak(utterance);
  }

  #button(id: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = id;
    button.addEventListener("click", () => this.#onAction(id));
    return button;
  }
}
