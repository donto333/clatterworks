// The parts toolbar down the left edge: the hand, the eraser and one button for every part and
// joint the current challenge allows, each with a live-painted icon, its hotkey and its price.

import { MATERIALS } from '../parts/materials.js';
import { LINK_TOOLS, PART_CATALOG } from '../parts/part-catalog.js';
import { paintJointHead, paintPart } from '../render/part-painter.js';

const GROUP_COLOURS = { Structure: '#c98f4e', Joints: '#e8c15a', Motion: '#8d93a0', Power: '#e8503f', Props: '#d9a441', Edit: '#7fc8e8' };
const HOTKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '[', ']'];
const ICON_WIDTH = 100;
const ICON_HEIGHT = 60;

/** Paint a tool's icon onto a small canvas: the real part, drawn by the real painter. */
function paintToolIcon(canvas, tool, textures) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, ICON_WIDTH, ICON_HEIGHT);
  ctx.save();
  ctx.translate(ICON_WIDTH / 2, ICON_HEIGHT / 2);
  if (tool === 'hand') {
    ctx.font = '40px "Segoe UI Emoji", "Segoe UI Symbol", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✋', 0, 3);
  } else if (tool === 'erase') {
    ctx.strokeStyle = '#ef5a47';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-16, -16);
    ctx.lineTo(16, 16);
    ctx.moveTo(16, -16);
    ctx.lineTo(-16, 16);
    ctx.stroke();
  } else if (tool === 'rivet' || tool === 'pivot') {
    paintJointHead(ctx, 190, tool, 0);
  } else if (tool === 'spring' || tool === 'rope') {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const [colour, width] of tool === 'spring' ? [['#23262c', 9], ['#d5dbe3', 4.5]] : [['#3a2a1c', 9], ['#d8c08a', 5]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(-40, 14);
      if (tool === 'spring') {
        for (let i = 0; i <= 8; i += 1) ctx.lineTo(-32 + i * 8, i % 2 === 0 ? -12 : 12);
        ctx.lineTo(40, -14);
      } else {
        ctx.quadraticCurveTo(0, 34, 40, -14);
      }
      ctx.stroke();
    }
  } else {
    const entry = PART_CATALOG[tool];
    const beam = entry.placement === 'beam';
    const scale = beam ? 36 : tool === 'thruster' ? 78 : entry.radius !== undefined ? 24 / entry.radius : 44 / Math.max(entry.width, entry.height * 1.4);
    const part = { kind: tool, entry, material: MATERIALS[entry.material], length: 2.4, fuel: entry.burnSeconds ?? 0, fuse: -1, jagged: 0, id: 0 };
    if (beam) ctx.rotate(-0.2);
    if (tool === 'thruster') ctx.rotate(-0.35);
    paintPart(ctx, scale, part, textures, 0);
  }
  ctx.restore();
}

export class BuildToolbar {
  /**
   * @param element the toolbar's <aside>
   * @param textures the renderer's material patterns, for the icons
   * @param onSelect called with a tool name when the player picks one
   */
  constructor(element, textures, onSelect) {
    this.element = element;
    this.textures = textures;
    this.onSelect = onSelect;
    this.buttons = new Map();
    /** Hotkey character to tool name, for the keyboard. */
    this.toolOfKey = new Map();
  }

  /** Rebuild the buttons for a challenge's list of allowed tools. */
  showTools(tools) {
    this.element.textContent = '';
    this.buttons.clear();
    this.toolOfKey.clear();
    const heading = document.createElement('h2');
    heading.textContent = 'PARTS & TOOLS';
    this.element.append(heading);
    this.addButton('hand', 'Hand', 'Edit', '', 'H', 'Drag what you built to move it. Live, it grabs anything.');
    this.addButton('erase', 'Erase', 'Edit', '', 'Del', 'Click a part, rivet, spring or rope of yours to remove it.');
    tools.forEach((tool, index) => {
      const entry = PART_CATALOG[tool] ?? LINK_TOOLS[tool];
      const price = entry.costPerMetre !== undefined ? `$${entry.costPerMetre}/m` : `$${entry.cost}`;
      this.addButton(tool, entry.label, entry.group, price, HOTKEYS[index] ?? '', entry.blurb);
    });
    this.stats = document.createElement('div');
    this.stats.id = 'yard-stats';
    this.element.append(this.stats);
  }

  /** The yard gauge under the tools: what is built, what it weighs, how fast it moves and how near its joints are to snapping. */
  showYardStats(stats) {
    const html = `<h3>YARD GAUGE</h3>
<div>Parts <b>${stats.parts}</b></div>
<div>Joints <b>${stats.joints}</b></div>
<div>Mass <b>${stats.mass.toFixed(1)} t</b></div>
<div>Top speed <b>${stats.speed.toFixed(1)} m/s</b></div>
<div>Peak stress <b>${Math.round(stats.stress * 100)}%</b></div>
<span class="stress-bar"><i style="width:${Math.round(Math.min(1, stats.stress) * 100)}%"></i></span>`;
    if (this.stats.innerHTML !== html) this.stats.innerHTML = html;
  }

  addButton(tool, label, group, price, key, blurb) {
    const button = document.createElement('button');
    button.className = `tool-button${tool === 'hand' ? ' always' : ''}`;
    button.style.setProperty('--group-colour', GROUP_COLOURS[group] ?? '#8a6520');
    button.title = blurb;
    button.dataset.tool = tool;
    button.dataset.blurb = blurb;
    const keyLabel = document.createElement('span');
    keyLabel.className = 'tool-key';
    keyLabel.textContent = key;
    const icon = document.createElement('canvas');
    icon.width = ICON_WIDTH;
    icon.height = ICON_HEIGHT;
    paintToolIcon(icon, tool, this.textures);
    const name = document.createElement('span');
    name.className = 'tool-name';
    name.textContent = label;
    const cost = document.createElement('span');
    cost.className = 'tool-cost';
    cost.textContent = price;
    button.append(keyLabel, icon, name, cost);
    button.addEventListener('click', () => this.onSelect(tool));
    this.element.append(button);
    this.buttons.set(tool, button);
    if (key !== '') this.toolOfKey.set(key.toLowerCase(), tool);
  }

  /** Highlight the selected tool. */
  markSelected(tool) {
    for (const [name, button] of this.buttons) button.classList.toggle('selected', name === tool);
  }

  /** Dim the building tools while the yard is live. */
  setLive(live) {
    this.element.classList.toggle('live', live);
  }

  /** The blurb of a tool, for the hint bar. */
  blurbOf(tool) {
    return this.buttons.get(tool)?.dataset.blurb ?? '';
  }
}
