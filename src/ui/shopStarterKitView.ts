/**
 * Daily Starter Kit chooser panel inside Shop «Клёвый»:
 * lets the player inspect and claim one of the two daily kits (float angler or feeder angler).
 */
import {
  getDailyStarterKitPresets,
  getItemName,
  hasWorkingRodForStarterKit,
} from '../core/inventory';
import type { DailyStarterKitId, GameCatalogs, GameState } from '../core/types';
import { enqueueAssetPreload } from '../renderer/assetPreloader';
import { renderShopItemArt } from './shopArt';

export function createStarterKitPickerElement(params: {
  state: GameState;
  catalogs: GameCatalogs;
  busy: boolean;
  kitReady: boolean;
  onClaim: (kitId: DailyStarterKitId) => void;
  onBack: () => void;
}): HTMLElement {
  const { state, catalogs, busy, kitReady, onClaim, onBack } = params;
  const presets = getDailyStarterKitPresets(catalogs.shop);
  enqueueAssetPreload(
    presets.map((k) => k.grantRodIfNoneWorking.image),
    { priority: 'high' },
  );

  const wrap = document.createElement('div');
  wrap.className = 'rr-kit-picker';

  const topBar = document.createElement('div');
  topBar.className = 'rr-kit-topbar';

  const titleBox = document.createElement('div');
  titleBox.innerHTML = `
    <div class="rr-kit-title">🎁 Ежедневный базовый набор</div>
    <div class="rr-kit-subtitle">В день можно взять только один из наборов: поплавочника или фидериста.</div>
  `;

  const backBtn = document.createElement('button');
  backBtn.className = 'af-wood-btn';
  backBtn.textContent = '← К товарам';
  backBtn.onclick = onBack;

  topBar.append(titleBox, backBtn);

  const grid = document.createElement('div');
  grid.className = 'rr-kit-grid';

  for (const kit of presets) {
    const card = document.createElement('div');
    card.className = 'rr-panel rr-kit-card';

    const icon = kit.id === 'feeder' ? '🔔' : '🎣';
    const hasRod = hasWorkingRodForStarterKit(state, catalogs.shop, kit);
    const rod = kit.grantRodIfNoneWorking;

    const head = document.createElement('div');
    head.className = 'rr-kit-card-head';
    head.innerHTML = `<span class="rr-kit-card-title">${icon} ${kit.name}</span>`;

    const showcase = document.createElement('div');
    showcase.className = 'rr-showcase rr-kit-showcase';
    showcase.innerHTML = renderShopItemArt('rod', rod.id, rod.image, rod.name);

    const desc = document.createElement('div');
    desc.className = 'rr-kit-desc';
    desc.textContent = kit.description;

    const rodBadge = document.createElement('div');
    rodBadge.className = hasRod ? 'rr-kit-rod-note' : 'rr-kit-rod-bonus';
    rodBadge.textContent = hasRod
      ? 'Удилище этого класса уже есть — выдаются расходники'
      : `✨ + ${rod.name} (${rod.maxLoadKg} кг · ${rod.castRangeMeters} м)`;

    const list = document.createElement('ul');
    list.className = 'rr-kit-items';
    for (const entry of kit.guaranteedItems) {
      const li = document.createElement('li');
      const itemName = getItemName(catalogs.shop, entry.category, entry.id);
      li.textContent = entry.qty > 1 ? `${itemName} ×${entry.qty}` : itemName;
      list.appendChild(li);
    }

    const claimBtn = document.createElement('button');
    claimBtn.className = 'rr-green-btn rr-kit-claim-btn';
    claimBtn.disabled = busy || !kitReady;
    claimBtn.textContent = kitReady ? `Взять: ${kit.name}` : 'Набор сегодня уже получен';
    claimBtn.onclick = () => onClaim(kit.id);

    card.append(head, showcase, desc, rodBadge, list, claimBtn);
    grid.appendChild(card);
  }

  wrap.append(topBar, grid);
  return wrap;
}
