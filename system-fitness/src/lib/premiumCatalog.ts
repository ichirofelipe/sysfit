import { portraitSets, sets, isSet, portraits, setArt } from './hunterArt';
import type { CosmeticItem, PremiumFeature, PremiumPlan, StoreCategory } from '../domain/types';

export interface PremiumStoreListing {
  id: string;
  name: string;
  rarity: 'common' | 'uncommon' | 'rare';
  cat: string;
  priceCoins: number;
  col: string;
  desc: string;
}

export const PREMIUM_FEATURES: PremiumFeature[] = [
  { title: 'Rank-up cinematic effects', description: 'Custom animations per rank tier' },
  { title: 'Exclusive UI themes', description: 'Obsidian, Crimson, Void, and more' },
  { title: 'Clan creation', description: 'Build and lead your own clan' },
  { title: 'Premium title & emote pack', description: '20+ exclusive identity items' },
  { title: 'Sigil color customization', description: 'Personalize your rank sigil' },
];

export const PREMIUM_PLANS: PremiumPlan[] = [
  { id: 'monthly', label: 'Monthly', price: 'PHP 199', period: 'per month' },
  { id: 'yearly', label: 'Yearly', price: 'PHP 1,499', period: 'per year', savingsLabel: 'Save 37%', recommended: true },
];

const COSMETIC_LIBRARY: Record<Exclude<StoreCategory, 'equipment'>, CosmeticItem[]> = {
  themes: [
    { id: 'theme-monarch', name: 'Monarch Theme', category: 'themes', previewColor: '#ff3a5c', previewLabel: 'Monarch', requirement: 'Premium', price: 'Included', borderColor: '#993556' },
    { id: 'theme-jade', name: 'Jade Theme', category: 'themes', previewColor: '#00ff88', previewLabel: 'Jade', requirement: 'Rank A+', price: 'Free', borderColor: '#0F6E56' },
    { id: 'theme-obsidian', name: 'Obsidian Theme', category: 'themes', previewColor: '#2a1800', previewLabel: 'Obsidian', requirement: 'Premium', price: 'PHP 149', borderColor: '#0d2a46' },
    { id: 'theme-void', name: 'Void Theme', category: 'themes', previewColor: '#1e1848', previewLabel: 'Void', requirement: 'Premium', price: 'PHP 149', borderColor: '#0d2a46' },
  ],
  titles: [
    { id: 'title-iron-willed', name: 'Iron Willed', category: 'titles', previewColor: '#00b8ff', previewLabel: 'Title', requirement: '50 strength missions', price: 'Free', borderColor: '#0d2a46' },
    { id: 'title-speed-demon', name: 'Speed Demon', category: 'titles', previewColor: '#ffc040', previewLabel: 'Title', requirement: 'Speed stat 80', price: 'Free', borderColor: '#4a3510' },
    { id: 'title-shadow-vanguard', name: 'Shadow Vanguard', category: 'titles', previewColor: '#b060ff', previewLabel: 'Title', requirement: 'Premium', price: 'Included', borderColor: '#241046' },
    { id: 'title-system-scion', name: 'System Scion', category: 'titles', previewColor: '#ff7a20', previewLabel: 'Title', requirement: 'Premium', price: 'PHP 99', borderColor: '#4a1f06' },
  ],
  effects: [
    { id: 'effect-name-glow', name: 'Name Glow Effect', category: 'effects', previewColor: '#00b8ff', previewLabel: 'FX', requirement: 'Store unlock', price: '150 coins', borderColor: '#0d2a46' },
    { id: 'effect-name-glitch', name: 'Name Glitch FX', category: 'effects', previewColor: '#c8d0ff', previewLabel: 'FX', requirement: 'Store unlock', price: '350 coins', borderColor: '#2a3555' },
    { id: 'effect-gold-trim', name: 'Gold Sigil Trim', category: 'effects', previewColor: '#ffc040', previewLabel: 'FX', requirement: 'Store unlock', price: '250 coins', borderColor: '#4a3510' },
    { id: 'effect-void-trail', name: 'Void Signal Trail', category: 'effects', previewColor: '#b060ff', previewLabel: 'FX', requirement: 'Store unlock', price: '600 coins', borderColor: '#241046' },
  ],
};

export const PREMIUM_STORE_COSMETICS: PremiumStoreListing[] = [
  { id: 'bg-brass', name: 'Clocktower Harbor', rarity: 'common', cat: 'Background', priceCoins: 240, col: '#ffca82', desc: 'Watch the last airships sail past a city of clocks.' },
  { id: 'name-brass', name: 'Copper Sunset', rarity: 'common', cat: 'Name', priceCoins: 130, col: '#ffca82', desc: 'Amber lettering with a deep copper shadow.' },
  { id: 'sigil-brass', name: 'Hourglass', rarity: 'common', cat: 'Sigil', priceCoins: 180, col: '#ffca82', desc: 'A brass hourglass beside your rank.' },
  { id: 'bg-grove', name: 'Evergreen Falls', rarity: 'uncommon', cat: 'Background', priceCoins: 430, col: '#60ffc0', desc: 'A hidden gate above a forest waterfall.' },
  { id: 'name-grove', name: 'Springwater', rarity: 'uncommon', cat: 'Name', priceCoins: 230, col: '#60ffc0', desc: 'Mint lettering with an emerald glow.' },
  { id: 'sigil-grove', name: 'Forest Guardian', rarity: 'uncommon', cat: 'Sigil', priceCoins: 350, col: '#60ffc0', desc: 'A stag crowned with emerald antlers.' },
  { id: 'bg-tempest', name: 'Storm Spire', rarity: 'rare', cat: 'Background', priceCoins: 680, col: '#79caff', desc: 'A floating citadel in the eye of a storm.' },
  { id: 'name-tempest', name: 'Arc Light', rarity: 'rare', cat: 'Name', priceCoins: 350, col: '#79caff', desc: 'Ice blue lettering with a cobalt shadow.' },
  { id: 'sigil-tempest', name: 'Skybreaker', rarity: 'rare', cat: 'Sigil', priceCoins: 560, col: '#79caff', desc: 'A hawk forged from lightning.' },
  { id: 'bg-regent', name: 'Dragon Eclipse', rarity: 'rare', cat: 'Background', priceCoins: 950, col: '#ff9c71', desc: 'A dragon circles the last light above the capital.' },
  { id: 'name-regent', name: 'Imperial Flame', rarity: 'rare', cat: 'Name', priceCoins: 490, col: '#ff9c71', desc: 'Pale gold lettering over a crimson glow.' },
  { id: 'sigil-regent', name: 'Dragon Regent', rarity: 'rare', cat: 'Sigil', priceCoins: 800, col: '#ff9c71', desc: 'A golden dragon guards your rank.' },
  ...sets.map((id): PremiumStoreListing => ({
    id,name:portraitSets[id].name,rarity:'rare',cat:'Profile',col:portraitSets[id].color,
    priceCoins:portraitSets[id].price,
    desc:'Includes both male and female versions. Equip as a banner here or select either as your profile picture in Profile.',
  })),
  { id: 'frame-solar', name: 'Sunforged Frame', rarity: 'uncommon', cat: 'Frame', priceCoins: 480, col: '#ffca63', desc: 'Gilded sunbursts and amber inlays along the outer edge.' },
  { id: 'sigil-solar', name: 'Solar Lion', rarity: 'rare', cat: 'Sigil', priceCoins: 540, col: '#ffca63', desc: 'A radiant lion crest beside your rank.' },
  { id: 'name-solar', name: 'Daybreak', rarity: 'uncommon', cat: 'Name', priceCoins: 260, col: '#ffca63', desc: 'Warm gold lettering with a sunlit flare.' },
  { id: 'bg-solar', name: 'Sunfall Temple', rarity: 'rare', cat: 'Background', priceCoins: 550, col: '#ffca63', desc: 'An eclipse above the golden mountain sanctuary.' },
  { id: 'frame-frost', name: 'Glacier Frame', rarity: 'uncommon', cat: 'Frame', priceCoins: 420, col: '#55ffeb', desc: 'Crystal facets with an icy turquoise edge.' },
  { id: 'sigil-frost', name: 'Polar Star', rarity: 'uncommon', cat: 'Sigil', priceCoins: 320, col: '#55ffeb', desc: 'An eight-pointed ice crystal beside your rank.' },
  { id: 'name-frost', name: 'Northern Lights', rarity: 'uncommon', cat: 'Name', priceCoins: 220, col: '#55ffeb', desc: 'Mint lettering over ribbons of aurora light.' },
  { id: 'bg-aurora', name: 'Aurora Lake', rarity: 'uncommon', cat: 'Background', priceCoins: 480, col: '#55ffeb', desc: 'Northern lights reflected in a still mountain lake.' },
  { id: 'frame-oni', name: 'Shogun Frame', rarity: 'rare', cat: 'Frame', priceCoins: 560, col: '#ff6278', desc: 'Crimson blade cuts across black lacquer.' },
  { id: 'sigil-oni', name: 'Crimson Oni', rarity: 'rare', cat: 'Sigil', priceCoins: 650, col: '#ff6278', desc: 'A horned scarlet mask beside your rank.' },
  { id: 'name-oni', name: 'Blood Moon', rarity: 'uncommon', cat: 'Name', priceCoins: 340, col: '#ff6278', desc: 'Rose lettering with scarlet blade trails.' },
  { id: 'bg-shrine', name: 'Midnight Shrine', rarity: 'rare', cat: 'Background', priceCoins: 700, col: '#ff6278', desc: 'A crimson moon above a secluded mountain shrine.' },
  { id: 'sigil-drake', name: 'Azure Drake', rarity: 'uncommon', cat: 'Sigil', priceCoins: 450, col: '#55afff', desc: 'A sapphire dragon crest beside your rank.' },
  { id: 'frame-carbon', name: 'Carbon Frame', rarity: 'common', cat: 'Frame', priceCoins: 180, col: '#6a7aaa', desc: 'Brushed steel and carbon armor with blue light strips around your hunter card.' },
  { id: 'name-glow', name: 'Name Glow Effect', rarity: 'common', cat: 'Name', priceCoins: 150, col: '#00b8ff', desc: 'A bright blue electric glow around your hunter name.' },
  { id: 'sigil-gold', name: 'Gold Sigil Trim', rarity: 'uncommon', cat: 'Sigil', priceCoins: 250, col: '#ffc040', desc: 'A winged golden crown beside your rank.' },
  { id: 'frame-neon', name: 'Neon Frame', rarity: 'uncommon', cat: 'Frame', priceCoins: 320, col: '#00e8d0', desc: 'Pulsing cyan light around your hunter card.' },
  { id: 'name-glitch', name: 'Name Glitch FX', rarity: 'uncommon', cat: 'Name', priceCoins: 350, col: '#c8d0ff', desc: 'A two-tone split effect on your hunter name.' },
  { id: 'bg-matrix', name: 'Matrix Background', rarity: 'uncommon', cat: 'Background', priceCoins: 400, col: '#00ff88', desc: 'An emerald skyline and a floating crystal behind your hunter.' },
  { id: 'sigil-void', name: 'Void Sigil Skin', rarity: 'rare', cat: 'Sigil', priceCoins: 800, col: '#b060ff', desc: 'A violet eye wreathed in amethyst flames beside your rank.' },
  { id: 'bg-void', name: 'Void Background', rarity: 'rare', cat: 'Background', priceCoins: 900, col: '#b060ff', desc: 'A violet black hole over a distant citadel.' },
];

export const PREMIUM_STORE_EMOTES: PremiumStoreListing[] = [
  { id: 'em-brass', name: 'Last Laugh', rarity: 'common', cat: 'Emote', priceCoins: 100, col: '#ffca82', desc: 'Share a laugh with the crew.' },
  { id: 'em-grove', name: 'Forest Heart', rarity: 'uncommon', cat: 'Emote', priceCoins: 210, col: '#60ffc0', desc: 'Send your squad a little love.' },
  { id: 'em-tempest', name: 'Thunderstruck', rarity: 'rare', cat: 'Emote', priceCoins: 620, col: '#79caff', desc: 'React to a close finish with a bolt of lightning.' },
  { id: 'em-regent', name: 'Royal Smirk', rarity: 'rare', cat: 'Emote', priceCoins: 890, col: '#ff9c71', desc: 'Give your rivals a royal smile.' },
  { id: 'em-ack', name: 'System Acknowledged', rarity: 'common', cat: 'Status', priceCoins: 80, col: '#00b8ff', desc: 'Classic system acknowledgement.' },
  { id: 'em-grind', name: 'In the Grind', rarity: 'common', cat: 'Status', priceCoins: 80, col: '#00ff88', desc: "A little extra motivation for your next training session." },
  { id: 'em-silent', name: 'Silent Protocol', rarity: 'common', cat: 'Status', priceCoins: 100, col: '#6a7aaa', desc: 'Say nothing. Let the output speak.' },
  { id: 'em-ranked', name: 'Rank Up', rarity: 'uncommon', cat: 'Flex', priceCoins: 200, col: '#ffc040', desc: 'Unlock after one camera-checked promotion.' },
  { id: 'em-streak', name: 'Streak Fire', rarity: 'uncommon', cat: 'Status', priceCoins: 200, col: '#ff7a20', desc: 'Flex your active streak.' },
  { id: 'em-iron', name: 'Iron Will', rarity: 'uncommon', cat: 'Flex', priceCoins: 220, col: '#ff3a5c', desc: 'For hunters who never skip.' },
  { id: 'em-void', name: 'Void Signal', rarity: 'rare', cat: 'Emote', priceCoins: 600, col: '#af73ff', desc: 'Call a spectral dragon through a black hole.' },
  { id: 'em-monarch', name: 'Monarch Seal', rarity: 'rare', cat: 'Emote', priceCoins: 999, col: '#ffc754', desc: 'Send a blazing phoenix crown. Available after ten camera-checked Arena clears.' },
];

export function shopImage(id:string) {
  if (isSet(id)) return portraits[setArt(id,'male')];
  const version=id==='em-monarch'||id==='em-void'?'-v2':'';
  return '/shop/'+id+version+'.webp';
}

export const isEmote = (id:string) => id.startsWith('em-');

export function findSticker(text:string) {
  return PREMIUM_STORE_EMOTES.find(e=>text===':'+e.id+':');
}

/** Retire legacy sticker slots on the next outfit change. Ownership is separate. */
export function outfitWith(outfit: string[], id: string, remove = false) {
  const slot = id.split('-')[0];
  const kept = outfit.filter(item => !isEmote(item) && item.split('-')[0] !== slot);
  return remove || isEmote(id) ? kept : [...kept, id];
}

export const PREMIUM_STORE_ITEM_PRICE_MAP: Record<string, number> = Object.fromEntries(
  [...PREMIUM_STORE_COSMETICS, ...PREMIUM_STORE_EMOTES].map((item) => [item.id, item.priceCoins]),
);

export function getPremiumCosmeticsByCategory(category: StoreCategory): CosmeticItem[] {
  if (category === 'equipment') return [];
  return COSMETIC_LIBRARY[category];
}

export function getPremiumPlanCopy(planId: string) {
  return PREMIUM_PLANS.find((plan) => plan.id === planId) ?? PREMIUM_PLANS[0];
}
