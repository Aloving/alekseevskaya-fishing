/**
 * Compact Russian Fishing 1.6 Classic Inventory Modal ("Инвентарь").
 * Faithful single-screen window combining:
 * - Main Tackle Assembly view (rod showcase + "достать", 4 callout boxes, listbox + preview, tackle box cycler)
 * - Groundbait Assembler sub-view (triggered by the 3 groundbait cups button)
 * - "Разное" sub-view (Food/Water, Tools, Tackle Tune, Backpack/Cabin Chest)
 */
import { computeRigStrengths } from '../core/inventory';
import type { GameCatalogs, GameState } from '../core/types';
import { hydrateArtFrames, preloadTackleAssets } from '../renderer/assetPreloader';
import { buildGroundbaitPanel, type GroundbaitDraftState } from './groundbaitPanel';
import { renderGroundbaitCupsIconSvg } from './inventoryArt';
import { buildInventoryMiscView } from './inventoryMiscView';
import { buildInventoryTackleView, type TackleViewState } from './inventoryTackleView';

type InventoryMode = 'tackle' | 'groundbait' | 'misc';

export function openInventoryModal(params: {
  root: HTMLElement;
  state: GameState;
  catalogs: GameCatalogs;
  focusGroundbait?: boolean;
  onOpenTackleTune?: () => void;
  onOpenShopFood?: () => void;
  onOpenShopGroundbait?: () => void;
  onChange: () => void;
  onClose: () => void;
}): () => void {
  const {
    root,
    state,
    catalogs,
    focusGroundbait,
    onOpenTackleTune,
    onOpenShopFood,
    onOpenShopGroundbait,
    onChange,
    onClose,
  } = params;

  let mode: InventoryMode = focusGroundbait ? 'groundbait' : 'tackle';
  let statusText = '';
  const tackleView: TackleViewState = {
    viewedSlot: state.activeSlotIndex,
    activeCategory: 'bait',
    selectedKey: '',
  };
  const gbDraft: GroundbaitDraftState = {
    baseItemId: '',
    additiveBaitId: '',
    flavorId: '',
    statusMsg: '',
    statusIsError: false,
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'af-modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'rr-inv-modal';

  const titlebar = document.createElement('div');
  titlebar.className = 'rr-inv-titlebar';
  const titleLeft = document.createElement('span');
  const titleRight = document.createElement('div');
  titleRight.className = 'rr-inv-title-meta';
  titlebar.append(titleLeft, titleRight);

  const shell = document.createElement('div');
  shell.className = 'rr-inv-shell';
  modal.append(titlebar, shell);
  backdrop.appendChild(modal);
  root.appendChild(backdrop);

  function close(): void {
    backdrop.remove();
    onClose();
  }

  function takeRodInHand(slotIdx: 0 | 1 | 2): void {
    const slot = state.rigSlots[slotIdx];
    const strengths = computeRigStrengths(slot, state.inventory, catalogs.shop);
    state.activeSlotIndex = slotIdx;
    onChange();
    if (!strengths) {
      statusText = `Слот #${slotIdx + 1} выбран, но для заброса нужны удилище и леска!`;
      if (!slot.lineInstanceId) tackleView.activeCategory = 'line';
      render();
      return;
    }
    close();
  }

  function render(): void {
    shell.innerHTML = '';
    const modeSuffix = mode === 'groundbait' ? ' — Прикормка' : mode === 'misc' ? ' — Разное' : '';
    titleLeft.textContent = `Инвентарь${modeSuffix}`;
    titleRight.textContent = `Удочка в руках: #${state.activeSlotIndex + 1} · 👛 ${state.player.money} ₽`;

    const refresh = (): void => {
      onChange();
      render();
    };

    if (mode === 'tackle') {
      shell.appendChild(
        buildInventoryTackleView({
          state,
          catalogs,
          view: tackleView,
          onStatus: (msg) => { statusText = msg; },
          onTakeRodInHand: takeRodInHand,
          onOpenTackleTune: onOpenTackleTune
            ? () => { backdrop.remove(); onOpenTackleTune(); }
            : undefined,
          onMutated: refresh,
          onRedraw: render,
        }),
      );
    } else if (mode === 'groundbait') {
      const sub = document.createElement('div');
      sub.className = 'rr-inv-subview';
      sub.appendChild(
        buildGroundbaitPanel({
          state,
          catalogs,
          draft: gbDraft,
          highlighted: Boolean(focusGroundbait),
          onOpenShopGroundbait: onOpenShopGroundbait
            ? () => { backdrop.remove(); onOpenShopGroundbait(); }
            : undefined,
          onMutated: refresh,
        }),
      );
      shell.appendChild(sub);
    } else {
      shell.appendChild(
        buildInventoryMiscView({
          state,
          catalogs,
          onStatus: (msg) => { statusText = msg; },
          onOpenShopFood: onOpenShopFood
            ? () => { backdrop.remove(); onOpenShopFood(); }
            : undefined,
          onOpenTackleTune: onOpenTackleTune
            ? () => { backdrop.remove(); onOpenTackleTune(); }
            : undefined,
          onMutated: refresh,
        }),
      );
    }

    // Bottom footer strip matching ref_inventory.jpg (3 Groundbait Cups + Разное + Выход)
    const footer = document.createElement('div');
    footer.className = 'rr-inv-footer';

    const statusEl = document.createElement('div');
    statusEl.className = 'rr-inv-status';
    statusEl.textContent = statusText || 'Клик по окошку слева — выбрать категорию · Двойной клик в списке — привязать';

    const rightBox = document.createElement('div');
    rightBox.className = 'rr-inv-footer-right';

    const totalBalls = state.preparedGroundbaits.reduce((s, m) => s + m.portions, 0);
    const chumBtn = document.createElement('button');
    chumBtn.className = mode === 'groundbait' ? 'rr-inv-chum-btn active' : 'rr-inv-chum-btn';
    chumBtn.title = mode === 'groundbait' ? 'Вернуться к сборке снастей' : 'Прикормка — замешать и выбрать';
    chumBtn.innerHTML = `${renderGroundbaitCupsIconSvg()}<span class="rr-inv-chum-badge">${totalBalls > 0 ? `×${totalBalls}` : '+'}</span>`;
    chumBtn.onclick = () => {
      mode = mode === 'groundbait' ? 'tackle' : 'groundbait';
      render();
    };

    const btnStack = document.createElement('div');
    btnStack.className = 'rr-inv-btn-stack';

    const miscBtn = document.createElement('button');
    miscBtn.className = 'rr-green-btn';
    miscBtn.innerHTML = mode === 'tackle' ? '<span>Разное</span><span>▸</span>' : '<span>◂ Снасти</span><span></span>';
    miscBtn.onclick = () => {
      mode = mode === 'tackle' ? 'misc' : 'tackle';
      render();
    };

    const exitBtn = document.createElement('button');
    exitBtn.className = 'rr-green-btn';
    exitBtn.innerHTML = '<span>Выход</span><span>▸</span>';
    exitBtn.onclick = close;

    btnStack.append(miscBtn, exitBtn);
    rightBox.append(chumBtn, btnStack);
    footer.append(statusEl, rightBox);
    shell.appendChild(footer);
    hydrateArtFrames(shell);
  }

  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };

  preloadTackleAssets(state, catalogs, 'high');
  render();
  return () => backdrop.remove();
}
