export interface GlanceAction {
  readonly id: string;
  readonly label: string;
  /** 今は押せない。並びが変わらないよう、消さずに残す */
  readonly disabled?: boolean;
}

/** 一目で読める内容。空間には置けない表示や、音声だけの機器でも成り立つものに限る。 */
export interface Glance {
  readonly title: string;
  readonly detail?: string;
  /** 読み上げる文。変わった時だけ読む。省略時、表示のない機器ではtitleを読む */
  readonly say?: string;
  readonly actions?: readonly GlanceAction[];
}

/** 2D表示や音声の機器が実装する面。位置・姿勢・物体は扱わない。 */
export interface GlanceSurface {
  readonly name: string;
  readonly display: boolean;
  readonly speech: boolean;
  /** 表示がある時だけ呼ばれる。選択中の項目は、同じidが残る限り保つ */
  render(glance: Glance): void;
  /** 音声がある時だけ呼ばれる。前の文が残っていれば止めて読む */
  speak(text: string): void;
  connect(onAction: (id: string) => void): void;
}

/** 機器の違いと、同じ内容の繰り返しを吸収する。 */
export class GlanceView {
  readonly #surface: GlanceSurface;
  #shown = "";
  #said: string | undefined;
  #actions: readonly GlanceAction[] = [];

  constructor(surface: GlanceSurface, onAction: (id: string) => void) {
    if (!surface.display && !surface.speech) {
      throw new Error(`${surface.name} has neither a display nor speech`);
    }
    this.#surface = surface;
    // 表示が替わった直後に届いた、前の画面の操作や、押せないボタンの操作は捨てる
    surface.connect((id) => {
      if (this.#actions.some((action) => action.id === id && !action.disabled)) onAction(id);
    });
  }

  show(glance: Glance): void {
    this.#actions = glance.actions ?? [];
    const { display, speech } = this.#surface;
    const content = JSON.stringify([glance.title, glance.detail, this.#actions]);
    if (display && content !== this.#shown) this.#surface.render(glance);
    this.#shown = content;
    const say = glance.say ?? (display ? undefined : glance.title);
    if (speech && say && say !== this.#said) this.#surface.speak(say);
    this.#said = say;
  }
}
