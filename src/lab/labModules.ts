/**
 * Dev-only Lab module registry (each module mounts the real game offline at a specific screen/modal).
 */
import type { ScreenMode } from '../app/embedTypes';
import type { GameState } from '../core/types';
import { resetDailyKit } from '../testkit';

export type LabModalName =
  | 'map'
  | 'inventory'
  | 'provisions'
  | 'tackle'
  | 'keepnet'
  | 'camp'
  | 'shop'
  | 'sandbox'
  | 'settings'
  | 'player'
  | 'leaderboard'
  | 'updates';

export interface LabModuleDef {
  readonly id: string;
  readonly title: string;
  readonly group: 'Экраны' | 'Снаряжение' | 'База и мир' | 'Игра целиком';
  readonly hint: string;
  readonly screen: ScreenMode;
  readonly nodeId?: string;
  readonly useSelectedSpot?: boolean;
  readonly modal?: LabModalName;
  readonly modalArg?: string;
  readonly prepare?: (state: GameState) => void;
}

export const LAB_MODULES: readonly LabModuleDef[] = [
  {
    id: 'menu',
    title: 'Главное меню',
    group: 'Экраны',
    hint: 'Стартовый экран: кнопки, навигация, офлайн-состояние.',
    screen: 'menu',
  },
  {
    id: 'base',
    title: 'База / клуб',
    group: 'Экраны',
    hint: 'Экран базы: магазин, садок, домик, заказы, переход на водоём.',
    screen: 'base',
  },
  {
    id: 'inventory',
    title: 'Рюкзак',
    group: 'Снаряжение',
    hint: 'Проверка рюкзака, сундука, прикормки и раскладки предметов.',
    screen: 'menu',
    modal: 'inventory',
  },
  {
    id: 'tackle',
    title: 'Настройка снастей',
    group: 'Снаряжение',
    hint: 'Сборка 3 слотов: поплавок, фидер, спиннинг, слабое звено.',
    screen: 'menu',
    modal: 'tackle',
  },
  {
    id: 'provisions',
    title: 'Провизия',
    group: 'Снаряжение',
    hint: 'Проверка еды, воды и восстановления сытости/жажды.',
    screen: 'menu',
    modal: 'provisions',
  },
  {
    id: 'keepnet',
    title: 'Садок',
    group: 'База и мир',
    hint: 'Продажа рыбы, пропуск заказов, живец, копчение и выпуск.',
    screen: 'base',
    modal: 'keepnet',
  },
  {
    id: 'shop',
    title: 'Магазин',
    group: 'База и мир',
    hint: 'Покупки, категории товаров и ежедневный стартовый набор (офлайн-копия).',
    screen: 'base',
    nodeId: 'local_shop',
    modal: 'shop',
  },
  {
    id: 'starter_kit_bench',
    title: 'Стартовые наборы',
    group: 'База и мир',
    hint: 'Магазин со сброшенным лимитом дневного набора: проверка превью и автосборки «Фидериста».',
    screen: 'base',
    nodeId: 'local_shop',
    modal: 'shop',
    prepare: (state) => {
      resetDailyKit(state);
    },
  },
  {
    id: 'cabin',
    title: 'Дом охотника',
    group: 'База и мир',
    hint: 'Улучшения дома, 100% сон, коптильня, сундук, доска заказов и доска рыбацких слухов.',
    screen: 'base',
    nodeId: 'home_cabin',
    modal: 'camp',
  },
  {
    id: 'camp_tent',
    title: 'Палатка у воды',
    group: 'База и мир',
    hint: 'Кемпинг на выбранном водоёме: сон в палатке (≤ 75%) и костёр.',
    screen: 'fishing',
    useSelectedSpot: true,
    modal: 'camp',
  },
  {
    id: 'map',
    title: 'Карта и переходы',
    group: 'База и мир',
    hint: 'Интерактивная карта: стоимость, время и переходы между узлами.',
    screen: 'menu',
    modal: 'map',
  },
  {
    id: 'fishing',
    title: 'Рыбалка',
    group: 'Игра целиком',
    hint: 'Выбранный водоём: заброс, промер глубины, поклёвка, вываживание.',
    screen: 'fishing',
    useSelectedSpot: true,
  },
  {
    id: 'snag_bench',
    title: 'Стенд коряг (Цаплино)',
    group: 'Игра целиком',
    hint: 'Озеро Цаплино: проверка запретных полигонов коряги, зацепов и вываживания.',
    screen: 'fishing',
    nodeId: 'spot_tsaplino_lake',
  },
  {
    id: 'bridge_bench',
    title: 'Стенд Бузулук (мост)',
    group: 'Игра целиком',
    hint: 'Бузулук под мостом: проверка кадрирования моста, тени, разных поплавков и донки.',
    screen: 'fishing',
    nodeId: 'spot_buzuluk_bridge',
  },
  {
    id: 'full',
    title: 'Полная игра',
    group: 'Игра целиком',
    hint: 'Полный цикл игры с меню в полностью изолированном сейве Лаборатории.',
    screen: 'menu',
  },
];

export function findLabModule(id: string): LabModuleDef {
  return LAB_MODULES.find((m) => m.id === id) ?? LAB_MODULES[0]!;
}
