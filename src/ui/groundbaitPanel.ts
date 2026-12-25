/**
 * Backpack Groundbait Assembly & Active Selection Panel (RR 1.6 style).
 * Allows crafting a 5-ball groundbait mix from Base + optional organic Bait + optional Flavor,
 * previewing species/stats live, and choosing which prepared groundbait is active for throwing.
 */
import {
  countBaitQty,
  craftGroundbaitMix,
  discardPreparedGroundbait,
  findBaitDef,
  getItemName,
  getSelectedGroundbait,
  GROUNDBAIT_ADDITIVE_BAIT_COST,
  GROUNDBAIT_PORTIONS_PER_MIX,
  previewGroundbaitMix,
  selectGroundbait,
} from '../core/inventory';
import type { GameCatalogs, GameState } from '../core/types';

export interface GroundbaitDraftState {
  baseItemId: string;
  additiveBaitId: string;
  flavorId: string;
  statusMsg: string;
  statusIsError: boolean;
}

function mkSelect(
  options: readonly { value: string; label: string }[],
  selectedValue: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.className = 'af-select';
  sel.style.width = '100%';
  for (const o of options) {
    const opt = document.createElement('option');
    opt.value = o.value;
    opt.textContent = o.label;
    if (o.value === selectedValue) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.onchange = () => onChange(sel.value);
  return sel;
}

export function buildGroundbaitPanel(params: {
  state: GameState;
  catalogs: GameCatalogs;
  draft: GroundbaitDraftState;
  highlighted?: boolean;
  onOpenShopGroundbait?: () => void;
  onMutated: () => void;
}): HTMLElement {
  const { state, catalogs, draft, highlighted, onOpenShopGroundbait, onMutated } = params;
  const card = document.createElement('div');
  card.className = 'rr-panel';
  card.id = 'af-groundbait-section';
  if (highlighted) {
    card.style.borderColor = '#fde047';
    card.style.boxShadow = '0 0 0 2px rgba(250, 204, 21, 0.45), inset 0 1px 0 rgba(235, 248, 195, 0.25)';
  }

  const selectedMix = getSelectedGroundbait(state);
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
  head.innerHTML = '<h4>🥣 Прикормка — собрать и выбрать для заброса</h4>';

  const badge = document.createElement('span');
  badge.className = 'af-pill';
  badge.style.cssText = selectedMix
    ? 'font-size:11px;border-color:#86efac;background:rgba(20,83,45,0.8);color:#dcfce7;'
    : 'font-size:11px;border-color:#fbbf24;background:rgba(120,53,15,0.82);color:#fef3c7;';
  badge.textContent = selectedMix
    ? `✓ Выбрана: ${selectedMix.name} (×${selectedMix.portions} ш.)`
    : '⚠ Прикормка не выбрана';
  head.appendChild(badge);
  card.appendChild(head);

  if (draft.statusMsg) {
    const note = document.createElement('div');
    note.className = 'af-pill';
    note.style.cssText = draft.statusIsError
      ? 'border-color:#fca5a5;background:rgba(127,29,29,0.85);color:#fee2e2;font-size:11.5px;'
      : 'border-color:#86efac;background:rgba(22,101,52,0.85);color:#dcfce7;font-size:11.5px;';
    note.textContent = draft.statusMsg;
    card.appendChild(note);
  }

  const grid = document.createElement('div');
  grid.className = 'af-grid-2';

  // --- Left: Craft / Assemble Groundbait ---
  const craftBox = document.createElement('div');
  craftBox.style.cssText =
    'background:rgba(28,38,16,0.72);border:1px solid #8a5e32;border-radius:6px;padding:9px;display:flex;flex-direction:column;gap:6px;';
  craftBox.innerHTML = '<div style="font-size:12px;font-weight:800;color:#fef3c7;">🧪 Собрать прикормку</div>';

  const baseItems = state.inventory.filter(
    (i) => i.category === 'groundbait' && i.storedIn === 'backpack' && i.quantity > 0,
  );
  const uniqueBaseIds = Array.from(new Set(baseItems.map((i) => i.itemId)));
  draft.baseItemId = uniqueBaseIds.includes(draft.baseItemId) ? draft.baseItemId : (uniqueBaseIds[0] ?? '');

  const baseOpts =
    uniqueBaseIds.length === 0
      ? [{ value: '', label: '— нет основы в рюкзаке —' }]
      : uniqueBaseIds.map((id) => {
          const qty = baseItems.filter((i) => i.itemId === id).reduce((s, i) => s + i.quantity, 0);
          return { value: id, label: `${getItemName(catalogs.shop, 'groundbait', id)} ×${qty}` };
        });

  const organicBaitIds = Array.from(
    new Set(
      state.inventory
        .filter((i) => i.category === 'bait' && i.storedIn === 'backpack' && i.quantity > 0)
        .map((i) => i.itemId),
    ),
  ).filter((id) => {
    const def = findBaitDef(catalogs.shop, id);
    return Boolean(def?.isOrganic) && countBaitQty(state, id) >= GROUNDBAIT_ADDITIVE_BAIT_COST;
  });
  if (draft.additiveBaitId && !organicBaitIds.includes(draft.additiveBaitId)) draft.additiveBaitId = '';

  const baitOpts = [
    { value: '', label: '— без добавки —' },
    ...organicBaitIds.map((id) => ({
      value: id,
      label: `${getItemName(catalogs.shop, 'bait', id)} (×${countBaitQty(state, id)}, −${GROUNDBAIT_ADDITIVE_BAIT_COST})`,
    })),
  ];

  const flavorOpts = [
    { value: '', label: '— без ароматизатора —' },
    ...(catalogs.shop.groundbaitFlavors ?? []).map((fl) => ({
      value: fl.id,
      label: `${fl.name} (+${Math.round(fl.bonusAdd * 100)}%)`,
    })),
  ];

  const mkLbl = (txt: string): HTMLElement => {
    const l = document.createElement('div');
    l.style.cssText = 'font-size:11px;color:#d9f99d;';
    l.textContent = txt;
    return l;
  };

  craftBox.append(
    mkLbl('1. Основа (1 пачка):'),
    mkSelect(baseOpts, draft.baseItemId, (v) => { draft.baseItemId = v; draft.statusMsg = ''; onMutated(); }),
    mkLbl(`2. Наживка-добавка (опц., −${GROUNDBAIT_ADDITIVE_BAIT_COST} шт.):`),
    mkSelect(baitOpts, draft.additiveBaitId, (v) => { draft.additiveBaitId = v; draft.statusMsg = ''; onMutated(); }),
    mkLbl('3. Ароматизатор (опц.):'),
    mkSelect(flavorOpts, draft.flavorId, (v) => { draft.flavorId = v; draft.statusMsg = ''; onMutated(); }),
  );

  const preview = draft.baseItemId
    ? previewGroundbaitMix(draft.baseItemId, draft.additiveBaitId || null, draft.flavorId || null, catalogs)
    : null;

  const previewBox = document.createElement('div');
  previewBox.style.cssText =
    'font-size:11px;padding:7px;border-radius:5px;background:#0a120d;border:1px solid #3c5428;color:#e2e8f0;line-height:1.4;';
  if (preview) {
    const spNames = preview.targetSpecies.map((id) => catalogs.speciesMap[id]?.name ?? id).join(', ');
    const flDef = (catalogs.shop.groundbaitFlavors ?? []).find((f) => f.id === preview.flavorId);
    const synNames = flDef?.synergyBaits?.map((id) => findBaitDef(catalogs.shop, id)?.name ?? id).join(', ');
    previewBox.innerHTML = `
      <div><b style="color:#fef08a;">${preview.name}</b></div>
      <div>Бонус клёва: <b style="color:#86efac;">+${Math.round(preview.baseBonus * 100)}%</b> · Длит.: <b>~${preview.durationGameHours} ч</b> · Выход: <b>${GROUNDBAIT_PORTIONS_PER_MIX} ш.</b></div>
      <div style="color:#cbd5e1;">Рыба: ${spNames}</div>
      ${synNames ? `<div style="color:#fde68a;margin-top:2px;">✨ Синергия с наживками: ${synNames}</div>` : ''}
      ${flDef?.desc ? `<div style="color:#bef264;opacity:0.9;">${flDef.desc}</div>` : ''}
    `;
  } else {
    previewBox.textContent = 'Купите основу прикормки в магазине «Клёвый» (вкладка «Прикорм»), чтобы собрать замес.';
  }
  craftBox.appendChild(previewBox);

  const craftRow = document.createElement('div');
  craftRow.className = 'af-row';
  const craftBtn = document.createElement('button');
  craftBtn.className = 'rr-green-btn';
  craftBtn.disabled = !preview;
  craftBtn.textContent = `🥣 Собрать прикормку (${GROUNDBAIT_PORTIONS_PER_MIX} ш.)`;
  craftBtn.onclick = () => {
    const res = craftGroundbaitMix(
      state,
      { baseItemId: draft.baseItemId, additiveBaitId: draft.additiveBaitId || null, flavorId: draft.flavorId || null },
      catalogs,
    );
    draft.statusMsg = res.message;
    draft.statusIsError = !res.ok;
    onMutated();
  };
  craftRow.appendChild(craftBtn);
  if (onOpenShopGroundbait) {
    const buyBtn = document.createElement('button');
    buyBtn.className = 'af-wood-btn';
    buyBtn.textContent = '🛒 Купить основу';
    buyBtn.onclick = onOpenShopGroundbait;
    craftRow.appendChild(buyBtn);
  }
  craftBox.appendChild(craftRow);

  // --- Right: Prepared Groundbaits List & Selection ---
  const listBox = document.createElement('div');
  listBox.style.cssText =
    'background:rgba(28,38,16,0.72);border:1px solid #8a5e32;border-radius:6px;padding:9px;display:flex;flex-direction:column;gap:6px;';
  listBox.innerHTML = '<div style="font-size:12px;font-weight:800;color:#fef3c7;">🎒 Готовые прикормки в рюкзаке</div>';

  const prepared = state.preparedGroundbaits.filter((m) => m.portions > 0);
  if (prepared.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-size:11.5px;color:#ecfccb;line-height:1.45;padding:6px 0;';
    empty.textContent =
      'Собранных прикормок пока нет. Выберите основу слева (при желании добавьте наживку и аромат) и нажмите «Собрать прикормку».';
    listBox.appendChild(empty);
  } else {
    for (const mix of prepared) {
      const isSelected = mix.id === state.selectedGroundbaitId;
      const itemEl = document.createElement('div');
      itemEl.style.cssText = `padding:7px 8px;border-radius:5px;border:1px solid ${isSelected ? '#fde047' : '#586c36'};background:${isSelected ? 'rgba(63,89,28,0.88)' : 'rgba(18,26,14,0.72)'};display:flex;flex-direction:column;gap:4px;`;
      const spShort = mix.targetSpecies.slice(0, 5).map((id) => catalogs.speciesMap[id]?.name ?? id).join(', ');
      itemEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
          <b style="font-size:12px;color:${isSelected ? '#fef08a' : '#f6fae8'};">${mix.name}</b>
          <span style="font-size:11px;font-weight:800;color:#fde047;">×${mix.portions} ш.</span>
        </div>
        <div style="font-size:10.5px;color:#d9f99d;">+${Math.round(mix.baseBonus * 100)}% · ~${mix.durationGameHours} ч · ${spShort}${mix.targetSpecies.length > 5 ? '…' : ''}</div>
      `;

      const actions = document.createElement('div');
      actions.className = 'af-row';
      const selBtn = document.createElement('button');
      selBtn.className = isSelected ? 'af-wood-btn' : 'rr-green-btn';
      selBtn.style.padding = '3px 9px';
      selBtn.textContent = isSelected ? 'Снять выбор' : '✓ Выбрать для заброса';
      selBtn.onclick = () => {
        selectGroundbait(state, isSelected ? null : mix.id);
        draft.statusMsg = isSelected
          ? 'Выбор прикормки снят.'
          : `Выбрана прикормка «${mix.name}» (${mix.portions} ш.).`;
        draft.statusIsError = false;
        onMutated();
      };

      const delBtn = document.createElement('button');
      delBtn.className = 'af-btn';
      delBtn.style.padding = '3px 7px';
      delBtn.title = 'Выбросить прикормку';
      delBtn.textContent = '✕';
      delBtn.onclick = () => {
        discardPreparedGroundbait(state, mix.id);
        draft.statusMsg = `Прикормка «${mix.name}» удалена.`;
        draft.statusIsError = false;
        onMutated();
      };
      actions.append(selBtn, delBtn);
      itemEl.appendChild(actions);
      listBox.appendChild(itemEl);
    }
  }

  const tip = document.createElement('div');
  tip.style.cssText = 'margin-top:auto;font-size:10.5px;color:#fef3c7;opacity:0.9;';
  tip.textContent = '💡 На водоёме нажмите «Прикорм [B]» и кликните по нужному месту на воде, чтобы забросить шар.';
  listBox.appendChild(tip);

  grid.append(craftBox, listBox);
  card.appendChild(grid);
  return card;
}
