/**
 * Public barrel for the headless Test Kit (used by Vitest module/flow tests and the dev-only Lab).
 * Must NEVER be imported by production runtime code.
 */
export * from './catalogIndex';
export * from './eventTriggers';
export * from './labPresets';
export * from './localEconomyService';
export * from './memoryStorage';
export * from './stateBuilder';
export * from './stateMutations';
export * from './flow/flowContext';
export * from './flow/flowRunner';
export * from './flow/steps/index';
