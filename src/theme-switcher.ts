import { t } from "./i18n";
import {
  THEME_OPTIONS,
  getThemeOption,
  normalizeThemePreference,
  type ThemeGroup,
  type ThemePreference,
} from "./themes";

export interface ThemeSwitcherHandle {
  root: HTMLElement;
  sync(activeSwatch?: readonly [string, string]): void;
  close(restoreFocus?: boolean): void;
}

const GROUP_LABELS: Record<ThemeGroup, () => string> = {
  smart: () => t("Auto and host"),
  dark: () => t("Dark constellations"),
  light: () => t("Light papers"),
};

/**
 * Blog-derived appearance switcher adapted for Obsidian panels and detached windows.
 * Uses only standard Obsidian element helpers so unit-test host doubles work unchanged.
 */
export function createThemeSwitcher(
  toolbar: HTMLElement,
  options: {
    getValue(): ThemePreference;
    onSelect(next: ThemePreference): void;
    registerDomEvent(
      target: HTMLElement,
      type: "click" | "keydown",
      callback: (event: KeyboardEvent | MouseEvent) => void,
    ): void;
    registerDocumentPointerDown?(
      doc: Document,
      callback: (event: PointerEvent) => void,
    ): void;
  },
): ThemeSwitcherHandle {
  const wrapper = toolbar.createDiv({ cls: "stf-theme-switcher" });
  const trigger = wrapper.createEl("button", {
    cls: "stf-theme-switcher__trigger",
    attr: {
      type: "button",
      "aria-haspopup": "listbox",
      "aria-expanded": "false",
      "aria-label": t("Choose graph theme"),
    },
  });
  const mark = trigger.createSpan({
    cls: "stf-theme-switcher__mark",
    attr: { "aria-hidden": "true" },
  });
  const current = trigger.createSpan({ cls: "stf-theme-switcher__current" });
  trigger.createSpan({
    cls: "stf-theme-switcher__chevron",
    text: "▾",
    attr: { "aria-hidden": "true" },
  });

  const menu = wrapper.createDiv({
    cls: "stf-theme-switcher__menu",
    attr: {
      role: "listbox",
      "aria-label": t("Graph theme"),
    },
  });
  menu.hidden = true;

  const buttons: Array<{ id: ThemePreference; el: HTMLButtonElement }> = [];
  let lastGroup: ThemeGroup | undefined;

  for (const meta of THEME_OPTIONS) {
    if (meta.group !== lastGroup) {
      lastGroup = meta.group;
      menu.createDiv({
        cls: "stf-theme-switcher__group",
        text: GROUP_LABELS[meta.group](),
        attr: { role: "presentation" },
      });
    }
    const item = menu.createEl("button", {
      cls: "stf-theme-switcher__option",
      attr: {
        type: "button",
        role: "option",
        "data-theme-option": meta.id,
        "aria-selected": "false",
      },
    });
    const optionMark = item.createSpan({
      cls: "stf-theme-switcher__option-mark",
      attr: { "aria-hidden": "true" },
    });
    optionMark.style?.setProperty?.("--stf-swatch-a", meta.swatch[0]);
    optionMark.style?.setProperty?.("--stf-swatch-b", meta.swatch[1]);
    const copy = item.createSpan({ cls: "stf-theme-switcher__option-copy" });
    copy.createSpan({
      cls: "stf-theme-switcher__option-title",
      text: meta.label(),
    });
    copy.createSpan({
      cls: "stf-theme-switcher__option-sub",
      text: meta.subtitle(),
    });
    item.createSpan({
      cls: "stf-theme-switcher__check",
      text: "✓",
      attr: { "aria-hidden": "true" },
    });
    options.registerDomEvent(item, "click", () => {
      options.onSelect(normalizeThemePreference(meta.id));
      close(true);
    });
    buttons.push({ id: meta.id, el: item });
  }

  const focusOption = (index: number) => {
    const target = buttons[(index + buttons.length) % buttons.length]?.el;
    target?.focus?.({ preventScroll: false });
  };

  const open = (moveFocus = false) => {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    if (moveFocus) {
      const selected = options.getValue();
      const idx = buttons.findIndex((entry) => entry.id === selected);
      focusOption(idx >= 0 ? idx : 0);
    }
  };

  const close = (restoreFocus = false) => {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus?.({ preventScroll: true });
  };

  options.registerDomEvent(trigger, "click", () => {
    if (menu.hidden) open(false);
    else close(false);
  });

  options.registerDomEvent(trigger, "keydown", (raw) => {
    const event = raw as KeyboardEvent;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault?.();
      open(true);
    } else if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault?.();
      close(true);
    }
  });

  options.registerDomEvent(menu, "keydown", (raw) => {
    const event = raw as KeyboardEvent;
    if (event.key === "Escape") {
      event.preventDefault?.();
      event.stopPropagation?.();
      close(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault?.();
    const doc = wrapper.ownerDocument;
    const currentIndex = buttons.findIndex(
      (entry) => entry.el === doc?.activeElement,
    );
    if (event.key === "Home") focusOption(0);
    else if (event.key === "End") focusOption(buttons.length - 1);
    else if (event.key === "ArrowDown")
      focusOption(currentIndex >= 0 ? currentIndex + 1 : 0);
    else focusOption(currentIndex >= 0 ? currentIndex - 1 : buttons.length - 1);
  });

  const doc = wrapper.ownerDocument;
  if (doc && typeof doc.addEventListener === "function") {
    options.registerDocumentPointerDown?.(doc, (event) => {
      if (menu.hidden) return;
      const target = event.target as Node | null;
      if (target && typeof wrapper.contains === "function" && !wrapper.contains(target)) {
        close(false);
      }
    });
  }

  function sync(activeSwatch?: readonly [string, string]) {
    const active = options.getValue();
    const meta = getThemeOption(active);
    current.setText(meta.label());
    const aria = `${t("Choose graph theme")}: ${meta.label()}`;
    trigger.setAttribute("aria-label", aria);
    trigger.setAttribute("title", `${t("Graph theme")}: ${meta.label()}`);
    const swatch = activeSwatch ?? meta.swatch;
    mark.style?.setProperty?.("--stf-mark-a", swatch[0]);
    mark.style?.setProperty?.("--stf-mark-b", swatch[1]);
    for (const entry of buttons) {
      entry.el.setAttribute("aria-selected", String(entry.id === active));
    }
  }

  sync();
  return { root: wrapper, sync, close };
}
