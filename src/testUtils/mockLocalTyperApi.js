const copy = value => JSON.parse(JSON.stringify(value));

export function mockLocalTyperApi(initial = { revision: 0, schedule: { version: 1, rounds: [] } }) {
  let state = copy(initial);
  const previous = global.fetch;
  const respond = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => copy(body) });
  const request = jest.fn(async (url, options = {}) => {
    if (url !== '/__local-api/typer-schedule') throw new Error('Unexpected request: ' + url);
    if (options.method === 'PUT') {
      const submitted = JSON.parse(options.body);
      if (submitted.revision !== state.revision) return respond(409, state);
      state = { revision: state.revision + 1, schedule: submitted.schedule };
    }
    return respond(200, state);
  });
  global.fetch = request;
  return { fetch: request, read: () => copy(state), replace: schedule => { state = { revision: state.revision + 1, schedule: copy(schedule) }; },
    restore: () => { global.fetch = previous; } };
}
