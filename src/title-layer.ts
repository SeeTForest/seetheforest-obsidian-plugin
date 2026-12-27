/** Atlas writes visibility on individual labels. Hide the whole layer without
 * changing its layout or leaving invisible buttons in the keyboard tab order. */
export function setTitleVisibility(stage: HTMLElement, visible: boolean) {
  stage.setAttribute("data-show-titles", String(visible));
  const layer = stage.querySelector<HTMLElement>(".pixi-graph__labels");
  if (layer) layer.inert = !visible;
}
