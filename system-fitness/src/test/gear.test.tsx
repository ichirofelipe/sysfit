import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { GearLoadout } from '../screens/profile/GearLoadout';
import { statDisplay } from '../components/statDisplay';
import type { Item } from '../services/forge';

const weapon:Item={
  item:'arc',label:'Arc Katana',slot:'Weapon',art:9,owned:true,worn:true,
  acquired:'2026-12-28',juvenile:null,awakened:null,ascended:null,mastery:null,
  required_rank:'E',gold:180,tokens:0,iron:0,sessions:0,clears:0,
};

it('shows only worn relic stats and previews the spare bonus separately',()=>{
  const current:Item={...weapon,item:'brass-weapon',label:'Rover Shortsword',rarity:'Uncommon',art:18,bonus:1};
  const spare:Item={...weapon,item:'regent-weapon',label:'Dragon Axe',rarity:'Legendary',art:30,bonus:4,worn:false};
  render(<MemoryRouter><GearLoadout owned={[current,spare]} inspect={vi.fn()}/></MemoryRouter>);
  const bonuses=within(screen.getByLabelText('Equipment stats'));
  expect(bonuses.getByText('+1')).toBeVisible();
  expect(bonuses.queryByText('+4')).toBeNull();
  expect(screen.getByRole('button',{name:'Dragon Axe · Legendary · +4 Attack'})).toHaveTextContent('+4 Attack');
});

it('shows the layered kit and color-coded combat totals as soon as the inventory opens',()=>{
  const kit:Item[]=[
    {...weapon,item:'brass-weapon',label:'Rover Shortsword',art:18,bonus:1},
    {...weapon,item:'grove-head',label:'Briar Hood',slot:'Head',art:20,bonus:2},
    {...weapon,item:'tempest-aura',label:'Thunder Halo',slot:'Aura',art:34,bonus:3},
    {...weapon,item:'brass-back',label:'Rover Mantle',slot:'Back',art:19,bonus:1},
    {...weapon,item:'regent-armor',label:'Regent Plate',slot:'Armor',art:29,bonus:4},
    {...weapon,item:'ember',label:'Ember Wolf',slot:'Companion',art:0},
  ];
  const {rerender}=render(<MemoryRouter><GearLoadout owned={kit} inspect={vi.fn()}/></MemoryRouter>);
  expect(screen.getByRole('img',{name:kit.map(i=>i.label).join(', ')})).toBeVisible();
  const bonuses=within(screen.getByRole('group',{name:'Equipment stats'}));
  for(const [label,stat] of [
    ['Attack +1','strength'],['Agility +2','agility'],['Guard +3%','endurance'],
    ['Speed +1','speed'],['HP +4','stamina'],
  ] as const){
    const bonus=bonuses.getByRole('img',{name:label});
    expect(bonus.querySelector('svg')).toHaveAttribute('stroke',statDisplay[stat].color);
  }
  expect(screen.queryByText(/Fang · Extra strike damage/)).toBeNull();
  expect(screen.queryByText(/Loadout & bonuses/i)).toBeNull();
  const withoutCape=kit.map(i=>({...i,worn:i.slot!=='Back'}));
  rerender(<MemoryRouter><GearLoadout owned={withoutCape} inspect={vi.fn()}/></MemoryRouter>);
  expect(bonuses.getByRole('img',{name:'Speed +0'})).toBeVisible();
  expect(screen.getByRole('button',{name:'Back 1 available'})).toBeVisible();
});

it('keeps dungeon-only weapon damage in the attack cell and removes it when unequipped',()=>{
  const sword:Item={...weapon,item:'blade',label:'Warden Greatsword',art:14};
  const view=(items:Item[])=><MemoryRouter><GearLoadout owned={items} inspect={vi.fn()}/></MemoryRouter>;
  const {rerender}=render(view([weapon,{...sword,worn:false}]));
  const equipped=within(screen.getByRole('region',{name:'Current loadout'}));
  const row=within(equipped.getByRole('group',{name:'Equipment stats'}));
  expect(row.getAllByRole('img')).toHaveLength(5);
  expect(row.getByRole('img',{name:'Attack +3 in Dungeon Gates only'})).toHaveTextContent('Gate ATK');
  expect(equipped.queryByText(/workout XP/)).toBeNull();
  rerender(view([sword]));
  expect(row.getByRole('img',{name:'Attack +6 in Dungeon Gates only'})).toBeVisible();
  rerender(view([{...sword,worn:false}]));
  expect(row.getByRole('img',{name:'Attack +0'})).toBeVisible();
  expect(row.queryByText('Gate ATK')).toBeNull();
});

it('keeps all six slots and the backpack accessible with no equipment',()=>{
  render(<MemoryRouter><GearLoadout owned={[]} inspect={vi.fn()}/></MemoryRouter>);
  expect(screen.getAllByRole('button',{name:/Empty/})).toHaveLength(6);
  expect(screen.getByText('0 / 6 slots')).toBeInTheDocument();
  const bag=within(screen.getByRole('region',{name:'Owned items'}));
  expect(bag.getByText('0 owned')).toBeVisible();
  expect(bag.queryAllByRole('button')).toHaveLength(0);
  expect(screen.queryByRole('link')).toBeNull();
});

it('offers a choice when multiple items fit an empty slot',()=>{
  const inspect=vi.fn();
  const spare:Item={...weapon,item:'blade',label:'Warden Greatsword',art:14,worn:false};
  render(<MemoryRouter><GearLoadout owned={[spare,{...weapon,worn:false}]} inspect={inspect}/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button',{name:'Weapon 2 available'}));
  const chooser=within(screen.getByRole('dialog'));
  fireEvent.click(chooser.getByRole('button',{name:/Arc Katana/}));
  expect(inspect).toHaveBeenCalledWith('arc');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('lists equipped and spare items once each in the backpack, with an equipped indicator',()=>{
  const inspect=vi.fn();
  const spare:Item={...weapon,item:'blade',label:'Warden Greatsword',art:14,worn:false};
  render(<MemoryRouter><GearLoadout owned={[spare,weapon]} inspect={inspect}/></MemoryRouter>);
  const bag=within(screen.getByRole('region',{name:'Owned items'}));
  expect(bag.getByText('2 owned')).toBeVisible();
  expect(bag.getAllByRole('button')).toHaveLength(2);
  expect(bag.getAllByRole('button',{name:/Equipped/})).toHaveLength(1);
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Weapon Arc Katana'}));
  fireEvent.click(bag.getByRole('button',{name:/Arc Katana .*Equipped/}));
  fireEvent.click(bag.getByRole('button',{name:/Warden Greatsword/}));
  expect(inspect.mock.calls).toEqual([['arc'],['arc'],['blade']]);
});
