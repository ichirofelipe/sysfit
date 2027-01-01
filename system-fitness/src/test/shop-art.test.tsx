import { trophies } from '../lib/trophies';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { PREMIUM_STORE_COSMETICS, PREMIUM_STORE_EMOTES, outfitWith, shopImage } from '../lib/premiumCatalog';
import { HunterStrip } from '../components/HunterStrip';
import { HunterBanner } from '../screens/profile/HunterBanner';

it('ships distinct WebP artwork for every listing with transparent overlays', () => {
  const items = [...PREMIUM_STORE_COSMETICS, ...PREMIUM_STORE_EMOTES];
  expect(new Set(items.map(item => shopImage(item.id))).size).toBe(items.length);
  for (const { id } of items) {
    const data = readFileSync(join('public', shopImage(id)));
    expect(data.toString('ascii', 8, 12), id).toBe('WEBP');
    if (/^(em|frame|sigil)-/.test(id)) {
      expect(data.toString('ascii', 12, 16), id).toBe('VP8X');
      expect(data[20] & 0x10, id).toBe(0x10); // WebP alpha flag
    }
  }
});

it('ignores legacy emotes on personal and public hunter cards',()=>{
  const outfit=['em-void','em-iron','sigil-gold'];
  const card=render(<>
    <HunterBanner preview name="Hunter" title="Hunter" outfit={outfit}/>
    <HunterStrip name="Hunter" rank="D" card={{id:'hunter',outfit,hunter_art:null}}/>
  </>);
  expect(card.container.querySelector('img[src*="/shop/em-"]')).toBeNull();
  expect(card.container.querySelectorAll('img[src*="sigil-gold"]')).toHaveLength(2);
});

it('uses available art for earned pins and the first title on the card',()=>{
  expect(new Set(trophies.map(t=>t.id)).size).toBe(trophies.length);
  for(const t of trophies){
    const art=readFileSync(join('public',t.image));
    if(t.id.startsWith('champ-')){
      const svg=new DOMParser().parseFromString(art.toString(),'image/svg+xml');
      expect(svg.documentElement.tagName).toBe('svg');
      expect(svg.querySelector('path')).toBeTruthy();
    }else expect(art.toString('ascii',8,12)).toBe('WEBP');
  }
  const winner=render(<HunterBanner preview name="Hunter" title="Base" pins={['champ-overall']}/>);
  expect(winner.getByText('Grand Champion')).toBeInTheDocument();
  winner.unmount();
  const card=render(<HunterBanner preview name="Hunter" title="Base" pins={['rival','rank-D','prestige']} />);
  expect(card.getByText('Duelist')).toBeInTheDocument();
  expect(card.getByAltText('Awakened')).toBeInTheDocument();
  expect(card.getByAltText('Eternal')).toBeInTheDocument();
  card.rerender(<HunterBanner preview name="Hunter" title="Base" pins={[]} />);
  expect(card.getByText('Base')).toBeInTheDocument();
  expect(card.queryByText('Duelist')).toBeNull();
});

it('keeps the rim outside the portrait and sigil separate from the picture',()=>{
  const outfit=['frame-solar','bg-shrine','sigil-drake','name-frost'];
  const {container,queryByRole}=render(<HunterBanner preview name="Hunter" title="Scout" art="portrait-lion-female" outfit={outfit}/>);
  // The shop's portrait selection alone cannot establish the hunter's gender.
  expect(queryByRole('img',{name:/^Gender/})).toBeNull();
  const card=container.querySelector('section')!;
  const asset=(id:string)=>container.querySelector('img[src="'+shopImage(id)+'"]');
  expect(card.parentElement).toContainElement(asset('frame-solar'));
  expect(card).not.toContainElement(asset('frame-solar'));
  for(const id of outfit.slice(1))expect(card).toContainElement(asset(id));
  const sigil=asset('sigil-drake')!;
  expect(sigil.previousElementSibling).toHaveTextContent(/Rank/);
  expect(card.querySelector('img[src="/hunters/portrait-lion-female.webp"]')).toBeInTheDocument();
});

it('previews one item per slot while preserving the equipped outfit', () => {
  const layers = ['frame-neon', 'sigil-void', 'bg-matrix', 'name-glitch'];
  const equipped = [...layers, 'em-ack'];
  const preview = outfitWith(equipped, 'em-grind');
  const { container } = render(<HunterBanner preview name="Hunter" title="Ranger" outfit={preview} />);
  expect(preview).toEqual(layers);
  expect(outfitWith(equipped,'frame-carbon')).toEqual([...layers.slice(1),'frame-carbon']);
  for (const id of layers) {
    expect(container.querySelector('img[src="' + shopImage(id) + '"]')).toBeInTheDocument();
  }
  expect(container.querySelector('img[src="/shop/em-ack.webp"]')).toBeNull();
  expect(outfitWith(preview, 'em-grind', true)).toEqual(layers);
  expect(equipped).toEqual([...layers, 'em-ack']);
});
