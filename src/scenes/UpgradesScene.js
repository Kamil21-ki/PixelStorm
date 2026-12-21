import Phaser from 'phaser';
import { ACCENT_COLOR, GAME_WIDTH, SCENE_KEYS } from '../core/config.js';
import { createCameraForSlot } from '../systems/CameraSystem.js';
import { coveredTiles, monitoredTiles, newBuildingsSeen } from '../systems/coverage.js';
import { formatMoney } from './debriefModel.js';
import { MENU_COLORS, addButton, addText } from './menuWidgets.js';
import { bindingLabel, onBinding } from './keys.js';

const COL_X = 40;
const COL_W = 250;
const COL_GAP = 14;
const TREE_TOP = 128;
const CARD_H = 62;
const CARD_GAP = 8;
const MAP_X = 840;
const MAP_Y = 130;
const TILE_PX = 10;
const SLOT_HIT_PX = 9;
const CONE_RAYS = 20;

const COLORS = {
  panel: 0x121a2b,
  border: 0x2b3853,
  accent: 0x3ddc97,
  deadZone: 0xff5d5d,
  building: 0x3a4a6b,
  road: 0x1f2a42,
  base: 0x4aa8ff,
};

// Ekran rozwoju centrum: drzewko ulepszeń (koszty i wymagania z upgrades.json)
// oraz tryb montażu kamer AI na mapie (martwe strefy na czerwono).
export class UpgradesScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.UPGRADES);
  }

  init({ nextShiftId = null } = {}) {
    this.nextShiftId = nextShiftId;
    this.selected = null;
    this.hoverSlot = null;
  }

  create() {
    this.data_ = this.registry.get('data');
    this.campaign = this.registry.get('campaign');
    this.map = this.registry.get('cityMap');
    this.shifts = this.registry.get('shifts');
    this.catalog = this.data_.upgrades;
    this.tiles = monitoredTiles(this.map);
    this.view = this.add.container(0, 0);
    this.coneGfx = this.add.graphics();

    this.input.on('pointermove', (p) => this.onPointerMove(p));
    this.input.on('pointerup', (p) => this.onPointerUp(p));
    const kb = this.input.keyboard;
    kb.on('keydown-K', () => this.buySelected());
    kb.on('keydown-ENTER', () => this.leave());
    onBinding(this, 'close', () => this.leave());
    this.render();
  }

  leave() {
    if (this.nextShiftId) this.scene.start(SCENE_KEYS.BRIEFING, { shiftId: this.nextShiftId });
    else this.scene.start(SCENE_KEYS.MENU);
  }

  // Kamery stałe (z dyżuru) + zamontowane; bonusy z ulepszeń.
  camerasFor(extraSlotIds = []) {
    const effects = this.campaign.effects();
    const bonus = { fovDeg: effects.cameraFovDeg, rangeTiles: effects.cameraRangeTiles };
    const shift = this.shifts.find((s) => s.id === this.nextShiftId);
    const base = shift
      ? shift.start.cameras
      : [...new Set(this.shifts.flatMap((s) => s.start.cameras))];
    const ids = new Set([...base, ...this.campaign.cameraSlots, ...extraSlotIds]);
    return this.map.cameraSlots
      .map((slot, i) => ({ slot, number: i + 1 }))
      .filter(({ slot }) => ids.has(slot.id))
      .map(({ slot, number }) => createCameraForSlot(this.data_.cameras, slot, number, bonus));
  }

  render() {
    this.view.removeAll(true);
    const { campaign } = this;
    const put = (obj) => {
      this.view.add(obj);
      return obj;
    };
    const text = (...a) => put(addText(this, ...a));

    text(COL_X, 20, 'Rozwój centrum', 30, ACCENT_COLOR);
    text(GAME_WIDTH - 40, 20, `Budżet: ${formatMoney(campaign.budget)}`, 28).setOrigin(1, 0);
    text(
      COL_X,
      64,
      `Gwiazdki w kampanii: ${campaign.totalStars} · Wolne kamery do montażu: ${campaign.cameraCredits}`,
      16,
      MENU_COLORS.muted,
    );

    this.drawTree(put, text);
    this.drawMap(put, text);
    this.drawDetails(put, text);
    this.drawButtons(put);
  }

  branchNodes() {
    const branches = Object.entries(this.catalog.branches).sort((a, b) => a[1].order - b[1].order);
    return branches.map(([id, branch]) => ({
      id,
      name: branch.name,
      nodes: Object.entries(this.catalog.nodes)
        .filter(([, n]) => n.branch === id)
        .sort((a, b) => a[1].tier - b[1].tier || b[1].cost - a[1].cost)
        .map(([nodeId, n]) => ({ id: nodeId, ...n })),
    }));
  }

  drawTree(put, text) {
    this.branchNodes().forEach((branch, col) => {
      const x = COL_X + col * (COL_W + COL_GAP);
      text(x, 100, branch.name, 18, MENU_COLORS.muted);
      branch.nodes.forEach((node, row) => {
        const y = TREE_TOP + row * (CARD_H + CARD_GAP);
        this.drawCard(put, text, node, x, y);
      });
    });
  }

  drawCard(put, text, node, x, y) {
    const owned = this.campaign.owns(node.id);
    const check = this.campaign.canPurchase(node.id);
    const open = check.ok;
    const selected = this.selected === node.id;
    const color = owned || open ? COLORS.accent : COLORS.border;
    const bg = put(
      this.add
        .rectangle(x, y, COL_W, CARD_H, owned ? 0x16352b : COLORS.panel)
        .setOrigin(0, 0)
        .setStrokeStyle(selected ? 4 : 2, selected ? 0xffffff : color),
    );
    bg.setInteractive({ useHandCursor: true }).on('pointerup', () => {
      this.selected = node.id;
      this.render();
    });
    const dim = owned || open ? undefined : MENU_COLORS.muted;
    text(x + 10, y + 6, node.name, 14, dim, { wordWrap: { width: COL_W - 20 } });
    let status = `T${node.tier} · ${formatMoney(node.cost)}`;
    if (owned) status = `T${node.tier} · Kupione`;
    else if (check.reason === 'funds') status += ' · brak środków';
    else if (!open) status += ' · zablokowane';
    text(x + 10, y + CARD_H - 20, status, 12, owned ? ACCENT_COLOR : MENU_COLORS.muted);
  }

  nodeName(id) {
    return this.catalog.nodes[id].name;
  }

  explain(id) {
    const check = this.campaign.canPurchase(id);
    if (check.ok) return 'Można kupić.';
    if (check.reason === 'owned') return 'Już kupione.';
    if (check.reason === 'locked') {
      return `Wymaga: ${check.missing.map((m) => this.nodeName(m)).join(', ')}.`;
    }
    if (check.reason === 'stars') {
      return `Wymaga ${check.needStars} gwiazdek w kampanii (masz ${this.campaign.totalStars}).`;
    }
    return `Brakuje ${formatMoney(check.needBudget)}.`;
  }

  drawDetails(put, text) {
    const x = MAP_X;
    const y = 480;
    put(
      this.add
        .rectangle(x, y, 400, 150, COLORS.panel)
        .setOrigin(0, 0)
        .setStrokeStyle(2, COLORS.border),
    );
    const node = this.selected ? this.catalog.nodes[this.selected] : null;
    if (!node) {
      text(x + 14, y + 14, 'Wybierz ulepszenie z drzewka.', 16, MENU_COLORS.muted);
      return;
    }
    const wrap = { wordWrap: { width: 372 } };
    text(x + 14, y + 10, node.name, 18, ACCENT_COLOR, wrap);
    text(x + 14, y + 38, node.description, 14, undefined, wrap);
    text(x + 14, y + 118, this.explain(this.selected), 13, MENU_COLORS.muted, wrap);
  }

  drawButtons(put) {
    const node = this.selected ? this.catalog.nodes[this.selected] : null;
    const can = node && this.campaign.canPurchase(this.selected).ok;
    const buy = addButton(this, {
      x: MAP_X + 200,
      y: 674,
      width: 400,
      height: 48,
      label: node ? `Kup za ${formatMoney(node.cost)} (K)` : 'Kup (K)',
      size: 18,
      enabled: Boolean(can),
      onClick: () => this.buySelected(),
    });
    put(buy.bg);
    put(buy.text);
    const label = this.nextShiftId
      ? 'Dalej: odprawa dyżuru (Enter)'
      : `Menu (${bindingLabel(this, 'close')})`;
    const back = addButton(this, {
      x: COL_X + 175,
      y: 674,
      width: 350,
      height: 48,
      label,
      size: 18,
      onClick: () => this.leave(),
    });
    put(back.bg);
    put(back.text);
  }

  buySelected() {
    if (!this.selected) return;
    if (this.campaign.purchase(this.selected).ok) this.render();
  }

  // Mapa montażu: czerwone = budynki poza zasięgiem kamer, zielone = pokryte.
  drawMap(put, text) {
    const g = put(this.add.graphics());
    const { map } = this;
    const px = (v) => v * TILE_PX;
    const covered = coveredTiles(map, this.camerasFor(), this.tiles);
    g.fillStyle(0x0b0f1a, 1).fillRect(MAP_X, MAP_Y, px(map.width), px(map.height));
    for (const t of this.tiles) {
      const seen = covered.has(`${t.x},${t.y}`);
      const base = t.building ? COLORS.building : COLORS.road;
      g.fillStyle(base, 1).fillRect(MAP_X + px(t.x), MAP_Y + px(t.y), TILE_PX, TILE_PX);
      if (seen) {
        g.fillStyle(COLORS.accent, 0.55);
      } else if (t.building) g.fillStyle(COLORS.deadZone, 0.5);
      else continue;
      g.fillRect(MAP_X + px(t.x), MAP_Y + px(t.y), TILE_PX, TILE_PX);
    }

    const fixed = new Set(
      this.camerasFor()
        .map((c) => c.slotId)
        .filter((id) => !this.campaign.cameraSlots.includes(id)),
    );
    for (const slot of map.cameraSlots) {
      const cx = MAP_X + px(slot.tile.x + 0.5);
      const cy = MAP_Y + px(slot.tile.y + 0.5);
      const candidate = this.catalog.placementSlots.includes(slot.id);
      const placed = this.campaign.cameraSlots.includes(slot.id);
      if (fixed.has(slot.id)) g.fillStyle(COLORS.base, 1).fillCircle(cx, cy, 5);
      else if (placed) g.fillStyle(COLORS.accent, 1).fillCircle(cx, cy, 6);
      else if (candidate) {
        g.lineStyle(2, 0xffffff, 1).strokeCircle(cx, cy, 6);
      }
    }

    text(MAP_X, MAP_Y - 28, 'Montaż kamer AI', 18, MENU_COLORS.muted);
    this.slotInfo = put(
      addText(this, MAP_X, MAP_Y + px(map.height) + 8, '', 13, MENU_COLORS.muted, {
        wordWrap: { width: 400 },
      }),
    );
    this.setSlotInfo();
  }

  setSlotInfo() {
    if (!this.slotInfo?.active) return;
    const credits = this.campaign.cameraCredits;
    let info =
      'Czerwone: martwa strefa, zielone: widoczne dla kamer. ○ wolny slot, ● zamontowana, ● niebieska: stała. ';
    info +=
      credits > 0
        ? 'Kliknij ○, aby zamontować kamerę.'
        : 'Kup „Montaż kamery AI”, by dodać kamerę.';
    if (this.hoverSlot !== null) {
      const placed = this.campaign.cameraSlots.includes(this.hoverSlot);
      if (placed) info = `Slot ${this.hoverSlot}: kliknij, aby zdemontować kamerę.`;
      else {
        const gain = this.hoverGain();
        info = `Slot ${this.hoverSlot}: nowa kamera obejmie ${gain} budynków z martwej strefy.`;
      }
    }
    this.slotInfo.setText(info);
  }

  hoverGain() {
    const covered = coveredTiles(this.map, this.camerasFor(), this.tiles);
    const [cam] = this.camerasFor([this.hoverSlot]).filter((c) => c.slotId === this.hoverSlot);
    return cam ? newBuildingsSeen(this.map, cam, covered, this.tiles) : 0;
  }

  slotAt(pointer) {
    const mx = pointer.x - MAP_X;
    const my = pointer.y - MAP_Y;
    for (const slot of this.map.cameraSlots) {
      if (!this.catalog.placementSlots.includes(slot.id)) continue;
      const dx = mx - (slot.tile.x + 0.5) * TILE_PX;
      const dy = my - (slot.tile.y + 0.5) * TILE_PX;
      if (Math.hypot(dx, dy) <= SLOT_HIT_PX) return slot.id;
    }
    return null;
  }

  onPointerMove(pointer) {
    const id = this.slotAt(pointer);
    if (id === this.hoverSlot) return;
    this.hoverSlot = id;
    this.drawCone();
    this.setSlotInfo();
  }

  // Podgląd pola widzenia kamery nad slotem (nowej albo już zamontowanej).
  drawCone() {
    this.coneGfx.clear();
    if (this.hoverSlot === null) return;
    const cam = this.camerasFor([this.hoverSlot]).find((c) => c.slotId === this.hoverSlot);
    if (!cam) return;
    const isBlocked = (x, y) => Boolean(this.map.getBuilding(x, y));
    const pts = cam
      .polygon(isBlocked, CONE_RAYS)
      .map((p) => ({ x: MAP_X + (p.x + 0.5) * TILE_PX, y: MAP_Y + (p.y + 0.5) * TILE_PX }));
    this.coneGfx.fillStyle(0xffffff, 0.25).fillPoints(pts, true);
    this.coneGfx.lineStyle(1, 0xffffff, 0.9).strokePoints(pts, true);
  }

  onPointerUp(pointer) {
    const id = this.slotAt(pointer);
    if (id === null) return;
    const result = this.campaign.cameraSlots.includes(id)
      ? this.campaign.removeCamera(id)
      : this.campaign.placeCamera(id);
    if (result.ok) {
      this.render();
      this.drawCone();
      this.setSlotInfo();
    }
  }
}
