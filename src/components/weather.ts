import type { Weather } from '../data/schema';

export const WEATHER: Record<Weather, { icon: string; label: string }> = {
  sunny: { icon: '☀️', label: 'Sunny' },
  rain: { icon: '☔', label: 'Rain' },
  'partly-cloudy': { icon: '⛅', label: 'Partly cloudy' },
  cloudy: { icon: '☁️', label: 'Cloudy' },
  windy: { icon: '💨', label: 'Windy' },
  snow: { icon: '❄️', label: 'Snow' },
  fog: { icon: '🌫️', label: 'Fog' },
};
