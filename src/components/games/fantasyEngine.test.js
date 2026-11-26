import {
  FANTASY_FORMATIONS, assignFantasyPlayer, canAddFantasyPlayer, chooseFantasyRound, compareFantasyPlayers,
  confirmFantasySquad, createFantasyState, fantasyCurrentEntry, fantasyPlayerPoints, fantasySelectedIds,
  fantasyStorageKey, normalizeFantasyState, readFantasyState, updateFantasyEntry, validateFantasySquad, writeFantasyState,
} from './fantasyEngine';
const players = Array.from({ length: 18 }, (_, index) => ({ id: `p${index}`, name: `Gracz Nazwisko${index}`, teamId: `club${Math.floor(index / 3)}`, leagueId: ['1st','2nd','3rd'][index % 3], cost:10 }));
const rounds = [10,11,12].map(round => ({ id:`r${round}`, season:2026, round }));
const filled = () => {
  let state = updateFantasyEntry(createFantasyState('r10',2026), { formationId:'1-3-3-1' });
  players.slice(0,8).forEach((player,index) => { state = assignFantasyPlayer(state,index,player,players).state; });
  return updateFantasyEntry(state,{captainId:'p0'});
};
const confirmed = () => confirmFantasySquad(filled(),players).state;
test('all formations have eight positions with exactly one goalkeeper', () => {
  for (const formation of FANTASY_FORMATIONS) { expect(formation.rows.flat()).toHaveLength(8); expect(formation.rows.flat().filter(value => value==='BR')).toHaveLength(1); }
});
test('formation and a chosen valid slot are required before a player can be assigned', () => {
  const state=createFantasyState('r10',2026);
  expect(assignFantasyPlayer(state,0,players[0],players).error).toMatch(/formację/);
  expect(assignFantasyPlayer(updateFantasyEntry(state,{formationId:'1-3-3-1'}),null,players[0],players).error).toMatch(/pozycję/);
});
test('keeps full player IDs on slots and requires a captain to confirm the initial squad', () => {
  expect(validateFantasySquad(fantasyCurrentEntry(filled()),players)).toBe('');
  const withoutCaptain=updateFantasyEntry(filled(),{captainId:''});
  expect(confirmFantasySquad(withoutCaptain,players).error).toMatch(/kapitana/);
  expect(fantasyCurrentEntry(confirmed()).confirmed).toBe(true);
});
test('initial draft replacements are free, confirmed replacements count immediately and third is blocked', () => {
  let state=filled();
  state=assignFantasyPlayer(state,0,players[9],players).state;
  expect(fantasyCurrentEntry(state).transfersUsed).toBe(0);
  state=confirmFantasySquad(state,players).state;
  state=assignFantasyPlayer(state,0,players[10],players).state;
  state=assignFantasyPlayer(state,1,players[11],players).state;
  const third=assignFantasyPlayer(state,2,players[12],players);
  expect(third.error).toMatch(/2 z 2/); expect(third.state).toBe(state);
  expect(fantasyCurrentEntry(state).slots[0]).toBe('p10');
});
test('a player cannot appear twice, a fourth teammate or an over-budget replacement cannot enter', () => {
  expect(assignFantasyPlayer(filled(),1,players[0],players).error).toMatch(/już/);
  expect(canAddFantasyPlayer({...players[10],teamId:'club0'},['p0','p1','p2'],players)).toMatch(/trzech/);
  const expensive=players.map(player=>({...player,cost:18}));
  expect(canAddFantasyPlayer(expensive[8],expensive.slice(0,5).map(player=>player.id),expensive)).toMatch(/budżet/);
  expect(canAddFantasyPlayer({...players[8],cost:7.5},[],players)).toBe('');
});
test('two changes persist through round revisit and reload; earlier rounds close on advancing', () => {
  let state=assignFantasyPlayer(confirmed(),0,players[9],players).state;
  state=assignFantasyPlayer(state,1,players[10],players).state;
  state=normalizeFantasyState(JSON.parse(JSON.stringify(state)),players,rounds);
  expect(fantasyCurrentEntry(state).transfersUsed).toBe(2);
  state=chooseFantasyRound(state,'r11',rounds);
  expect(fantasyCurrentEntry(state).transfersUsed).toBe(0);
  expect(fantasyCurrentEntry(state).slots.slice(0,2)).toEqual(['p9','p10']);
  state=chooseFantasyRound(state,'r10',rounds);
  expect(fantasyCurrentEntry(state).finalized).toBe(true);
  expect(assignFantasyPlayer(state,2,players[12],players).error).toMatch(/zamknięta/);
  state=normalizeFantasyState(JSON.parse(JSON.stringify(state)),players,rounds);
  expect(fantasyCurrentEntry(state).finalized).toBe(true);
});
test('previsiting a future draft cannot bypass the transfer limit after confirming a previous round', () => {
  let state=chooseFantasyRound(filled(),'r11',rounds);
  state=updateFantasyEntry(state,{formationId:'1-2-4-1'});
  state=assignFantasyPlayer(state,0,players[17],players).state;
  state=chooseFantasyRound(state,'r10',rounds);
  state=confirmFantasySquad(state,players).state;
  state=chooseFantasyRound(state,'r11',rounds);
  expect(fantasyCurrentEntry(state)).toMatchObject({confirmed:true,transfersUsed:0,formationId:'1-3-3-1'});
  expect(fantasySelectedIds(fantasyCurrentEntry(state))).toEqual(players.slice(0,8).map(player=>player.id));
});
test('a formation change preserves the players and used transfers', () => {
  let state=assignFantasyPlayer(confirmed(),0,players[9],players).state;
  const before=fantasyCurrentEntry(state);
  state=updateFantasyEntry(state,{formationId:'1-2-4-1'});
  expect(fantasyCurrentEntry(state).slots).toEqual(before.slots);
  expect(fantasyCurrentEntry(state).transfersUsed).toBe(1);
});
test('missing roster players remain in a confirmed history instead of silently freeing transfer slots', () => {
  const restored=normalizeFantasyState(confirmed(),players.slice(1),rounds);
  expect(fantasyCurrentEntry(restored).slots[0]).toBe('p0');
  expect(fantasyCurrentEntry(restored).confirmed).toBe(true);
  expect(validateFantasySquad(fantasyCurrentEntry(restored),players.slice(1))).not.toBe('');
});
test('sorting follows Polish surnames rather than first names, including explicit compound surnames', () => {
  const catalog=[{name:'Adam Żak'},{name:'Zbigniew Adamski'},{name:'Karol Nowak-Kowalski',lastName:'Nowak-Kowalski'}];
  expect(catalog.sort(compareFantasyPlayers).map(player=>player.name)).toEqual(['Zbigniew Adamski','Karol Nowak-Kowalski','Adam Żak']);
});
test('each season retains its own saved squad, blocked storage is reported', () => {
  const data={}; const storage={getItem:key=>data[key],setItem:(key,value)=>{data[key]=value;}};
  writeFantasyState(confirmed(),storage);
  writeFantasyState(createFantasyState('r1',2027),storage);
  expect(data[fantasyStorageKey(2026)]).toBeTruthy(); expect(data[fantasyStorageKey(2027)]).toBeTruthy();
  expect(fantasyCurrentEntry(readFantasyState(players,rounds,storage).state).confirmed).toBe(true);
  expect(writeFantasyState(confirmed(),{setItem:()=>{throw Error('blocked');}})).toMatch(/Nie można/);
});
test('points use recorded events and captain doubles negative scores too',()=>{
  expect(fantasyPlayerPoints({appearance:2,goals:3,assists:1,yellows:2,reds:1}).total).toBe(14);
  expect(fantasyPlayerPoints({reds:1,yellows:1},true).total).toBe(-8);
  expect(fantasyPlayerPoints({goals:'5',appearance:0.5}).total).toBe(0);
});

test('first visit starts on the earliest complete report round without hiding incomplete ones',()=>{
 const source=[{...rounds[0],dataComplete:false},{...rounds[1],dataComplete:true},rounds[2]];
 expect(normalizeFantasyState(null,players,source).roundId).toBe('r11');
 expect(chooseFantasyRound(normalizeFantasyState(null,players,source),'r10',source).roundId).toBe('r10');
});
