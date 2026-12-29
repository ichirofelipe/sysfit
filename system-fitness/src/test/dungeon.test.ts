import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fullSet, gates, enemies, defensePosition, meterPosition, powers } from '../lib/dungeon';
import { hunterRanks } from '../lib/hunterArt';

it('has one unique encounter for each rank, with transparent boss art',()=>{
  expect(gates.map(g=>g.rank)).toEqual(hunterRanks);
  expect(new Set(gates.map(g=>g.boss)).size).toBe(9);
  const lineup=gates.flatMap((_,i)=>enemies(i));
  expect(new Set(lineup.map(e=>e.art)).size).toBe(27);
  for(const {art} of lineup){
    const image=readFileSync('public'+art);
    expect(image.toString('ascii',8,12)).toBe('WEBP');
    expect(image[20]&16).toBe(16);
  }
});

it('aligns a legacy enemy blade with server block and perfect boundaries',()=>{
  for(const intent of ['Strike','Crush','Feint']){
    for(const radius of [440,312]){
      const d={impact:2190,radius,perfect:Math.floor(radius/3),hit:25};
      const marker=(ms:number)=>defensePosition(ms,d,intent);
      expect(marker(0)).toBe(0);
      expect(marker(d.impact-d.radius)).toBe(52);
      expect(marker(d.impact)).toBe(68);
      expect(marker(d.impact+d.radius)).toBe(84);
      expect(marker(d.impact+d.perfect)).toBeCloseTo(68+16*d.perfect/d.radius);
      expect(marker(10000)).toBe(100);
      for(let t=0;t<d.impact-d.radius;t+=5)expect(marker(t)).toBeLessThan(52);
    }
  }
});

it('follows both false starts, then crosses the actual attack and defense windows',()=>{
  const route:[number,number][]=[[0,0],[18,38],[28,21],[41,42],[51,26],[70,50],[100,100]];
  for(const [t,pos] of route){
    expect(meterPosition(t*10,1000,route)).toBeCloseTo(pos);
    expect(meterPosition(2000-t*10,1000,route)).toBeCloseTo(pos);
  }
  const d={impact:2000,radius:350,perfect:116,hit:20,path:[[0,0],[40,46],[60,21],[100,52]] as [number,number][]};
  expect(defensePosition(1050,d,'Feint')).toBeCloseTo(46);
  expect(defensePosition(1250,d,'Feint')).toBeCloseTo(21);
  expect(defensePosition(2000,d,'Feint')).toBeCloseTo(68);
});

it('keeps the marker in step with the server on both sides of the bar',()=>{
  for(const span of [1050,1450,1950]){
    expect([0,.5,1,1.5,2,4.5].map(t=>meterPosition(span*t,span))).toEqual([0,50,100,50,0,50]);
  }
  expect(fullSet(['helm','blade','aura'])).toBe(false);
  expect(fullSet(['helm','blade','plate','ember'])).toBe(true);
  expect(Object.keys(powers)).toHaveLength(16);
});

it('aligns defense feedback with every agility window including both edges',()=>{
  for(const extent of [12,14.28,17,21]){
    const d={extent,impact:2200,radius:400,perfect:130,hit:15,path:[[0,0],[60,47],[75,32],[100,52]] as [number,number][]};
    for(let ms=0;ms<1800;ms+=7)expect(defensePosition(ms,d,'Strike')).toBeLessThan(68-extent);
    expect(defensePosition(1800,d,'Strike')).toBeCloseTo(68-extent);
    expect(defensePosition(2070,d,'Strike')).toBeCloseTo(68-extent*130/400);
    expect(defensePosition(2200,d,'Strike')).toBeCloseTo(68);
    expect(defensePosition(2600,d,'Strike')).toBeCloseTo(68+extent);
  }
});
