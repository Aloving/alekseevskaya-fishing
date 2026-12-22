/**
 * Strictly typed loader for JSON data catalogs (data/fish, data/shop, data/maps).
 * Zero `any`.
 */
import speciesJson from '../../data/fish/species_14_catalog.json';
import shopJson from '../../data/shop/shop_and_camping.json';
import regionJson from '../../data/maps/alekseevskaya_region.json';
import type {
  GameCatalogs,
  RegionMapConfig,
  ShopCatalog,
  SpeciesDef,
  WaterbodyConfig,
} from '../core/types';

interface RawSpeciesCatalog {
  readonly version: string;
  readonly speciesCount: number;
  readonly species: readonly SpeciesDef[];
}

interface RawRegionFile {
  readonly regionMap: RegionMapConfig;
  readonly waterbodies: readonly WaterbodyConfig[];
}

export interface LoadedGameData {
  readonly catalogs: GameCatalogs;
  readonly waterbodies: readonly WaterbodyConfig[];
}

export function loadGameData(): LoadedGameData {
  const rawSpecies = speciesJson as unknown as RawSpeciesCatalog;
  const rawShop = shopJson as unknown as ShopCatalog;
  const rawRegion = regionJson as unknown as RawRegionFile;

  const speciesMap: Record<string, SpeciesDef> = {};
  for (const sp of rawSpecies.species) {
    speciesMap[sp.id] = sp;
  }

  return {
    catalogs: {
      species: rawSpecies.species,
      speciesMap,
      shop: rawShop,
      region: rawRegion.regionMap,
    },
    waterbodies: rawRegion.waterbodies,
  };
}
