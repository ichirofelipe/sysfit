import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { GearLoadout } from '../screens/profile/GearLoadout';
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
  const bonuses=within(screen.getByLabelText('Relic bonuses'));
  expect(bonuses.getByText('+1')).toBeVisible();
  expect(bonuses.queryByText('+4')).toBeNull();
  expect(screen.getByText('Legendary · +4 Attack')).toBeVisible();
});

it('keeps all six slots and the backpack accessible with no equipment',()=>{
  render(<MemoryRouter><GearLoadout owned={[]} inspect={vi.fn()}/></MemoryRouter>);
  expect(screen.getAllByRole('button',{name:/Empty/})).toHaveLength(6);
  expect(screen.getByText('0 / 6 slots')).toBeInTheDocument();
  expect(screen.getByRole('region',{name:'Unequipped items'})).toBeInTheDocument();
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

it('selects the worn item from the slot and its replacement from the backpack',()=>{
  const inspect=vi.fn();
  const spare:Item={...weapon,item:'blade',label:'Warden Greatsword',art:14,worn:false};
  render(<MemoryRouter><GearLoadout owned={[spare,weapon]} inspect={inspect}/></MemoryRouter>);
  const bag=within(screen.getByRole('region',{name:'Unequipped items'}));
  expect(bag.queryByText('Arc Katana')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Weapon Arc Katana'}));
  fireEvent.click(bag.getByRole('button',{name:/Warden Greatsword/}));
  expect(inspect.mock.calls).toEqual([['arc'],['blade']]);
});
