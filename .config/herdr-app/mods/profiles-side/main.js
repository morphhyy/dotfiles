import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { agents, checking, keys, layout, openOverlay, props, run, settings, shared, spaces, theme, updates, window } from "herdr";
import { AgentList, groupedBySpace } from "./agents.js";
import { SidebarMenu, askProfileName, formatShortcut, icon } from "./menus.js";
import { Swipe, activeProfile, moveSpace, placeProfile, profiles, spaceIcon } from "./profiles.js";
import { ProfilePrompt } from "./prompt.js";
import { glyph, profileIcon, profileName } from "./icons.js";
import { SpaceList, markFill } from "./spaces.js";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, sidebarMode, rememberWidth, toggleSidebar } from "./sidebar.js";

export default class SheetSide extends View {
  init(_props, cx) {
    const options = props();
    if (options?.menu === "profile-name") { this.menu = new ProfilePrompt(options, cx); return; }
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    this.part = options?.part ?? "spaces";
    const persist = !checking();
    if (this.part === "spaces") {
      this.spaces = new SpaceList(cx, persist);
      this.scrolls = {};
      this.pool = Array.from({ length: 24 }, () => ScrollHandle.new());
      this.swipe = new Swipe();
    } else if (this.part === "agents") {
      this.agents = new AgentList(cx, persist);
    }
  }

  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(icon(glyph, 15));
  }

  search(t, mac, width) {
    const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
    return h_flex().id("sheet-search").h(28).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
      .bg(t.hover).text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
      .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint)));
  }

  top(t, narrow, mac, width) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    const toggle = this.button(t, "sheet-sidebar-toggle", "sidebar", label,
      toggleSidebar);
    const hasLights = mac && !window()?.fullscreen;
    if (narrow) {
      // The bottom expand button stays clear of the native title bar at any zoom.
      const rail = h_flex().size_full().justify_center();
      return hasLights && window()?.titlebar === "none" ? rail : rail.pt(11).items_center().child(toggle);
    }

    // The window buttons take this row's left side, so the search field sits under them.
    // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
    if (hasLights) return h_flex().size_full().pt(11).pr(8).items_center().justify_end().child(toggle);
    return h_flex().size_full().pt(11).pl(10).pr(8).gap(3).items_center().child(this.search(t, mac, width)).child(toggle);
  }

  // "Agents 12": the window has no status row to count them. Grouped by space, no
  // "Needs you" group says how many need you, so the heading does.
  agentsTitle(t) {
    const list = agents();
    const needs = groupedBySpace() ? list.filter(a => a.status === "blocked").length : 0;
    return h_flex().gap(6).items_center().child("Agents")
      .when(list.length > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(String(list.length))))
      .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`)));
  }

  heading(t, title) {
    return h_flex().h(30).flex_none().px(8).items_center().justify_between()
      .text_size(11.5).font_medium().text_color(t.dim).child(title);
  }

  footer(t, narrow) {
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const label = machine ?? "This computer";
    const openMachines = () => openOverlay({ mod: "profiles-side", kind: "popup", width: 220, height: 320,
      props: { menu: "machines" } });
    const { app, mode } = updates();
    const settings = this.button(t, "sheet-settings", "settings", "Settings", () => run("app.settings"))
      .relative().when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    if (narrow) return h_flex().size_full().items_center().justify_center()
      .child(this.button(t, "sheet-machines", machine ? "server" : "monitor", label, openMachines).w(22))
      .child(settings.w(22));

    // A hairline like the one over Agents: a long list ends here instead of running into the footer.
    return h_flex().size_full().px(8).items_center().justify_between().border_t(1).border_color(t.border)
      .child(h_flex().id("sheet-machines").h(28).min_w(0).px(8).gap(9).items_center().rounded(7)
        .text_size(12.5).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().on_click(openMachines)
        .child(icon(machine ? "server" : "monitor", 15))
        .child(div().min_w(0).truncate().child(label)).child(icon("chevron-down", 13)))
      .child(settings);
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0) this.scrollOf(activeProfile().id)?.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null && !this.spaceDrag) return;
    this.spaceDrag = this.dropOn = null;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  // Each profile keeps its own scroll position. Handles can't be made while drawing, so
  // init() makes a pool; a profile past it just isn't scrolled to its active space.
  scrollOf(id) {
    return this.scrolls[id] ??= this.pool.pop() ?? null;
  }

  page({ profile, children, empty }, t, narrow) {
    return v_flex().id(`sheet-spaces-${profile.id}`).min_h(0).px(narrow ? 0 : 8)
      .overflow_y_scrollbar().mode("hover")
      .when(Boolean(this.scrollOf(profile.id)), el => el.track_scroll(this.scrollOf(profile.id)))
      .children(children)
      .when(empty && !narrow, el => el.child(div().px(8).pt(4).text_size(12).line_height("18px").text_color(t.dim)
        .child("No spaces here yet. Press + for a new one, or right-click a space and choose Move to profile.")));
  }

  // The profiles' pages side by side; the shown one fills the area and the others wait beside it.
  pager(t, pages, shown) {
    const w = this.pageWidth;
    const at = Math.max(0, pages.findIndex(p => p.profile.id === shown));
    return div().id("profile-pager").relative().flex_1().min_h(0).w_full().overflow_hidden()
      .on_size_change((size, cx) => {
        this.pageWidth = size.width / (settings().zoom || 1);
        this.revealSpace();
        cx.notify();
      })
      .on_scroll_wheel((e, cx) => {
        if (this.pageWidth) this.swipe.wheel(e, cx, this.pageWidth, settings().zoom || 1, by => this.spaces.sync.step(by));
      })
      .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx))
      .child(w
        // A new id per width and order: resizing or reordering shouldn't slide the pages.
        ? h_flex().id(`profile-pages-${Math.round(w)}-${pages.map(p => p.profile.id).join()}`).absolute().top(0).h_full().w(w * pages.length)
          .left(this.swipe.drag - at * w).spring("left", { response: 260, damping: 1 })
          .children(pages.map(p => this.page(p, t, false).w(w).h_full().flex_none()))
        : this.page(pages[at], t, false).size_full());
  }

  // Where the profile icons stand: evenly spaced, closer together when many share a narrow sidebar.
  slots(count) {
    const step = this.pageWidth ? Math.min(38, (this.pageWidth - 16 - 26) / count) : 38;
    return { step, at: x => Math.max(0, Math.min(count - 1, Math.round((x - 8) / step))) };
  }

  // The pointer moved over the window with the left button held; x, y are within the bar.
  dragOverBar(x, y, cx) {
    const list = profiles(), { step, at } = this.slots(list.length);
    const d = this.dragged;
    if (d) {
      d.start ??= x;
      if (!d.lifted && Math.abs(x - d.start) < 4) return;
      d.lifted = true;
      d.x = Math.max(4, Math.min(8 + step * (list.length - 1) + 4, x - d.grab));
      d.to = at(d.x);
      cx.notify();
    } else if (this.spaces.pressed !== null) {
      const over = y >= 0 && y <= 40 && x >= 8 && x < 8 + step * list.length;
      this.dropOn = over ? list[Math.min(list.length - 1, Math.floor((x - 8) / step))].id : null;
      if (over) this.spaces.over = null; // no insertion line in the list meanwhile
    }
  }

  // One icon per profile, the shown one lit in its color: click to show it, right-click
  // for its menu, drag it to reorder, drop a space on it to move it there. A dragged icon
  // lifts and follows the pointer; the others slide aside, and it's saved when let go.
  profileBar(t, shown) {
    const zoom = settings()?.zoom || 1;
    const list = profiles(), { step } = this.slots(list.length);
    const d = this.dragged?.lifted ? this.dragged : null;
    const order = list.map(p => p.id);
    if (d) {
      const from = order.indexOf(d.id);
      if (from >= 0) order.splice(d.to, 0, order.splice(from, 1)[0]);
    }
    // Drawn last, so over the others.
    const drawn = d ? [...list.filter(p => p.id !== d.id), ...list.filter(p => p.id === d.id)] : list;
    return div().id("profile-bar").relative().h(40).mt(4).w_full().flex_none()
      .on_hover((over, cx) => { this.overBar = over; cx.notify(); })
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button === "left") this.dragOverBar(e.local_position.x / zoom, e.local_position.y / zoom, cx);
      })
      .on_window_mouse_up("left", (_e, cx) => {
        const done = this.dragged;
        this.dragged = null;
        if (!done) return;
        if (done.lifted) placeProfile(done.id, done.to);
        else this.spaces.sync.show(done.id);
        cx.notify();
      })
      // Where it lands.
      .when(Boolean(d), el => el.child(div().absolute().top(6).left(8 + step * (d?.to ?? 0)).w(34).h(28).rounded(8)
        .border_1().border_color(t.input).bg(t.hover)))
      .children(drawn.map(p => {
        const on = p.id === shown, held = d?.id === p.id, target = Boolean(this.spaceDrag) && this.dropOn === p.id;
        return h_flex().id(`profile-${p.id}`).absolute().w(34).h(28).items_center().justify_center().rounded(8)
          .top(held ? 3 : 6).left(held ? d.x : 8 + step * order.indexOf(p.id))
          .spring("left", { response: held ? 50 : 240, damping: held ? 1 : 0.85 }).spring("top", { response: 160, damping: 1 })
          .when(held, el => el.bg(t.raised).border_1().border_color(t.accent).shadow_lg().cursor_grabbing())
          .when(target, el => el.bg(t.accent + "33").border_1().border_color(t.accent))
          .when(!held && !target && on, el => el.bg(t.selected))
          .when(!held && !target && !on && !d, el => el.hover(s => s.bg(t.hover)))
          .when(!held, el => el.cursor_pointer())
          .when(!d && !this.spaceDrag, el => el.tooltip(profileName(p)))
          .on_mouse_down("left", e => { this.dragged = { id: p.id, grab: (e.local_position?.x ?? 17 * zoom) / zoom }; })
          .on_mouse_up("left", (_e, cx) => {
            const space = this.spaces.pressed;
            if (space === null) return;
            this.cancelSpaceDrag(cx);
            moveSpace(space, p.id);
          })
          .on_mouse_down("right", () => this.profileMenu(p.id))
          .child(profileIcon(p, t, held || target ? 18 : 16, on || held || target));
      }))
      // Only under the pointer, so it isn't mistaken for the + that makes a space.
      .when(!d && (Boolean(this.overBar) || list.length < 2), el => el.child(
        div().absolute().top(7).left(8 + step * list.length)
          .child(this.button(t, "profile-new", "plus", "New profile", () => askProfileName({})))));
  }

  // The space being dragged, under the pointer.
  spaceGhost(t, all) {
    const w = this.spaceDrag?.lifted && all.find(s => s.id === this.spaces.pressed);
    if (!w) return null;
    return h_flex().absolute().left(this.spaceDrag.x + 10).top(this.spaceDrag.y - 14).h(30).max_w(190).px(9).gap(8).items_center().rounded(8)
      .bg(t.raised).border_1().border_color(t.accent).shadow_lg().text_size(13).text_color(t.foreground)
      .child(glyph(spaceIcon(w), 15).text_color(markFill(t, shared("space.colors")?.[w.id])))
      .child(div().min_w(0).truncate().child(w.name));
  }

  // The shown profile's name, over its spaces; its icon is lit in the bar above.
  profileTitle(t, p) {
    return h_flex().id("profile-title").flex_1().min_w(0).items_center()
      .on_mouse_down("right", () => this.profileMenu(p.id))
      .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(profileName(p)));
  }

  profileMenu(id) {
    openOverlay({ mod: "profiles-side", kind: "popup", width: 216, height: 320, props: { menu: "profile", profile: id } });
  }

  spaceList(t, narrow, mac, width) {
    const searchRow = mac && !narrow && !window()?.fullscreen;
    const allSpaces = spaces();
    const pages = this.spaces.rows(t, narrow, allSpaces);
    const profile = activeProfile();
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.revealSpace();
    }
    const newSpace = this.button(t, "sheet-new-space", "plus", `New space in ${profileName(profile)}`, () => run("space.new"));
    const root = v_flex().relative().size_full().min_h(0).text_size(13)
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") {
          this.dragged = null;
          this.cancelSpaceDrag(cx);
        } else if (this.spaces.pressed !== null) {
          const zoom = settings()?.zoom || 1;
          const x = e.local_position.x / zoom, y = e.local_position.y / zoom;
          const g = this.spaceDrag ??= { from: { x, y } };
          g.x = x;
          g.y = y;
          g.lifted ||= Math.hypot(x - g.from.x, y - g.from.y) > 5;
          if (g.lifted) cx.notify();
        }
      })
      .on_window_mouse_up("left", (_e, cx) => {
        if (!this.spaceDrag) return;
        this.spaceDrag = this.dropOn = null;
        cx.notify();
      });
    if (narrow) {
      // The rail has room for one mark: click for the next profile.
      const list = profiles();
      const next = list[(list.findIndex(p => p.id === profile.id) + 1) % list.length];
      return root
        .child(h_flex().h(30).mt(1).flex_none().items_center().justify_center().child(newSpace))
        .child(h_flex().h(30).flex_none().items_center().justify_center()
          .child(h_flex().id("profile-next").size(28).items_center().justify_center().rounded(7).hover(s => s.bg(t.hover)).cursor_pointer()
            .tooltip(list.length > 1 ? `${profileName(profile)}. Click for ${profileName(next)}` : profileName(profile))
            .on_click(() => this.spaces.sync.show(next.id))
            .on_mouse_down("right", () => this.profileMenu(profile.id))
            .child(profileIcon(profile, t, 16))))
        .child(this.page(pages[0], t, true).flex_1());
    }
    const ghost = this.spaceGhost(t, allSpaces);
    return root
      .when(searchRow, el => el.child(h_flex().flex_none().px(8).child(this.search(t, mac, width))))
      .child(this.profileBar(t, profile.id))
      .child(this.heading(t, this.profileTitle(t, profile)).h(34).mb(2).mx(8).child(newSpace))
      .child(this.pager(t, pages, profile.id))
      .when(Boolean(ghost), el => el.child(ghost));
  }

  agentList(t, narrow) {
    const grouped = groupedBySpace();
    const sort = this.button(t, "sheet-agent-sort", grouped ? "layers" : "clock",
      `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`,
      () => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }));
    return v_flex().size_full().min_h(0).text_size(13)
      .when(!narrow, el => el.child(this.heading(t, this.agentsTitle(t)).mx(8).mt(6).child(sort)))
      .when(!narrow && agents().length === 0, el => el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
        .tooltip("Older versions and agents inside tmux may not report it.")
        .child("Agents show up here once they report their status.")))
      .child(v_flex().id("sheet-agents").flex_1().min_h(0).px(narrow ? 0 : 8)
        .overflow_y_scrollbar().mode("hover").children(this.agents.rows(t, narrow)))
      .when(narrow, el => el.child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("sheet-agents-expand").text_color(t.dim).hover(s => s.text_color(t.foreground)).tooltip("Expand sidebar")
          .on_click(toggleSidebar).child("»"))));
  }

  render() {
    const t = theme();
    if (this.menu) return this.menu.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top": return this.top(t, narrow, window()?.platform === "macos", width);
      case "foot": return this.footer(t, narrow);
      case "agents": return this.agents ? this.agentList(t, narrow) : div().size_full();
      default: return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos", width) : div().size_full();
    }
  }
}
