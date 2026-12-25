/**
 * Left sidebar for the dev-only Lab: modules, fishing spot selector, presets, and manual chains.
 */
import type { GameCatalogs } from '../core/types';
import { listFishingSpots, loadLabPresets } from '../testkit';
import { LAB_CHAINS } from './labChains';
import { LAB_MODULES, type LabModuleDef } from './labModules';

export class LabSidebar {
  readonly element: HTMLElement;
  private readonly spotSelect: HTMLSelectElement;
  private readonly presetSelect: HTMLSelectElement;
  private readonly moduleButtons = new Map<string, HTMLButtonElement>();
  private readonly chainStepsEl: HTMLElement;
  private readonly hintEl: HTMLElement;

  constructor(
    catalogs: GameCatalogs,
    private readonly hooks: {
      readonly onSelectModule: (mod: LabModuleDef) => void;
      readonly onApplyPreset: (presetId: string) => void;
      readonly onSelectSpot: (spotId: string) => void;
      readonly onLaunchChainStep: (moduleId: string, label: string, hint: string) => void;
    },
  ) {
    this.element = document.createElement('aside');
    this.element.className = 'lab-sidebar';

    const header = document.createElement('div');
    header.className = 'lab-brand';
    header.textContent = 'Лаборатория (офлайн)';
    this.element.appendChild(header);

    // Presets
    const presetCard = document.createElement('section');
    presetCard.className = 'lab-card';
    const presetTitle = document.createElement('h3');
    presetTitle.className = 'lab-card-title';
    presetTitle.textContent = 'Пресет состояния';
    this.presetSelect = document.createElement('select');
    this.presetSelect.className = 'lab-select';
    for (const p of loadLabPresets()) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.name;
      o.title = p.description;
      this.presetSelect.appendChild(o);
    }
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'lab-btn lab-btn-accent';
    applyBtn.textContent = 'Применить';
    applyBtn.addEventListener('click', () => this.hooks.onApplyPreset(this.presetSelect.value));
    const pRow = document.createElement('div');
    pRow.className = 'lab-inline';
    pRow.append(this.presetSelect, applyBtn);
    presetCard.append(presetTitle, pRow);
    this.element.appendChild(presetCard);

    // Fishing spot picker
    const spotCard = document.createElement('section');
    spotCard.className = 'lab-card';
    const spotTitle = document.createElement('h3');
    spotTitle.className = 'lab-card-title';
    spotTitle.textContent = 'Водоём';
    this.spotSelect = document.createElement('select');
    this.spotSelect.className = 'lab-select';
    for (const sp of listFishingSpots(catalogs)) {
      const o = document.createElement('option');
      o.value = sp.id;
      o.textContent = sp.name;
      this.spotSelect.appendChild(o);
    }
    this.spotSelect.addEventListener('change', () => this.hooks.onSelectSpot(this.spotSelect.value));
    spotCard.append(spotTitle, this.spotSelect);
    this.element.appendChild(spotCard);

    // Grouped modules
    const modCard = document.createElement('section');
    modCard.className = 'lab-card';
    const groups: readonly LabModuleDef['group'][] = ['Экраны', 'Снаряжение', 'База и мир', 'Игра целиком'];
    for (const group of groups) {
      const gTitle = document.createElement('div');
      gTitle.className = 'lab-sublabel';
      gTitle.textContent = group;
      modCard.appendChild(gTitle);
      const list = document.createElement('div');
      list.className = 'lab-mod-list';
      for (const mod of LAB_MODULES.filter((m) => m.group === group)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lab-mod-btn';
        b.textContent = mod.title;
        b.title = mod.hint;
        b.addEventListener('click', () => this.hooks.onSelectModule(mod));
        this.moduleButtons.set(mod.id, b);
        list.appendChild(b);
      }
      modCard.appendChild(list);
    }
    this.hintEl = document.createElement('p');
    this.hintEl.className = 'lab-hint';
    modCard.appendChild(this.hintEl);
    this.element.appendChild(modCard);

    // Guided chains
    const chainCard = document.createElement('section');
    chainCard.className = 'lab-card';
    const chainTitle = document.createElement('h3');
    chainTitle.className = 'lab-card-title';
    chainTitle.textContent = 'Цепочки (стыки)';
    const chainSelect = document.createElement('select');
    chainSelect.className = 'lab-select';
    for (const c of LAB_CHAINS) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.name;
      chainSelect.appendChild(o);
    }
    this.chainStepsEl = document.createElement('div');
    this.chainStepsEl.className = 'lab-chain-steps';
    const renderChain = (): void => {
      const chain = LAB_CHAINS.find((c) => c.id === chainSelect.value) ?? LAB_CHAINS[0]!;
      this.chainStepsEl.innerHTML = '';
      const desc = document.createElement('div');
      desc.className = 'lab-hint';
      desc.textContent = chain.description;
      this.chainStepsEl.appendChild(desc);
      chain.steps.forEach((step, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lab-btn lab-chain-btn';
        btn.textContent = `▶ Шаг ${idx + 1}: ${step.label}`;
        btn.title = step.checkHint;
        btn.addEventListener('click', () =>
          this.hooks.onLaunchChainStep(step.moduleId, `Шаг ${idx + 1}: ${step.label}`, step.checkHint),
        );
        this.chainStepsEl.appendChild(btn);
      });
    };
    chainSelect.addEventListener('change', renderChain);
    renderChain();
    chainCard.append(chainTitle, chainSelect, this.chainStepsEl);
    this.element.appendChild(chainCard);
  }

  getSelectedSpotId(): string {
    return this.spotSelect.value;
  }

  setActiveModule(mod: LabModuleDef, overrideHint?: string): void {
    for (const [id, btn] of this.moduleButtons) {
      btn.classList.toggle('active', id === mod.id);
    }
    this.hintEl.textContent = overrideHint ?? mod.hint;
  }
}
