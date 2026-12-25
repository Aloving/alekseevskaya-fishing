/**
 * Guided manual multi-module chains for inspecting transitions and junction bugs in the Lab.
 */
export interface LabChainStepDef {
  readonly moduleId: string;
  readonly label: string;
  readonly checkHint: string;
}

export interface LabChainDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly steps: readonly LabChainStepDef[];
}

export const LAB_CHAINS: readonly LabChainDef[] = [
  {
    id: 'newbie',
    name: 'Новичок',
    description: 'Стартовый набор → сборка снасти → переход на водоём → рыбалка → продажа улова.',
    steps: [
      { moduleId: 'shop', label: 'Магазин', checkHint: 'Получите ежедневный набор или купите наживку.' },
      { moduleId: 'inventory', label: 'Рюкзак', checkHint: 'Убедитесь, что выданные предметы появились.' },
      { moduleId: 'map', label: 'Карта', checkHint: 'Перейдите на любой водоём и проверьте время/бодрость.' },
      { moduleId: 'fishing', label: 'Рыбалка', checkHint: 'Забросьте снасть и поймайте хотя бы 1 рыбу.' },
      { moduleId: 'keepnet', label: 'Садок', checkHint: 'Продайте улов и проверьте пополнение баланса.' },
    ],
  },
  {
    id: 'feeder',
    name: 'Фидер из магазина',
    description: 'Покупка фидерной снасти → сборка слота → тест заброса и поклёвки.',
    steps: [
      { moduleId: 'shop', label: 'Магазин', checkHint: 'Купите фидер, катушку, кормушку, крючок и червя.' },
      { moduleId: 'tackle', label: 'Настройка снастей', checkHint: 'Соберите слот 2 в режиме «Фидер».' },
      { moduleId: 'fishing', label: 'Рыбалка', checkHint: 'Выберите слот 2, забросьте и проверьте сигнализатор.' },
    ],
  },
  {
    id: 'cabin',
    name: 'Коптильня и садок',
    description: 'Свежая рыба → покупка коптильни в доме → копчение → проверка +35% к цене.',
    steps: [
      { moduleId: 'keepnet', label: 'Садок', checkHint: 'Запомните цену свежей рыбы и попробуйте коптить без коптильни.' },
      { moduleId: 'cabin', label: 'Дом охотника', checkHint: 'Купите улучшение «Коптильня».' },
      { moduleId: 'keepnet', label: 'Садок', checkHint: 'Закоптите ту же рыбу и проверьте рост цены (~1.35×).' },
    ],
  },
];
