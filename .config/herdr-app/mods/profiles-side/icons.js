// How a profile looks: its line icon in its color, or the emoji its name starts with.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { ICONS, iconOf } from "./profiles.js";
import { EMOJI, markFill } from "./spaces.js";

export const glyph = (name, size) => svg(`mods/profiles-side/icons/${name}.svg`).size(size).flex_none();

export function profileIcon(p, t, size, lit = true) {
  const emoji = EMOJI.exec(p.name)?.[0];
  if (emoji) return div().flex_none().text_size(size - 1).opacity(lit ? 1 : 0.55).child(emoji);
  return glyph(iconOf(p), size).text_color(lit ? markFill(t, p.color) : t.dim);
}

// The name without the emoji already shown as its icon.
export function profileName(p) {
  const emoji = EMOJI.exec(p.name)?.[0];
  return (emoji && p.name.slice(emoji.length).trim()) || p.name;
}

export const iconGrid = (t, chosen, pick) => h_flex().flex_wrap().flex_none()
  .children(ICONS.map(name => h_flex().id(`profile-icon-${name}`).size(29).flex_none().items_center().justify_center().rounded(7)
    .cursor_pointer().when(name === chosen, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
    .on_click((_e, cx) => pick(name, cx))
    .child(glyph(name, 15).text_color(name === chosen ? t.foreground : t.muted))));
