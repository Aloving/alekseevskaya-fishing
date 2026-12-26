/**
 * Data-driven Shop catalog adapter for the Russian Fishing 1.6 Shop modal.
 * Maps GameCatalogs.shop into typed ShopEntry rows per wooden category tile,
 * including modular floats, feeder rig components, and expanded spinning lures.
 */
import type { GameCatalogs, GameState, ItemCategory, RodAction } from '../core/types';
import { SHOP_ICON_FEEDER, SHOP_ICON_FLOAT, SHOP_ICON_LURE } from './rigPartsArt';
import { SHOP_ICON_BAIT, SHOP_ICON_HOOK } from './shopTabIcons';

export type ShopTab =
  | 'rods'
  | 'reels'
  | 'lines'
  | 'leaders'
  | 'floats'
  | 'feeder_rig'
  | 'hooks'
  | 'baits'
  | 'lures'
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
  { id: 'floats', icon: SHOP_ICON_FLOAT, label: 'Поплавки' },
  { id: 'feeder_rig', icon: SHOP_ICON_FEEDER, label: 'Донка/Фидер' },
  { id: 'hooks', icon: SHOP_ICON_HOOK, label: 'Крючки/Приб.' },
  { id: 'baits', icon: SHOP_ICON_BAIT, label: 'Наживки' },
  { id: 'lures', icon: SHOP_ICON_LURE, label: 'Блёсны' },
  { id: 'groundbaits', icon: '🥣', label: 'Прикорм' },
  { id: 'food', icon: '🍖', label: 'Еда и вода' },
  { id: 'camp', icon: '⛺', label: 'Кемпинг' },
];

const ACTION_RU: Record<RodAction, string> = {
  stiff_bamboo: 'Жёсткий бамбук',
  slow: 'Параболический',
  medium: 'Средний строй',
  fast: 'Быстрый строй',
};

const RIG_RU = { float: 'Поплавок', feeder: 'Донка/Фидер', spin: 'Спиннинг' } as const;
const BAIT_SIZE_RU = { small: 'Мелкая', medium: 'Средняя', large: 'Крупная', xlarge: 'Трофейная' } as const;

export function getShopEntriesForTab(
  tab: ShopTab,
  state: GameState,
  catalogs: GameCatalogs,
): ShopEntry[] {
  const s = catalogs.shop;
  switch (tab) {
    case 'rods':
      return s.rods.map((r) => {
        const rigs = (r.supportedRigs?.length ? r.supportedRigs : [r.type]).map((t) => RIG_RU[t]).join(' / ');
        const actionTxt = r.action ? ACTION_RU[r.action] : 'Средний строй';
        const shockPct = Math.round((r.shockAbsorption ?? 0.2) * 100);
        return {
          id: r.id,
          category: 'rod',
          name: r.name,
          price: r.price,
          spec: `${r.maxLoadKg} кг · ${r.lengthMeters} м · ${r.castRangeMeters} м`,
          desc: `${rigs}. ${actionTxt}: амортизация рывков ${shockPct}%, чуткость ×${(r.sensitivity ?? 1).toFixed(2)}.`,
          image: r.image,
        };
      });
    case 'reels':
      return s.reels.map((r) => ({
        id: r.id,
        category: 'reel',
        name: r.name,
        price: r.price,
        spec: `Фрикцион ${r.dragPowerKg} кг · ${r.retrieveSpeedMps} м/с`,
        desc: `Плавность фрикциона ${Math.round((r.dragSmoothness ?? 0.7) * 100)}%: чем выше, тем ровнее стравливает рывки без скачков в красную зону.`,
        image: r.image,
      }));
    case 'lines':
      return s.lines.map((l) => {
        const mat = l.material === 'braid' ? 'Плетёнка (0% растяж.)' : l.material === 'fluoro' ? 'Флюорокарбон (малозаметный!)' : 'Монофил (гасит рывки)';
        return {
          id: l.id,
          category: 'line',
          name: l.name,
          price: l.price,
          spec: `${l.breakLoadKg} кг · ${l.diameterMm} мм`,
          desc: `${mat}. Размотка ${l.lengthMeters} м.${l.material === 'braid' ? ' На фидере рекомендуем с фидергамом.' : ''}`,
          image: l.image,
        };
      });
    case 'leaders':
      return s.leaders.map((l) => ({
        id: l.id,
        category: 'leader',
        name: l.name,
        price: l.price,
        spec: `${l.breakLoadKg} кг · ${l.diameterMm} мм${l.antiBiteOff ? ' · 🛡 антисрез' : ''}`,
        desc: l.antiBiteOff
          ? l.material === 'titanium'
            ? 'Тонкий титан: защищает от зубов щуки и почти не пугает судака/голавля!'
            : 'Защищает от перекуса щукой!'
          : l.material === 'fluoro'
            ? 'Невидимый флюорокарбон: повышает клёв осторожной рыбы и спасает основную леску.'
            : 'Защищает основную леску и удилище при зацепе и рывках.',
        image: l.image,
      }));
    case 'floats':
      return (s.floats ?? []).map((f) => ({
        id: f.id,
        category: 'float',
        name: f.name,
        price: f.price,
        spec: `Ветер ${Math.round(f.windStability * 100)}%${f.nightVisibility >= 0.9 ? ' · 🌙 Светлячок' : ''}${f.castRangeBonus > 0.1 ? ` · +${Math.round(f.castRangeBonus * 100)}% дальн.` : ''}`,
        desc: f.desc,
        image: f.image,
      }));
    case 'feeder_rig':
      return [
        ...(s.feederWeights ?? []).map((w) => ({
          id: w.id,
          category: 'feeder_weight' as const,
          name: w.name,
          price: w.price,
          spec: `${w.weightGrams} г · ${w.isCage ? 'Кормушка' : 'Грузило'}${w.allowsMethod ? ' · Метод' : ''}`,
          desc: w.desc,
          image: w.image,
        })),
        ...(s.biteAlarms ?? []).map((a) => ({
          id: a.id,
          category: 'bite_alarm' as const,
          name: a.name,
          price: a.price,
          spec: `${a.soundStyle === 'electronic' ? '⚡ Электронный LED' : '🔔 Колокольчик'} · +${a.biteWindowBonusSec}с`,
          desc: a.desc,
          image: a.image,
        })),
        ...(s.feederGums ?? []).map((g) => ({
          id: g.id,
          category: 'feeder_gum' as const,
          name: g.name,
          price: g.price,
          spec: `Аморт. +${Math.round(g.shockAbsorptionBonus * 100)}% · −${Math.round(g.escapeReduction * 100)}% сходов`,
          desc: g.desc,
          image: g.image,
        })),
      ];
    case 'hooks':
      return s.hooksAndTools.map((h) => {
        const isTool = h.id.startsWith('tool_');
        return {
          id: h.id,
          category: isTool ? 'tool' : 'hook',
          name: h.name,
          price: h.price,
          spec: isTool ? 'Прибор' : `№${h.size ?? 6}${h.hookupBonus ? ` · +${Math.round(h.hookupBonus * 100)}% засечка` : ''}`,
          desc: h.snagEscapeBonus
            ? `Повышает шанс спасти снасть из коряги на +${Math.round(h.snagEscapeBonus * 100)}%.`
            : isTool
              ? `Эхолот: радиус разведки ${Math.round((h.revealRadiusNorm ?? 0.06) * 100)}%${h.showsSnags ? ', видит 3D-коряги!' : ''}.`
              : h.weedless
                ? 'Незацепляйка: на 65% меньше зацепов в коряжнике.'
                : h.escapeReduction
                  ? `Кованый крючок: снижает сходы на ${Math.round(h.escapeReduction * 100)}% и улучшает засечку.`
                  : 'Надёжный универсальный крючок.',
          image: h.image,
        };
      });
    case 'baits': {
      const BAIT_CAT_RU: Readonly<Record<string, string>> = {
        dough: 'тесто/хлеб',
        worm: 'червь',
        larva: 'личинка',
        insect: 'насекомое',
        grain: 'растит.',
        boilie: 'бойл',
        live_bait: 'живец',
      };
      return s.baits
        .filter((b) => b.category !== 'lure')
        .map((b) => {
          const sz = b.baitSize ? ` · ${BAIT_SIZE_RU[b.baitSize]}` : '';
          const catRu = BAIT_CAT_RU[b.category] ?? b.category;
          return {
            id: b.id,
            category: 'bait',
            name: `${b.name} (×${b.packQty})`,
            price: b.price,
            spec: b.shelfLifeGameHours ? `${catRu}${sz} · ⏳ ${b.shelfLifeGameHours} ч` : `${catRu}${sz} · ×${b.packQty}`,
            desc: b.shelfLifeGameHours
              ? `Живец — хранится ${b.shelfLifeGameHours} игровых ч., затем портится. Также можно сделать из мелкой рыбы в садке.`
              : (b.desc ?? 'Натуральная наживка — расходуется при забросе.'),
            image: b.image,
          };
        });
    }
    case 'lures':
      return s.baits
        .filter((b) => b.category === 'lure')
        .map((b) => {
          const sub = b.lureSubType === 'silicone' ? 'Силикон' : b.lureSubType === 'metal' ? 'Металл' : 'Воблер';
          return {
            id: b.id,
            category: 'bait',
            name: b.packQty > 1 ? `${b.name} (×${b.packQty})` : b.name,
            price: b.price,
            spec: `${sub} · гл. ${(b.runningDepthMeters ?? 2.0).toFixed(1)} м`,
            desc: b.desc ?? 'Многоразовая искусственная приманка для спиннинга.',
            image: b.image,
          };
        });
    case 'groundbaits':
      return s.groundbaits.map((g) => ({
        id: g.id,
        category: 'groundbait',
        name: g.name,
        price: g.price,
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
            id: f.id,
            category: 'food',
            name: f.name,
            price: f.price,
            spec: parts.join(' · '),
            desc: `Восстанавливает: ${parts.join(', ')}. Можно съесть или выпить прямо с берега.`,
            image: f.image,
          };
        });
    case 'camp':
      return s.campingAndFood
        .filter((f) => Boolean(f.permanentTool) && f.price > 0)
        .map((f) => ({
          id: f.id,
          category: 'camp',
          name: f.name,
          price: f.price,
          spec: f.maxSleepEnergy ? `Сон до ${f.maxSleepEnergy}%` : 'Готовка ухи',
          desc: f.maxSleepEnergy
            ? `Позволяет спать у воды до ${f.maxSleepEnergy}% бодрости (защита от дождя ${Math.round((f.rainProtection ?? 0.6) * 100)}%).`
            : 'Позволяет варить уху на костре из рыбы в садке.',
          image: f.image,
          alreadyOwned: state.inventory.some((i) => i.itemId === f.id && i.quantity > 0),
        }));
  }
}
