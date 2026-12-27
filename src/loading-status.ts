import { t, graphCounts, isChinese } from "./i18n";
type Phase = "checking" | "layout" | "display";

export function loadingMessage(phase: Phase, seconds: number) {
  const elapsed = Math.max(0, Math.floor(seconds));
  const titles = {
    checking: t("Checking the layout cache"),
    layout: t("Calculating the graph layout"),
    display: t("Starting the graph"),
  };
  const hints = {
    checking: t("Checking every node, link and engine version. Atlas reuses the last layout only if everything matches."),
    layout: seconds >= 15
      ? t("Large graphs need several passes to place every node. Reloading starts the calculation over.")
      : t("Atlas is placing all nodes and spacing them using your links. Thousands of nodes can take tens of seconds."),
    display: t("The layout is ready. Starting the physics engine and drawing the first frame."),
  };
  return {
    title: titles[phase],
    elapsed: isChinese() ? `已等待 ${elapsed} 秒` : `${elapsed}s elapsed`,
    hint: seconds >= 60
      ? t("Still waiting for the graph. Keep waiting or select Reload to start over.")
      : hints[phase],
  };
}

/** Host-owned UI, outside the element managed by Solid/Atlas. */
export class LoadingStatus {
  private panel: HTMLElement;
  private title: HTMLElement;
  private counts: HTMLElement;
  private elapsed: HTMLElement;
  private hint: HTMLElement;
  private window: Window;
  private timer?: number;
  private started = 0;
  private phase: Phase = "layout";
  private lastHint = "";
  constructor(private frame: HTMLElement, private status: HTMLElement) {
    this.window = frame.ownerDocument.defaultView ?? window;
    this.panel = frame.createDiv({ cls: "stf-loading" });
    this.panel.hidden = true;
    const card = this.panel.createDiv({ cls: "stf-loading-card" });
    this.title = card.createEl("strong", { cls: "stf-loading-title" });
    this.counts = card.createEl("p", { cls: "stf-loading-counts" });
    // Do not announce a changing timer every second to screen readers.
    this.elapsed = card.createEl("p", { cls: "stf-loading-elapsed", attr: { "aria-hidden": "true" } });
    this.hint = card.createEl("p", { cls: "stf-loading-hint" });
  }
  begin(nodes: number, edges: number, updating: boolean): void {
    this.stop();
    this.started = Date.now();
    this.panel.hidden = false;
    this.panel.setAttribute("data-updating", String(updating));
    this.frame.setAttribute("aria-busy", "true");
    this.counts.setText(graphCounts(nodes, edges));
    this.setPhase("layout");
    this.tick();
  }
  setPhase(phase: Phase): void {
    this.phase = phase;
    const { title, hint } = loadingMessage(phase, (Date.now() - this.started) / 1000);
    this.lastHint = hint;
    this.hint.setText(hint);
    this.title.setText(title);
    this.status.setText(`${title}…`);
  }
  private tick(): void {
    const message = loadingMessage(this.phase, (Date.now() - this.started) / 1000);
    this.elapsed.setText(message.elapsed);
    if (this.lastHint !== message.hint) {
      this.lastHint = message.hint;
      this.hint.setText(message.hint);
    }
    this.timer = this.window.setTimeout(() => this.tick(), 1000);
  }
  fail(message: string): void {
    this.stop();
    this.panel.hidden = false;
    this.title.setText(t("Graph did not load"));
    this.hint.setText(message + " " + t("Select Reload to try again."));
    this.status.setText(message);
  }
  stop(): void {
    this.window.clearTimeout(this.timer);
    this.timer = undefined;
    this.panel.hidden = true;
    this.frame.setAttribute("aria-busy", "false");
    this.lastHint = "";
  }
}
