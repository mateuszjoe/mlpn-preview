describe('review simulation calendar', () => {
  const originalPreview = process.env.REACT_APP_REVIEW_PREVIEW;
  const originalDate = process.env.REACT_APP_SIMULATION_DATE;
  afterEach(() => {
    if (originalPreview === undefined) delete process.env.REACT_APP_REVIEW_PREVIEW;
    else process.env.REACT_APP_REVIEW_PREVIEW = originalPreview;
    if (originalDate === undefined) delete process.env.REACT_APP_SIMULATION_DATE;
    else process.env.REACT_APP_SIMULATION_DATE = originalDate;
    jest.resetModules();
  });
  function load(preview, date) {
    process.env.REACT_APP_REVIEW_PREVIEW = preview;
    process.env.REACT_APP_SIMULATION_DATE = date;
    jest.resetModules();
    return require('./reviewSimulation');
  }
  test('never enables simulation outside the review build', () => {
    expect(load('false', '2026-10-01').IS_SIMULATION).toBe(false);
    expect(load('true', 'invalid').IS_SIMULATION).toBe(false);
  });
  test('uses the beginning of 1 October in Warsaw without replacing the real clock', () => {
    const realNow = Date.now();
    const simulation = load('true', '2026-10-01');
    expect(simulation.simulationNow().toISOString()).toBe('2026-09-30T22:00:00.000Z');
    expect(simulation.simulationDateKey()).toBe('2026-10-01');
    expect(Date.now()).toBeGreaterThanOrEqual(realNow);
  });
  test('counts 30 September but masks games on and after the simulated day', () => {
    const { isAfterSimulationDate: future } = load('true', '2026-10-01');
    expect(future('2026-09-30')).toBe(false);
    expect(future('2026-10-01')).toBe(true);
    expect(future('2026-09-30T21:59:59Z')).toBe(false);
    expect(future('2026-09-30T22:00:00Z')).toBe(true);
    expect(future(null)).toBe(false);
  });
});
