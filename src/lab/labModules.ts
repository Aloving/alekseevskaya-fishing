/**
 * Dev-only Lab module registry (each module mounts the real game offline at a specific screen/modal).
 */
import type { ScreenMode } from '../app/embedTypes';
import type { GameState } from '../core/types';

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
    id: 'cabin',
    title: 'Дом охотника',
    group: 'База и мир',
    hint: 'Улучшения дома, 100% сон, коптильня, сундук и доска заказов.',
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
