# AGENTS.md — Конституция проекта и план разработки Local Fishing

Руководство прямого исполнения для ИИ-агента и разработчиков десктопного симулятора рыбалки **Local Fishing** (Windows + Linux).

---

## 1. Целевой стек и строгие архитектурные инварианты

* **Desktop Shell & Storage:** Tauri v2 (Rust) + SQLite (`src-tauri/migrations/001_full_schema.sql`).
* **Frontend & Core:** TypeScript (`strict: true`), Vite, HTML5 Canvas 2D.
* **Testing:** Vitest (unit/integration тесты `src/core/`) и `cargo test` (Rust/SQLite).

### Архитектурные инварианты (нарушать запрещено)
1. **100% детерминизм `src/core/`:** любая расчётная функция (`bathymetry.ts`, `ecology.ts`, `ecosystem.ts`, `simulation.ts`, `inventory.ts`, `camping.ts`, `worldMap.ts`) должна быть чистой. Запрещено вызывать `Math.random()`, `Date.now()` и `performance.now()` напрямую внутри ядра — принимать `rng: () => number` и `dtSec` параметрами. Запрещены импорты DOM, Canvas API и Tauri FFI в `src/core/`.
2. **Data-Driven контент:** все 14 видов рыб, магазин, прикормки, кемпинг, 2D-карта и водоёмы загружаются из `data/*.json` и пользовательской директории `mods/`. Хардкод видов, цен или координат в коде запрещён.
3. **Правило слабого звена (РР 1.6):** при вываживании и зацепе раздельно считаются `rodLoadRatio` и `lineLoadRatio` с учётом `durability` и поводка. Если поводок/леска слабее бланка — рвётся поводок/леска, а удилище остаётся целым.
4. **Кроссплатформенность (Windows + Linux):** никаких жёстко зашитых путей и обратных слэшей `\`. Все пути к сейвам и модам резолвить строго через Tauri Path API (`BaseDirectory::AppData`).
5. **SOLID и компактные модули:** придерживаться принципов **SOLID** (Single Responsibility, Open-Closed через Strategy/Registry-мапы, Interface Segregation по доменам типов, Dependency Inversion через `StorageAdapter` и `GameController`). Каждый рукописный `.ts`-модуль в `src/` должен решать одну чёткую задачу и укладываться в **≤ 285 строк** (исключение — автосгенерированные сырые геополигоны OSM `src/map/alexeyevskayaGeometry.ts`). Инвариант проверяется автотестом в `tests/core_invariants.test.ts`.

---

## 2. Структура репозитория и сопоставление с готовыми файлами

```text
local-fishing/
├── AGENTS.md                           # Этот файл
├── docs/
│   ├── 01_TDD_Архитектура_и_Механики.md
│   └── 02_Справочник_14_рыб_и_Экосистема.md
├── data/
│   ├── fish/
│   │   └── species_14_catalog.json
│   ├── shop/
│   │   └── shop_and_camping.json
│   └── maps/
│       └── region_map_and_waterbody.json
├── src-tauri/
│   ├── migrations/
│   │   └── 001_full_schema.sql
│   ├── Cargo.toml
│   └── src/
│       └── main.rs
├── src/
│   ├── core/
│   │   ├── types.ts
│   │   ├── bathymetry.ts
│   │   ├── ecology.ts
│   │   ├── ecosystem.ts
│   │   ├── simulation.ts
│   │   ├── inventory.ts
│   │   ├── camping.ts
│   │   └── worldMap.ts
│   ├── renderer/
│   │   ├── canvasRenderer.ts
│   │   └── depthVisualizer.ts
│   ├── audio/
│   │   └── soundManager.ts
│   ├── ui/
│   │   ├── hud.ts
│   │   ├── inventoryView.ts
│   │   ├── shopModal.ts
│   │   ├── worldMapView.ts
│   │   └── cabinView.ts
│   └── tools/
│       └── sandbox/
│           └── editor.ts               # Основан на прототипе bathymetry_ecosystem_sandbox.html
├── tests/
│   ├── core_invariants.test.ts
│   └── ecosystem_growth.test.ts
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 3. Пошаговый роадмап разработки (7 этапов)

### Этап 1: Базовый каркас, промер глубины и физика вываживания
* Инициализировать Tauri v2 + Vite + TypeScript (strict) + Vitest.
* Реализовать базовый рендер локации на Canvas 2D, промер глубины поплавком, 1 поплавочную снасть.
* Реализовать 3-фазный автомат поклёвки (`nibble` -> `strike` -> `fighting`) и вываживание с двумя шкалами (`rodLoadRatio`, `lineLoadRatio`).

### Этап 2: Инвентарь, 3 слота, магазин, прикормка и бесплатный набор
* Реализовать 3 независимых слота удилищ (`1`, `2`, `3`) с одновременным ожиданием поклёвки на всех заброшенных снастях.
* Подключить `data/shop/shop_and_camping.json`: покупка снастей/наживок/прикормок, сборка в инвентаре, износ, садок и продажа рыбы.
* Реализовать пятно прикормки (`chumBonus`) и **Daily Starter Kit** (1 раз в день, защита от софт-лока).

### Этап 3: Скрытое дно, 3D-коряги, зацепы, мягкие наживки и погода
* Реализовать `bathymetry.ts`: запекание `depthGrid`, `substrateGrid`, `dropOffGrid` из JSON и персистентный «туман дна» (`fog_of_depth_mask` в SQLite).
* Реализовать 3D-коряги, проверку зацепа строго при `hookDepth >= waterDepth - heightAboveBottomMeters`, отстрел, отцеп и обрыв поводка.
* Подключить двухуровневую мягкую матрицу наживок и погодный генератор с инерцией давления (`pressureDelta6h`).

### Этап 4: Живая экосистема 14 видов
* Подключить `data/fish/species_14_catalog.json` и `ecosystem.ts`: когорты + `tracked_fish` + рост по фон Берталанфи + баланс хищник/жертва.
* Реализовать ночной выход хищника (судак выходит из ям на песок/бровки, подавляя мирную рыбу вне укрытий).
* Реализовать память особей (`baitTrauma`, `lineTrauma`, `embeddedGear`) и автопромоушен любой сорвавшейся/отпущенной рыбы в `tracked_fish`.

### Этап 5: 2D-карта местности, кемпинг и личный домик
* Подключить `data/maps/region_map_and_waterbody.json`: интерактивная 2D-карта с точками ловли, переходами (трата времени, бодрости и сытости) и шагом симуляции.
* Реализовать потребности персонажа (`hunger`, `energy`), готовку ухи на костре/плите, палатку и сон с перемоткой ночи.
* Реализовать личный домик: 100% восстановление сна, кухня, сундук на 100 слотов, коптильня (+35% к цене) и домашний барометр.

### Этап 6: Встроенный редактор карт дна и песочница экосистемы
* Перенести функционал `bathymetry_ecosystem_sandbox.html` в `src/tools/sandbox/`: рисование ям/кос/камыша/коряг поверх фото, ручной спавн особей, ускорение времени (`x10`, `+1 день`, `+30 дней`, `+1 год`), калибровка под реальные водоёмы, экспорт/импорт JSON.

### Этап 7: Аудио, кроссплатформенная сборка и моды
* Добавить Web Audio API (эмбиент локации, плюх, звон колокольчика, треск фрикциона).
* Настроить GitHub Actions (`tauri-apps/tauri-action`) для сборки под Windows (`.msi`, `.exe`) и Linux (`.AppImage`, `.deb`).
* Добавить загрузку пользовательских водоёмов из `mods/waterbodies/`.

---

## 4. Матрица обязательных автотестов (Vitest + Cargo)

| ID | Инвариант | Условие проверки | Ожидаемый результат |
| :--- | :--- | :--- | :--- |
| T-01 | Weakest Link Breakage | `lineBreakLoad < rodMaxLoad`, усилие превышает предел лески | `outcome === 'line_break'`, удилище не сломано |
| T-02 | Snag Above Structure | Крючок на 2.0 м над корягой с верхней границей на 3.5 м | `snagProbability === 0.0` на всех тиках |
| T-03 | Soft Bait Preference | Голавль: сравнение клёва на хлеб/мастырку против кузнечика/опарыша | Шанс на хлеб `> 0`, но строго ниже кузнечика и опарыша |
| T-04 | Predator Night Shift | Открытый песчаный полив в 13:00 vs 02:00 | Ночью активность судака резко растёт; клёв плотвы на песке падает, в камыше сохраняется |
| T-05 | Cohort Depletion | Обнуление когорт и `tracked_fish` выбранного вида | Вероятность поклёвки этого вида строго `0` |
| T-06 | Bait Trauma Decay | Сход/обрыв на классе `insect`, затем перемотка на 14 дней | Сразу после схода страх к `insect` высокий (к `larva` — нет); через 14 дней затухает |
| T-07 | Von Bertalanffy Cap | Рост `tracked_fish` за 365 дней при низкой и при предельной (`B >= K`) биомассе | При `B >= K` прирост длины и веса строго меньше, чем в недонаселённом водоёме |
| T-08 | Daily Starter Kit | Повторный запрос бесплатного набора в тот же день | 1-й запрос выдан, 2-й отклонён (`COOLDOWN_ACTIVE`) |
| T-09 | Rest Efficiency | Сон 6 часов в палатке на берегу vs в личном домике | Домик восстанавливает до 100% бодрости; палатка — не выше 75% |
| T-10 | Map JSON Roundtrip | Экспорт водоёма с ямами и 3D-корягами в JSON и повторный импорт | Полное совпадение сеток глубин и координат коряг |

---

## 5. Критерии приёмки (Definition of Done)

Каждый этап или PR считается завершённым только при одновременном выполнении:
1. `npm run typecheck` (`tsc --noEmit`) — 0 ошибок, `any` запрещён.
2. `npm run test` (Vitest) — 100% пройденных тестов, включая тесты детерминизма.
3. `cargo check` и `cargo test` в `src-tauri/` — 0 ошибок.
4. В `src/core/` отсутствуют обращения к `window`, `document`, `Math.random` и `Date.now`.
