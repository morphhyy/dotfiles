// The profile name dialog: props { menu: "profile-name", profile? (renames it), space? (moves it into the new one) }.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { addProfile, editProfile, freeIcon, iconOf, profiles } from "./profiles.js";
import { iconGrid } from "./icons.js";

export class ProfilePrompt {
  constructor(options, cx) {
    this.options = options;
    const profile = profiles().find(p => p.id === options.profile);
    const value = profile?.name ?? "";
    this.icon = profile ? iconOf(profile) : freeIcon();
    this.input = InputState.new({ value });
    if (value) this.input.set_selected_range({ start: 0, end: value.length });
    this.input.on("submit", () => this.save());
    this.input.focus();
    this.handle = cx.focus_handle();
  }

  save() {
    const name = this.input.value().trim();
    if (!name) return;
    closeOverlay(props().overlay);
    if (this.options.profile) editProfile(this.options.profile, { name, icon: this.icon });
    else addProfile(name, this.icon, this.options.space);
  }

  render(t) {
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(8)
      .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover(s => s.opacity(0.88)).on_click(action).child(text);
    return v_flex().id("profile-name").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); } })
      .w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(div().text_size(15).font_semibold().child(this.options.profile ? "Edit profile" : "New profile"))
      .child(div().pt(14).pb(7).text_size(11.5).text_color(t.dim).child("Name"))
      .child(Input.new(this.input).h(36).px(10).rounded(9).border_1().border_color(t.accent).bg(t.background).text_size(12.8).text_color(t.foreground))
      .child(div().pt(14).pb(5).text_size(11.5).text_color(t.dim).child("Icon, or start the name with an emoji"))
      .child(iconGrid(t, this.icon, (name, cx) => { this.icon = name; cx.notify(); }))
      .child(h_flex().pt(18).gap(8).justify_end()
        .child(button("pn-cancel", "Cancel", false, () => closeOverlay(props().overlay)))
        .child(button("pn-save", "Save", true, () => this.save())));
  }
}
