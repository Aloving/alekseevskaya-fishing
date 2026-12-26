/**
 * Event & Scenario Trigger Panel for the dev-only Lab:
 * 1-click triggers for live fight physics, snags, sunken junk, weekly bounty trophies,
 * and flavored groundbait mixes (all mutations delegate to pure src/testkit/eventTriggers).
 */
import type { GameCatalogs, GameState } from '../core/types';
import {
  craftLabGroundbait,
  grantWeeklyBountyTrophies,
  triggerHookedFish,
  triggerSnagState,
  triggerSunkenJunk,
} from '../testkit';

function makeBtn(label: string, onClick: () => void, cls = 'lab-btn'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

export class EventTriggerPanel {
  readonly element: HTMLElement;

  constructor(
    private readonly catalogs: GameCatalogs,
    private readonly hooks: {
      readonly mutate: (fn: (state: GameState) => string | void) => void;
    },
  ) {
    this.element = document.createElement('section');
    this.element.className = 'lab-card';
    this.build();
  }

  private build(): void {
    const title = document.createElement('h3');
    title.className = 'lab-card-title';
    title.textContent = 'Симулятор событий и механик';
    this.element.appendChild(title);

    // 1. Instant fight trigger (rod/blank/drag comparison)
    const spSelect = document.createElement('select');
    spSelect.className = 'lab-select';
    for (const sp of this.catalogs.species) {
      const o = document.createElement('option');
      o.value = sp.id;
      o.textContent = `${sp.name} (троф. ≥ ${sp.trophyWeightKg} кг)`;
      if (sp.id === 'burbot') o.selected = true;
      spSelect.appendChild(o);
    }
    const wInput = Object.assign(document.createElement('input'), {
      type: 'number',
      value: '2.5',
      min: '0.05',
      step: '0.25',
      className: 'lab-input lab-input-sm',
    });
    const fightRow = document.createElement('div');
    fightRow.className = 'lab-inline';
    fightRow.append(
      wInput,
      makeBtn('⚡ Зацепить сейчас', () => {
        const speciesId = spSelect.value;
        const weightKg = Number(wInput.value) || 1.5;
        this.hooks.mutate((s) => {
          const res = triggerHookedFish(s, this.catalogs, s.activeSlotIndex, { speciesId, weightKg });
          return res.ok ? `Вываживание [сл.${s.activeSlotIndex + 1}]: ${res.label}` : `Ошибка: ${res.reason}`;
        });
      }, 'lab-btn lab-btn-accent'),
    );
    this.element.append(this.makeLabel('Тест вываживания (активный слот)', spSelect), fightRow);

    // 2. Instant snag, sunken junk, and weekly bounty trophies
    const actions = document.createElement('div');
    actions.className = 'lab-btn-grid';
    actions.append(
      makeBtn('🌿 Зацеп: коряга', () =>
        this.hooks.mutate((s) => {
          const r = triggerSnagState(s, s.activeSlotIndex, 'snag');
          return `Спровоцирован зацеп [сл.${s.activeSlotIndex + 1}]: ${r.label}`;
        })),
      makeBtn('🌱 Зацеп: берег', () =>
        this.hooks.mutate((s) => {
          const r = triggerSnagState(s, s.activeSlotIndex, 'shore');
          return `Спровоцирован зацеп [сл.${s.activeSlotIndex + 1}]: ${r.label}`;
        })),
      makeBtn('🥾 Мусор: сапог', () =>
        this.hooks.mutate((s) => {
          triggerSunkenJunk(s, s.activeSlotIndex, 'old_boot');
          return `Подцеплен старый сапог [сл.${s.activeSlotIndex + 1}]`;
        })),
      makeBtn('🛞 Мусор: покрышка', () =>
        this.hooks.mutate((s) => {
          triggerSunkenJunk(s, s.activeSlotIndex, 'old_tire');
          return `Подцеплена покрышка [сл.${s.activeSlotIndex + 1}]`;
        })),
      makeBtn('🏆 Трофеи под все заказы', () =>
        this.hooks.mutate((s) => {
          const n = grantWeeklyBountyTrophies(s, this.catalogs, { includeSmokedSample: true });
          return `Выдано ${n} рыб под заказы недели (+1 копч.)`;
        }), 'lab-btn lab-btn-accent'),
    );
    this.element.appendChild(actions);

    // 3. Instant flavored groundbait mix
    const flavorSel = document.createElement('select');
    flavorSel.className = 'lab-select';
    for (const fl of this.catalogs.shop.groundbaitFlavors ?? []) {
      const o = document.createElement('option');
      o.value = fl.id;
      o.textContent = fl.name;
      flavorSel.appendChild(o);
    }
    const chumRow = document.createElement('div');
    chumRow.className = 'lab-inline';
    chumRow.append(
      flavorSel,
      makeBtn('🥣 Замешать', () => {
        const flavorId = flavorSel.value || null;
        this.hooks.mutate((s) => {
          const res = craftLabGroundbait(s, this.catalogs, 'gb_breadcrumbs', flavorId, 'maggot');
          return res.ok ? `Замешан прикорм (${flavorId ?? 'база'})` : `Ошибка: ${res.message}`;
        });
      }),
    );
    this.element.appendChild(this.makeLabel('Быстрый замес прикорма', chumRow));
  }

  private makeLabel(text: string, child: HTMLElement): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'lab-field';
    const l = document.createElement('div');
    l.className = 'lab-field-label';
    l.textContent = text;
    wrap.append(l, child);
    return wrap;
  }
}
