/**
 * Data-driven Shop catalog adapter for the Russian Fishing 1.6 Shop modal.
 * Maps GameCatalogs.shop into typed ShopEntry rows per wooden category tile.
 */
import type { GameCatalogs, GameState, ItemCategory } from '../core/types';
import { SHOP_ICON_BAIT, SHOP_ICON_HOOK } from './shopTabIcons';

export type ShopTab =
  | 'rods'
  | 'reels'
  | 'lines'
  | 'leaders'
  | 'hooks'
  | 'baits'
  | 'groundbaits'
  | 'food'
  | 'camp';

export interface ShopEntry {
  readonly id: string;
  readonly category: ItemCategory;
  readonly name: string;
  readonly price: number;
  readonly spec: string;
  readonly desc: string;
  readonly image?: string;
  readonly alreadyOwned?: boolean;
}

export const SHOP_TABS: readonly { id: ShopTab; icon: string; label: string }[] = [
  { id: 'rods', icon: '🎣', label: 'Удилища' },
  { id: 'reels', icon: '⚙️', label: 'Катушки' },
  { id: 'lines', icon: '🧵', label: 'Лески' },
  { id: 'leaders', icon: '🔗', label: 'Поводки' },
  { id: 'hooks', icon: SHOP_ICON_HOOK, label: 'Крючки/Приб.' },
  { id: 'baits', icon: SHOP_ICON_BAIT, label: 'Наживки' },
  { id: 'groundbaits', icon: '🥣', label: 'Прикорм' },
  { id: 'food', icon: '🍖', label: 'Еда и вода' },
  { id: 'camp', icon: '⛺', label: 'Кемпинг' },
];

export function getShopEntriesForTab(
  tab: ShopTab,
  state: GameState,
  catalogs: GameCatalogs,
): ShopEntry[] {
  const s = catalogs.shop;
  switch (tab) {
    case 'rods':
      return s.rods.map((r) => ({
        id: r.id, category: 'rod', name: r.name, price: r.price,
        spec: `${r.maxLoadKg} кг · ${r.lengthMeters} м`,
        desc: `Тип: ${r.type}. Дальность заброса до ${r.castRangeMeters} м.`,
        image: r.image,
      }));
    case 'reels':
      return s.reels.map((r) => ({
        id: r.id, category: 'reel', name: r.name, price: r.price,
        spec: `Фрикцион ${r.dragPowerKg} кг`,
        desc: `Скорость вымотки: ${r.retrieveSpeedMps} м/с.`,
        image: r.image,
      }));
    case 'lines':
      return s.lines.map((l) => ({
        id: l.id, category: 'line', name: l.name, price: l.price,
        spec: `${l.breakLoadKg} кг · ${l.diameterMm} мм`,
        desc: `Размотка ${l.lengthMeters} м. Чем тоньше диаметр — тем меньше боится осторожная рыба.`,
        image: l.image,
      }));
    case 'leaders':
      return s.leaders.map((l) => ({
        id: l.id, category: 'leader', name: l.name, price: l.price,
        spec: `${l.breakLoadKg} кг · ${l.diameterMm} мм`,
        desc: l.antiBiteOff ? 'Защищает от перекуса щукой!' : 'Защищает основную леску и удилище при зацепе.',
        image: l.image,
      }));
    case 'hooks':
      return s.hooksAndTools.map((h) => {
        const isTool = h.id.startsWith('tool_');
        return {
          id: h.id, category: isTool ? 'tool' : 'hook', name: h.name, price: h.price,
          spec: isTool ? 'Прибор' : `№${h.size ?? 6}`,
          desc: h.snagEscapeBonus
            ? `Повышает шанс спасти снасть из коряги на +${Math.round(h.snagEscapeBonus * 100)}%.`
            : isTool
              ? `Эхолот: радиус разведки ${Math.round((h.revealRadiusNorm ?? 0.06) * 100)}%${h.showsSnags ? ', видит 3D-коряги!' : ''}.`
              : h.weedless ? 'Незацепляйка: на 65% меньше зацепов в коряжнике.' : 'Надёжный универсальный крючок.',
          image: h.image,
        };
      });
    case 'baits':
      return s.baits.map((b) => ({
        id: b.id, category: 'bait', name: `${b.name} (×${b.packQty})`, price: b.price,
        spec: b.shelfLifeGameHours ? `${b.category} · ×${b.packQty} · ⏳ ${b.shelfLifeGameHours} ч` : `${b.category} · ×${b.packQty}`,
        desc: b.shelfLifeGameHours
          ? `Живец — хранится ${b.shelfLifeGameHours} игровых ч., затем портится. Также можно сделать из мелкой рыбы в садке.`
          : b.isOrganic
            ? 'Натуральная наживка — расходуется при поклёвке.'
            : 'Многоразовая искусственная приманка.',
        image: b.image,
      }));
    case 'groundbaits':
      return s.groundbaits.map((g) => ({
        id: g.id, category: 'groundbait', name: g.name, price: g.price,
        spec: `~${g.durationGameHours} ч`,
        desc: `Целевые виды: ${g.targetSpecies.map((id) => catalogs.speciesMap[id]?.name ?? id).join(', ')}.`,
        image: g.image,
      }));
    case 'food':
      return s.campingAndFood
        .filter((f) => !f.permanentTool && f.price > 0)
        .map((f) => {
          const parts: string[] = [];
          if (f.hungerRestore) parts.push(`+${f.hungerRestore}% еда`);
          if (f.thirstRestore) parts.push(`+${f.thirstRestore}% вода`);
          if (f.energyRestore) parts.push(`+${f.energyRestore}% бодр.`);
          return {
            id: f.id, category: 'food', name: f.name, price: f.price,
            spec: parts.join(' · '),
            desc: `Восстанавливает: ${parts.join(', ')}. Можно съесть или выпить прямо с берега (клик по шкале еды/воды).`,
            image: f.image,
          };
        });
    case 'camp':
      return s.campingAndFood
        .filter((f) => Boolean(f.permanentTool) && f.price > 0)
        .map((f) => ({
          id: f.id, category: 'camp', name: f.name, price: f.price,
          spec: f.maxSleepEnergy ? `Сон до ${f.maxSleepEnergy}%` : 'Готовка ухи',
          desc: f.maxSleepEnergy
            ? `Позволяет спать у воды до ${f.maxSleepEnergy}% бодрости (защита от дождя ${Math.round((f.rainProtection ?? 0.6) * 100)}%).`
            : 'Позволяет варить уху на костре из рыбы в садке.',
          image: f.image,
          alreadyOwned: state.inventory.some((i) => i.itemId === f.id && i.quantity > 0),
        }));
  }
}
