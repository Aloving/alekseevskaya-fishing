/**
 * Deterministic weather generator with pressure inertia and 12h barometer forecast.
 * Zero DOM, zero Math.random, zero Date.now.
 */
import { clamp, createRng, rngRange, type RngFn } from './rng';
import type { WeatherCondition, WeatherForecastPoint, WeatherState } from './types';

const CONDITION_TRANSITIONS: Readonly<
  Record<WeatherCondition, readonly { condition: WeatherCondition; weight: number }[]>
> = {
  clear: [
    { condition: 'clear', weight: 58 },
    { condition: 'cloudy', weight: 32 },
    { condition: 'rain', weight: 9 },
    { condition: 'storm', weight: 1 },
  ],
  cloudy: [
    { condition: 'clear', weight: 28 },
    { condition: 'cloudy', weight: 46 },
    { condition: 'rain', weight: 21 },
    { condition: 'storm', weight: 5 },
  ],
  rain: [
    { condition: 'clear', weight: 10 },
    { condition: 'cloudy', weight: 38 },
    { condition: 'rain', weight: 38 },
    { condition: 'storm', weight: 14 },
  ],
  storm: [
    { condition: 'clear', weight: 6 },
    { condition: 'cloudy', weight: 34 },
    { condition: 'rain', weight: 44 },
    { condition: 'storm', weight: 16 },
  ],
};

function targetPressureForCondition(condition: WeatherCondition): number {
  switch (condition) {
    case 'clear':
      return 759;
    case 'cloudy':
      return 753;
    case 'rain':
      return 747;
    case 'storm':
      return 739;
  }
}

function pickNextCondition(current: WeatherCondition, rng: RngFn): WeatherCondition {
  const options = CONDITION_TRANSITIONS[current];
  let total = 0;
  for (const o of options) total += o.weight;
  let roll = rng() * total;
  for (const o of options) {
    roll -= o.weight;
    if (roll <= 0) return o.condition;
  }
  return current;
}

export function createInitialWeather(rng: RngFn): WeatherState {
  const pressure = Math.round(rngRange(rng, 751, 757) * 10) / 10;
  return {
    condition: rng() < 0.55 ? 'clear' : 'cloudy',
    pressureMmHg: pressure,
    pressureHistory: [pressure, pressure, pressure, pressure, pressure, pressure, pressure],
    pressureDelta6h: 0,
    windSpeedMps: Math.round(rngRange(rng, 1.2, 3.8) * 10) / 10,
    windDirDeg: Math.round(rngRange(rng, 0, 359)),
    airTempC: 19,
    waterTempC: 16.5,
    hoursUntilShift: rngRange(rng, 2.5, 5.5),
  };
}

export function advanceWeather(
  weather: WeatherState,
  dtHours: number,
  simHour: number,
  rng: RngFn,
): WeatherState {
  if (dtHours <= 0) return weather;

  let remaining = dtHours;
  let {
    condition,
    pressureMmHg,
    windSpeedMps,
    windDirDeg,
    airTempC,
    waterTempC,
    hoursUntilShift,
  } = weather;
  const history = [...weather.pressureHistory];

  // Step in max 1-hour slices so pressureHistory stays faithful to 6h window
  while (remaining > 0) {
    const step = Math.min(1, remaining);
    remaining -= step;
    hoursUntilShift -= step;

    if (hoursUntilShift <= 0) {
      condition = pickNextCondition(condition, rng);
      hoursUntilShift = rngRange(rng, 2.0, 6.0);
    }

    const targetP = targetPressureForCondition(condition);
    const drift = (targetP - pressureMmHg) * 0.14 * step + rngRange(rng, -1.2, 1.2) * step;
    pressureMmHg = clamp(Math.round((pressureMmHg + drift) * 10) / 10, 730, 772);

    const targetWind =
      condition === 'storm' ? 9.5 : condition === 'rain' ? 5.8 : condition === 'cloudy' ? 3.5 : 2.1;
    windSpeedMps = clamp(
      Math.round((windSpeedMps + (targetWind - windSpeedMps) * 0.25 * step + rngRange(rng, -0.7, 0.7) * step) * 10) / 10,
      0.3,
      14.0,
    );
    windDirDeg = (windDirDeg + rngRange(rng, -14, 14) * step + 360) % 360;

    // Diurnal temperature curve (cool dawn ~04:00, warm afternoon ~15:00)
    const hourNorm = ((simHour % 24) + 24) % 24;
    const baseAir = 19 + Math.sin(((hourNorm - 9) / 24) * Math.PI * 2) * 5.5;
    const condOffset =
      condition === 'clear' ? 2 : condition === 'cloudy' ? 0 : condition === 'rain' ? -2.5 : -4;
    airTempC = Math.round((airTempC + (baseAir + condOffset - airTempC) * 0.35 * step) * 10) / 10;
    waterTempC = Math.round((waterTempC + (airTempC * 0.72 + 4.2 - waterTempC) * 0.08 * step) * 10) / 10;

    if (step >= 0.45) {
      history.push(pressureMmHg);
      while (history.length > 7) history.shift();
    }
  }

  const oldest = history[0] ?? pressureMmHg;
  const pressureDelta6h = Math.round((pressureMmHg - oldest) * 10) / 10;

  return {
    condition,
    pressureMmHg,
    pressureHistory: history,
    pressureDelta6h,
    windSpeedMps,
    windDirDeg,
    airTempC,
    waterTempC,
    hoursUntilShift,
  };
}

export function forecastWeather(
  weather: WeatherState,
  hoursAhead: number,
  currentSimHour: number,
  seed: number,
): WeatherForecastPoint[] {
  const rng = createRng(seed ^ Math.round(weather.pressureMmHg * 100));
  const points: WeatherForecastPoint[] = [];
  let cursor: WeatherState = {
    ...weather,
    pressureHistory: [...weather.pressureHistory],
  };
  for (let h = 1; h <= hoursAhead; h++) {
    const simHour = (currentSimHour + h) % 24;
    cursor = advanceWeather(cursor, 1, simHour, rng);
    points.push({
      hoursAhead: h,
      simHour,
      condition: cursor.condition,
      pressureMmHg: cursor.pressureMmHg,
      windSpeedMps: cursor.windSpeedMps,
      airTempC: cursor.airTempC,
    });
  }
  return points;
}

export function getWeatherLabelRu(condition: WeatherCondition): string {
  switch (condition) {
    case 'clear':
      return 'Ясно';
    case 'cloudy':
      return 'Пасмурно';
    case 'rain':
      return 'Дождь';
    case 'storm':
      return 'Гроза';
  }
}

export function getWeatherEmoji(condition: WeatherCondition): string {
  switch (condition) {
    case 'clear':
      return '☀️';
    case 'cloudy':
      return '⛅';
    case 'rain':
      return '🌧️';
    case 'storm':
      return '⛈️';
  }
}
