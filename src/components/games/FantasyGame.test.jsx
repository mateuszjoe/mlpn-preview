import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import FantasyGame from './FantasyGame';
import { fantasyStorageKey } from './fantasyEngine';
const names=['Adam Żak','Zbigniew Adamski','Marek Bąk','Piotr Czarnecki','Łukasz Dąbrowski','Karol Ebert','Jan Filipiak','Paweł Górski','Robert Heniek','Jakub Iwan','Kamil Jankowski','Tomasz Kowalski'];
const players=names.map((name,index)=>({id:`p${index}`,name,teamId:`club${Math.floor(index/3)}`,teamName:`Klub ${Math.floor(index/3)}`,leagueId:index<9?'1st':'2nd',leagueName:index<9?'I Liga':'II Liga',cost:10,href:`/zawodnik/p${index}`,valuation:{summary:'Wycena na podstawie poprzednich sezonów',partial:true,details:[{label:'Liga',value:2,detail:'I Liga'}]}}));
const rounds=[{id:'r1',round:20,season:2026,label:'Kolejka 20',stats:{p0:{appearance:1,goals:2},p1:{assists:1}}},{id:'r2',round:21,season:2026,label:'Kolejka 21',stats:{}}];
let host,root;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();jest.restoreAllMocks();});
const render=async(props={})=>act(async()=>root.render(<FantasyGame players={players} rounds={rounds} {...props}/>));
const click=async element=>act(async()=>Simulate.click(element));
const button=text=>[...host.querySelectorAll('button')].find(element=>element.textContent===text);
const change=async(element,value)=>act(async()=>Simulate.change(element,{target:{value}}));
const saved=()=>JSON.parse(localStorage.getItem(fantasyStorageKey(2026)));
const entry=()=>saved().entries[saved().roundId];
const formationArrow=direction=>host.querySelector(`[aria-label="${direction === 'previous' ? 'Poprzednia' : 'Następna'} formacja"]`);
const pick=async(index,player)=>{await click(host.querySelectorAll('.mlpn-fantasy-position')[index]);await click(host.querySelector(`[aria-label="Dodaj ${player.name}"]`));};
const fill=async()=>{for(let i=0;i<8;i++)await pick(i,players[i]);await click(host.querySelector(`[aria-label="Kapitan: ${players[0].name}"]`));};
test('pitch previews the formation immediately and a position opens the surname-sorted player list',async()=>{
 await render();expect(host.querySelector('.mlpn-fantasy-field')).not.toBeNull();expect(host.querySelector('.mlpn-fantasy-player-list')).toBeNull();
 expect(host.querySelector('.mlpn-fantasy-formation-title').textContent).toContain('Wybierz formację');
 expect(host.querySelector('.mlpn-fantasy-formation-title').textContent).toContain('1-3-3-1');
 expect(host.querySelectorAll('.mlpn-fantasy-selectors select')).toHaveLength(1);
 expect(host.querySelectorAll('.mlpn-fantasy-position')).toHaveLength(8);
 await click(formationArrow('next'));expect(entry().formationId).toBe('1-2-3-2');
 await click(formationArrow('previous'));expect(entry().formationId).toBe('1-3-3-1');
 await click(host.querySelector('.mlpn-fantasy-position'));
 expect([...host.querySelectorAll('.mlpn-fantasy-league-heading')].map(item=>item.textContent)).toEqual(['I Liga','II Liga']);
 expect(host.querySelector('.mlpn-fantasy-player-info a').textContent).toBe('Zbigniew Adamski');
 expect(host.querySelector('.mlpn-fantasy-player-info a').getAttribute('href')).toBe('/zawodnik/p1');
 expect(host.querySelector('.mlpn-fantasy-valuation').textContent).toContain('Historia tego zawodnika jest częściowa.');
});
test('initial confirmation, 2 changes, reload, and next round all keep correct limits',async()=>{
 await render();await fill();await click(button('Zatwierdź skład'));expect(entry().confirmed).toBe(true);
 await pick(0,players[9]);await pick(1,players[10]);expect(entry().transfersUsed).toBe(2);
 await click(host.querySelectorAll('.mlpn-fantasy-position')[2]);expect(host.querySelector(`[aria-label="Dodaj ${players[11].name}"]`).disabled).toBe(true);
 await act(async()=>root.unmount());root=createRoot(host);await render();expect(entry().transfersUsed).toBe(2);
 await change(host.querySelectorAll('.mlpn-fantasy-selectors select')[0],'r2');expect(entry().transfersUsed).toBe(0);expect(entry().slots.slice(0,2)).toEqual(['p9','p10']);
 await change(host.querySelectorAll('.mlpn-fantasy-selectors select')[0],'r1');expect(entry().finalized).toBe(true);expect([...host.querySelectorAll('.mlpn-fantasy-position')].every(item=>item.disabled)).toBe(true);
 expect(formationArrow('previous').disabled).toBe(true);expect(formationArrow('next').disabled).toBe(true);
});
test('positions show initials, changing formation keeps picks, name search works',async()=>{
 await render();await fill();expect(host.querySelector('.mlpn-fantasy-slot-name').textContent).toBe('A. Żak');
 const original=entry().slots;
 await click(formationArrow('previous'));expect(entry().formationId).toBe('1-2-4-1');expect(entry().slots).toEqual(original);
 await click(host.querySelector('.mlpn-fantasy-position'));
 await change(host.querySelector('.mlpn-fantasy-search input'),'kowalski');
 expect(host.querySelectorAll('.mlpn-fantasy-player-row')).toHaveLength(1);
 expect(host.querySelector('.mlpn-fantasy-player-list').textContent).toContain('Tomasz Kowalski');
});
test('confirmed complete reports show score, incomplete reports never look like complete zero points',async()=>{
 await render();await fill();await click(button('Zatwierdź skład'));await click(button('Sprawdź punkty'));
 expect(host.querySelector('.mlpn-fantasy-result-total strong').textContent).toBe('23');
 await render({rounds:rounds.map(round=>({...round,dataComplete:false}))});
 expect(host.querySelector('.mlpn-fantasy-results')).toBeNull();
 expect(button('Sprawdź punkty')?.disabled || button('Wróć do składu')?.disabled).toBe(true);
 expect(host.textContent).toContain('Trwa uzupełnianie protokołów tej kolejki.');
});
test('persistence failures are visible',async()=>{
 jest.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('blocked');});
 await render();await click(formationArrow('next'));expect(host.querySelector('[role="alert"]').textContent).toMatch(/Nie można zapisać/);
});

test('a stale tab cannot overwrite a transfer limit already used in another tab',async()=>{
 await render();await fill();await click(button('Zatwierdź skład'));
 await click(host.querySelector('.mlpn-fantasy-position'));
 const elsewhere=saved();elsewhere.entries.r1.transfersUsed=2;
 localStorage.setItem(fantasyStorageKey(2026),JSON.stringify(elsewhere));
 await click(host.querySelector(`[aria-label="Dodaj ${players[9].name}"]`));
 expect(entry().transfersUsed).toBe(2);expect(entry().slots[0]).toBe('p0');
 expect(host.textContent).toContain('Wykorzystano 2 z 2 zmian');
});

test('formation arrows wrap through four layouts without spending transfers or losing the captain',async()=>{
 await render();await fill();await click(button('Zatwierdź skład'));
 await pick(0,players[9]);await pick(1,players[10]);
 const original=entry();
 for(const formation of ['1-2-3-2','1-3-2-2','1-2-4-1','1-3-3-1']) {
  await click(formationArrow('next'));
  expect(entry().formationId).toBe(formation);
  expect(entry().slots).toEqual(original.slots);
  expect(entry().captainId).toBe(original.captainId);
  expect(entry().transfersUsed).toBe(2);
  expect(host.querySelectorAll('.mlpn-fantasy-position')).toHaveLength(8);
 }
 await click(formationArrow('previous'));expect(entry().formationId).toBe('1-2-4-1');
 await act(async()=>root.unmount());root=createRoot(host);await render();
 expect(host.querySelector('.mlpn-fantasy-formation-title').textContent).toContain('1-2-4-1');
 expect(entry().slots).toEqual(original.slots);expect(entry().transfersUsed).toBe(2);
});
