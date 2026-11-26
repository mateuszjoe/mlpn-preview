import { getSimulationDate } from '../../lib/reviewSimulation';

// GitHub project sites share an origin; simulations must also keep their own saves.
export const gameStorageKey = key => {
  if (process.env.REACT_APP_REVIEW_PREVIEW !== 'true') return key;
  const date = getSimulationDate();
  return date ? `mlpn-preview:simulation:${date}:${key}` : `mlpn-preview:${key}`;
};
