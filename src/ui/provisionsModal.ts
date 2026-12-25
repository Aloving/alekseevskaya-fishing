/**
 * Quick Food & Water Provisions Popup (RR 1.6 olive-wood style).
 * Triggered directly by clicking the Food (🍖) or Water (💧) icons/bars on the HUD.
 * Lets the player immediately eat/drink from backpack or jump straight to the Shop "Food & Water" tab.
 */
import { eatFood, getNeedsDebuffs } from '../core/camping';
import type { GameCatalogs, GameState } from '../core/types';
import { hydrateArtFrames } from '../renderer/assetPreloader';
import { renderShopItemArt } from './shopArt';

export function openProvisionsModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  onOpenShopFood: () => void;
  onOpenBackpack: () => void;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const { root, state, catalogs, onOpenShopFood, onOpenBackpack, onChange, onClose } = params;
  let statusMsg = '';

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'af-modal rr-modal';
  modal.style.width = 'min(540px, 100%)';

  const header = document.createElement('div');
  header.className = 'af-modal-header';
  header.innerHTML = '<h3>🍖 Провизия рыбака — Еда и вода</h3>';
  const exitBtn = document.createElement('button');
  exitBtn.className = 'rr-green-btn';
  exitBtn.textContent = 'Закрыть ▸';
  header.appendChild(exitBtn);

  const body = document.createElement('div');
  body.className = 'af-modal-body';
  modal.append(header, body);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function mkMeter(icon: string, label: string, val: number, color: string): HTMLElement {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:12px;';
    row.innerHTML = `
      <span style="width:94px;font-weight:700;">${icon} ${label}</span>
      <div style="flex:1;height:14px;background:rgba(28,38,16,0.9);border:1px solid #d4e4a8;border-radius:3px;overflow:hidden;">
        <div style="width:${Math.round(val)}%;height:100%;background:${color};transition:width 0.2s;"></div>
      </div>
      <b style="width:40px;text-align:right;color:#fef9c3;">${Math.round(val)}%</b>
    `;
    return row;
  }

  function render(): void {
    body.innerHTML = '';
    const debuffs = getNeedsDebuffs(state.player.hunger, state.player.energy, state.player.thirst);

    const meters = document.createElement('div');
    meters.className = 'rr-panel';
    meters.append(
      mkMeter('🍖', 'Сытость', state.player.hunger, '#fef08a'),
      mkMeter('💧', 'Вода', state.player.thirst, '#7dd3fc'),
      mkMeter('⚡', 'Бодрость', state.player.energy, '#86efac'),
    );
    body.appendChild(meters);

    if (debuffs.moodLine) {
      const warn = document.createElement('div');
      warn.className = 'af-pill';
      warn.style.cssText = 'border-color:#fca5a5;background:rgba(127,29,29,0.85);color:#fee2e2;';
      warn.textContent = `⚠ ${debuffs.moodLine}`;
      body.appendChild(warn);
    }

    if (statusMsg) {
      const note = document.createElement('div');
      note.className = 'af-pill';
      note.style.cssText = 'border-color:#fde047;background:rgba(36,48,20,0.92);color:#fef9c3;';
      note.textContent = statusMsg;
      body.appendChild(note);
    }

    const listPanel = document.createElement('div');
    listPanel.className = 'rr-panel';
    listPanel.innerHTML = '<h4>Запасы в рюкзаке (нажмите, чтобы съесть или выпить):</h4>';

    const edibles = state.inventory.filter(
      (i) => i.category === 'food' && i.storedIn === 'backpack' && i.quantity > 0,
    );

    if (edibles.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:12.5px;color:#fef3c7;padding:6px 0;';
      empty.textContent = 'Запасы еды и воды закончились! Загляните в магазин «Клёвый» за провизией.';
      listPanel.appendChild(empty);
    } else {
      const grid = document.createElement('div');
      grid.className = 'af-grid-2';
      for (const item of edibles) {
        const def = catalogs.shop.campingAndFood.find((f) => f.id === item.itemId);
        const eff: string[] = [];
        if (def?.hungerRestore) eff.push(`+${def.hungerRestore}% еда`);
        if (def?.thirstRestore) eff.push(`+${def.thirstRestore}% вода`);
        if (def?.energyRestore) eff.push(`+${def.energyRestore}% бодр.`);

        const card = document.createElement('div');
        card.style.cssText =
          'background:rgba(35,23,12,0.82);border:1px solid #9c7244;border-radius:6px;padding:8px;display:flex;align-items:center;gap:8px;';
        const thumb = document.createElement('div');
        thumb.className = 'rr-showcase';
        thumb.style.cssText = 'width:54px;height:54px;flex-shrink:0;padding:2px;overflow:hidden;';
        thumb.innerHTML = renderShopItemArt('food', item.itemId, def?.image, def?.name);

        const info = document.createElement('div');
        info.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;';
        info.innerHTML = `
          <div style="font-size:12px;font-weight:800;color:#fef3c7;">${def?.name ?? item.itemId} <span style="color:#fde047;">×${item.quantity}</span></div>
          <div style="font-size:10.5px;color:#d9f99d;">${eff.join(' · ')}</div>
        `;
        const useBtn = document.createElement('button');
        useBtn.className = 'rr-green-btn';
        useBtn.style.padding = '3px 9px';
        const isDrink = item.itemId.startsWith('drink_') || (def?.thirstRestore ?? 0) > (def?.hungerRestore ?? 0);
        useBtn.textContent = isDrink ? 'Выпить' : 'Съесть';
        useBtn.onclick = () => {
          const res = eatFood(state, item.itemId, catalogs.shop);
          statusMsg = res.ok ? res.message : 'Не удалось употребить.';
          onChange();
          render();
        };
        info.appendChild(useBtn);
        card.append(thumb, info);
        grid.appendChild(card);
      }
      listPanel.appendChild(grid);
    }
    body.appendChild(listPanel);

    const footer = document.createElement('div');
    footer.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;';
    const shopBtn = document.createElement('button');
    shopBtn.className = 'rr-green-btn';
    shopBtn.textContent = `🛒 Купить еду и воду (👛 ${state.player.money} ₽)`;
    shopBtn.onclick = () => { backdrop.remove(); onOpenShopFood(); };

    const bpBtn = document.createElement('button');
    bpBtn.className = 'af-wood-btn';
    bpBtn.textContent = '🎒 Открыть рюкзак';
    bpBtn.onclick = () => { backdrop.remove(); onOpenBackpack(); };

    footer.append(shopBtn, bpBtn);
    body.appendChild(footer);
    hydrateArtFrames(body);
  }

  function close(): void {
    backdrop.remove();
    onClose();
  }

  exitBtn.onclick = close;
  backdrop.onclick = (e) => { if (e.target === backdrop) close(); };

  render();
  return () => backdrop.remove();
}
