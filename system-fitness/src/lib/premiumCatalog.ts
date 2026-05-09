import type { CosmeticItem, PremiumFeature, PremiumPlan, StoreCategory } from '../domain/types';

export interface PremiumStoreListing {
  id: string;
  name: string;
  rarity: 'common' | 'uncommon' | 'rare';
  cat: string;
  priceCoins: number;
  col: string;
  desc: string;
  icon?: string;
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
  { id: 'frame-carbon', name: 'Carbon Frame', rarity: 'common', cat: 'Frame', priceCoins: 180, col: '#6a7aaa', desc: 'Dark carbon pattern on profile card border.' },
  { id: 'name-glow', name: 'Name Glow Effect', rarity: 'common', cat: 'FX', priceCoins: 150, col: '#00b8ff', desc: 'Your hunter name glows in your rank accent color.' },
  { id: 'sigil-gold', name: 'Gold Sigil Trim', rarity: 'uncommon', cat: 'Sigil', priceCoins: 250, col: '#ffc040', desc: 'Adds a gold trim ring to your rank sigil display.' },
  { id: 'frame-neon', name: 'Neon Frame', rarity: 'uncommon', cat: 'Frame', priceCoins: 320, col: '#00e8d0', desc: 'Animated neon border that pulses to your streak cadence.' },
  { id: 'name-glitch', name: 'Name Glitch FX', rarity: 'uncommon', cat: 'FX', priceCoins: 350, col: '#c8d0ff', desc: 'SS-tier glitch animation on your hunter name.' },
  { id: 'bg-matrix', name: 'Matrix Background', rarity: 'uncommon', cat: 'Profile', priceCoins: 400, col: '#00ff88', desc: 'Falling-code background effect on profile card.' },
  { id: 'sigil-void', name: 'Void Sigil Skin', rarity: 'rare', cat: 'Sigil', priceCoins: 800, col: '#b060ff', desc: 'Replaces sigil background with deep-void particle effect.' },
  { id: 'bg-void', name: 'Void Background', rarity: 'rare', cat: 'Profile', priceCoins: 900, col: '#b060ff', desc: 'Animated void-rift background.' },
];

export const PREMIUM_STORE_EMOTES: PremiumStoreListing[] = [
  { id: 'em-ack', name: 'System Acknowledged', rarity: 'common', cat: 'Status', priceCoins: 80, col: '#00b8ff', icon: '\u25C8', desc: 'Classic system acknowledgement.' },
  { id: 'em-grind', name: 'In the Grind', rarity: 'common', cat: 'Status', priceCoins: 80, col: '#00ff88', icon: '\u2699', desc: "Show your clan you're deep in a training cycle." },
  { id: 'em-silent', name: 'Silent Protocol', rarity: 'common', cat: 'Status', priceCoins: 100, col: '#6a7aaa', icon: '\u2014', desc: 'Say nothing. Let the output speak.' },
  { id: 'em-ranked', name: 'Rank Up', rarity: 'uncommon', cat: 'Flex', priceCoins: 200, col: '#ffc040', icon: '\u25B2', desc: 'Celebrate a rank promotion with your clan.' },
  { id: 'em-streak', name: 'Streak Fire', rarity: 'uncommon', cat: 'Status', priceCoins: 200, col: '#ff7a20', icon: '\u25C6', desc: 'Flex your active streak.' },
  { id: 'em-iron', name: 'Iron Will', rarity: 'uncommon', cat: 'Flex', priceCoins: 220, col: '#ff3a5c', icon: '\u2B21', desc: 'For hunters who never skip.' },
  { id: 'em-void', name: 'Void Signal', rarity: 'rare', cat: 'Rare', priceCoins: 600, col: '#b060ff', icon: '\u221E', desc: 'Only hunters who have glimpsed beyond classification use this.' },
  { id: 'em-monarch', name: 'Monarch Seal', rarity: 'rare', cat: 'Rare', priceCoins: 999, col: '#b060ff', icon: '?', desc: 'Rumoured to exist. No one knows the unlock condition.' },
];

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
