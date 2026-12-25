/**
 * Super-inventory & state mutator panel for the dev-only Lab.
 * All mutations delegate to pure src/testkit/stateMutations helpers.
 */
import type { GameCatalogs, GameState, ItemCategory } from '../core/types';
import {
  clearInventory,
  clearKeepnet,
  grantItem,
  grantSuperInventory,
  listCatalogItems,
  makeKeepnetFish,
  resetDailyKit,
  setCabinUpgrades,
  setMoney,
  setNeeds,
  setSimTime,
} from '../testkit';

const CATEGORY_LABELS: Readonly<Record<ItemCategory, string>> = {
  rod: 'Удилища',
  reel: 'Катушки',
  line: 'Лески',
  leader: 'Поводки',
  float: 'Поплавки',
  feeder_weight: 'Кормушки/грузы',
  bite_alarm: 'Сигнализаторы',
  feeder_gum: 'Фидергам',
  hook: 'Крючки',
  tool: 'Приборы',
  bait: 'Наживки/блёсны',
  groundbait: 'Прикормка',
  food: 'Еда и вода',
  camp: 'Кемпинг',
};

function makeBtn(label: string, onClick: () => void, cls = 'lab-btn'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

export class SuperInventoryPanel {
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
    title.textContent = 'Супер-инвентарь и мир';
    this.element.appendChild(title);

    // Quick macro actions
    const quick = document.createElement('div');
    quick.className = 'lab-btn-grid';
    quick.append(
      makeBtn('🎒 Выдать супер-инвентарь', () =>
        this.hooks.mutate((s) => { grantSuperInventory(s, this.catalogs); return 'Выдан супер-инвентарь.'; }),
      'lab-btn lab-btn-accent'),
      makeBtn('Все улучшения дома', () =>
        this.hooks.mutate((s) => { setCabinUpgrades(s, this.catalogs, 'all'); return 'Открыты все улучшения дома.'; })),
      makeBtn('Сбросить дневной набор', () =>
        this.hooks.mutate((s) => { resetDailyKit(s); return 'Дневной набор снова доступен.'; })),
      makeBtn('Очистить рюкзак', () =>
        this.hooks.mutate((s) => { clearInventory(s); return 'Рюкзак очищен.'; })),
      makeBtn('Очистить садок', () =>
        this.hooks.mutate((s) => { clearKeepnet(s); return 'Садок очищен.'; })),
    );
    this.element.appendChild(quick);

    // Money
    const moneyInput = Object.assign(document.createElement('input'), { type: 'number', value: '50000', min: '0', className: 'lab-input' });
    this.element.appendChild(this.makeInline('Деньги ₽', moneyInput, makeBtn('Задать', () => {
      const val = Number(moneyInput.value) || 0;
      this.hooks.mutate((s) => { setMoney(s, val); return `Баланс: ${Math.max(0, Math.round(val))} ₽`; });
    })));

    // Time
    const dayInput = Object.assign(document.createElement('input'), { type: 'number', value: '1', min: '1', className: 'lab-input lab-input-sm' });
    const hourInput = Object.assign(document.createElement('input'), { type: 'number', value: '6', min: '0', max: '23.5', step: '0.5', className: 'lab-input lab-input-sm' });
    const timeRow = document.createElement('div');
    timeRow.className = 'lab-inline';
    timeRow.append(dayInput, hourInput, makeBtn('Время', () => {
      this.hooks.mutate((s) => {
        setSimTime(s, Number(dayInput.value) || 1, Number(hourInput.value) || 0);
        return `Время: д${Math.max(1, Math.floor(Number(dayInput.value) || 1))} ${Number(hourInput.value) || 0}ч`;
      });
    }));
    this.element.appendChild(this.makeLabel('День / час', timeRow));

    // Needs sliders
    const hunger = this.makeRange(100);
    const energy = this.makeRange(100);
    const thirst = this.makeRange(100);
    this.element.append(
      this.makeLabel('Сытость / бодрость / жажда', this.wrap(hunger.el, energy.el, thirst.el)),
      makeBtn('Применить нужды', () => this.hooks.mutate((s) => {
        setNeeds(s, { hunger: Number(hunger.el.value), energy: Number(energy.el.value), thirst: Number(thirst.el.value) });
        return 'Нужды обновлены.';
      })),
    );

    // Arbitrary item grant
    const allItems = listCatalogItems(this.catalogs);
    const cats = Array.from(new Set(allItems.map((i) => i.category)));
    const catSelect = document.createElement('select');
    catSelect.className = 'lab-select';
    for (const c of cats) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = CATEGORY_LABELS[c];
      catSelect.appendChild(opt);
    }
    const itemSelect = document.createElement('select');
    itemSelect.className = 'lab-select';
    const qtyInput = Object.assign(document.createElement('input'), { type: 'number', value: '1', min: '1', max: '999', className: 'lab-input lab-input-sm' });
    const refillItems = (): void => {
      const selCat = catSelect.value as ItemCategory;
      itemSelect.innerHTML = '';
      for (const ref of allItems.filter((i) => i.category === selCat)) {
        const o = document.createElement('option');
        o.value = ref.itemId;
        o.textContent = ref.name;
        itemSelect.appendChild(o);
      }
    };
    catSelect.addEventListener('change', refillItems);
    refillItems();

    const grant = (storedIn: 'backpack' | 'cabin_chest'): void => {
      const cat = catSelect.value as ItemCategory;
      const id = itemSelect.value;
      const qty = Math.max(1, Number(qtyInput.value) || 1);
      this.hooks.mutate((s) => {
        const res = grantItem(s, this.catalogs, cat, id, qty, { storedIn });
        return res.ok ? `Добавлено: ${cat}:${id} ×${qty} (${storedIn})` : `Ошибка: ${res.reason}`;
      });
    };
    const grantBtns = document.createElement('div');
    grantBtns.className = 'lab-btn-row';
    grantBtns.append(makeBtn('В рюкзак', () => grant('backpack')), makeBtn('В сундук', () => grant('cabin_chest')));
    this.element.append(this.makeLabel('Выдать предмет', catSelect), itemSelect, this.makeInline('Кол-во', qtyInput, grantBtns));

    // Keepnet fish spawner
    const spSelect = document.createElement('select');
    spSelect.className = 'lab-select';
    for (const sp of this.catalogs.species) {
      const o = document.createElement('option');
      o.value = sp.id;
      o.textContent = `${sp.name} (${sp.minWeightKg}–${sp.maxWeightKg} кг)`;
      spSelect.appendChild(o);
    }
    const weightInput = Object.assign(document.createElement('input'), { type: 'number', value: '1.2', min: '0.02', step: '0.1', className: 'lab-input lab-input-sm' });
    const smokedCheck = Object.assign(document.createElement('input'), { type: 'checkbox' });
    const smokedWrap = document.createElement('label');
    smokedWrap.className = 'lab-check';
    smokedWrap.append(smokedCheck, ' копч.');
    const fishRow = document.createElement('div');
    fishRow.className = 'lab-inline';
    fishRow.append(weightInput, smokedWrap, makeBtn('Добавить рыбу', () => {
      const speciesId = spSelect.value;
      const weightKg = Number(weightInput.value) || 0.5;
      const smoked = smokedCheck.checked;
      this.hooks.mutate((s) => {
        const res = makeKeepnetFish(s, this.catalogs, { speciesId, weightKg, smoked });
        return res.ok ? `В садок: ${speciesId} ${weightKg} кг${smoked ? ' (копч.)' : ''}` : `Ошибка: ${res.reason}`;
      });
    }));
    this.element.append(this.makeLabel('Добавить рыбу в садок', spSelect), fishRow);
  }

  private makeRange(initial: number): { el: HTMLInputElement } {
    const el = Object.assign(document.createElement('input'), {
      type: 'range',
      min: '0',
      max: '100',
      value: String(initial),
      className: 'lab-range',
    });
    return { el };
  }

  private wrap(...nodes: HTMLElement[]): HTMLElement {
    const d = document.createElement('div');
    d.className = 'lab-sliders';
    d.append(...nodes);
    return d;
  }

  private makeLabel(text: string, child: HTMLElement): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'lab-field';
    const lbl = document.createElement('div');
    lbl.className = 'lab-sublabel';
    lbl.textContent = text;
    wrap.append(lbl, child);
    return wrap;
  }

  private makeInline(text: string, input: HTMLElement, action: HTMLElement): HTMLElement {
    const row = document.createElement('div');
    row.className = 'lab-inline';
    row.append(input, action);
    return this.makeLabel(text, row);
  }
}
