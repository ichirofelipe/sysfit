# System Fitness — Game Design Document v7.0

> Derived from GDD v6 (PDF) + GDD v7 Inventory Economy Revision  
> This document supersedes v6 in all areas listed in the changelog below.  
> Sections not listed in the changelog are unchanged from v6.

---

## Changelog — v6 → v7

| Area | v6 | v7 |
|---|---|---|
| Onboarding equipment step | Self-declared: bodyweight / bands / dumbbells / full gym | **Removed.** Players start with bodyweight only. |
| Calibration tests | 4 tests: strength, squat, stamina, plank/core | **3 tests: strength, squat, stamina.** Core test removed. |
| Equipment model | Onboarding declaration, persistent | **Ownership economy.** Buy from store with coins. |
| Currency | Not present | **Coins** earned via missions and milestones. |
| Store | Cosmetics only | **Equipment tab added.** Full catalog with rarity and pricing. |
| Profile inventory | Manual toggle editor ("I have this gear") | **Read-only summary** of owned equipment + inventory modal entry. |
| Inventory surface | Standalone mock pages | **Profile modal is the canonical surface.** Standalone pages removed. |
| Rank exam gates | Equipment selector during exam | **Ownership check only.** No selector. System checks owned items. |
| Mission loadout | Implicit from onboarding declaration | **Explicit loadout selector** from owned equipment at mission start. |
| Discipline calibration | Calibrated at onboarding | **Behavioral only.** Earned through streaks, consistency, adherence. |

---

## 00 Core Vision

System Fitness is not a workout tracker. It is a real-life leveling system — a gamified fitness experience where the user's body is the character and every physical action contributes to measurable progression.

**The emotional core:** a user should never think "I did a workout." They should think "I became stronger."

### Core loop

1. Complete onboarding → start with bodyweight only
2. Complete prescribed sessions → earn XP, stats, coins
3. Spend coins in the store → unlock equipment
4. Owned gear expands available exercise pool
5. Complete missions with your chosen loadout
6. Rank exams check owned equipment against requirements
7. New rank unlocks harder prescriptions and higher store items
8. Repeat

---

## 01 Onboarding Flow v7

The onboarding flow is now:

1. Hype screen
2. Profile setup
3. Training history
4. Calibration intro + 3 tests
5. Stats and tier reveal
6. Rank assignment
7. Permissions
8. First mission prescribed

**Removed from v6:** the Equipment inventory onboarding step.  
Players are never asked to self-report owned gear. The system assumes bodyweight only at start.

### Calibration tests (3)

| Test | What is measured |
|---|---|
| Strength — Max pushups | Upper body strength baseline |
| Lower body — Max squats | Lower body strength baseline |
| Stamina — 3 min aerobic | Cardio capacity (high knees / step test / GPS run) |

**Removed from v6:** Core / plank calibration test.

**Discipline** is not calibrated at onboarding. It is earned behaviorally through:
- streaks
- rest day compliance
- weekly mission completion rate
- adherence patterns over time

**Recovery** is not calibrated at onboarding. The system uses a conservative hidden baseline of `50`.

---

## 02 Equipment Ownership Model

### Default starting state

Every new player starts with:
- `ownedEquipmentItemIds: ['bodyweight']`
- `preferredMissionLoadoutItemIds: ['bodyweight']`
- `coins: 0`

### Equipment catalog

#### Starter
| ID | Name | Price |
|---|---|---|
| `bodyweight` | Bodyweight | Always owned — not purchasable |

#### Common
| ID | Name | Price |
|---|---|---|
| `resistance-bands` | Resistance Bands | 100 coins |
| `dumbbells` | Dumbbells | 180 coins |
| `pull-up-bar` | Pull-up Bar | 220 coins |

#### Uncommon
| ID | Name | Price |
|---|---|---|
| `kettlebell` | Kettlebell | 320 coins |
| `bench` | Bench | 380 coins |
| `barbell` | Barbell | 450 coins |

#### Rare
| ID | Name | Price |
|---|---|---|
| `stationary-bike` | Stationary Bike | 700 coins |
| `squat-rack` | Squat Rack | 700 coins |
| `treadmill` | Treadmill | 850 coins |
| `cable-machine` | Cable Machine | 900 coins |
| `leg-press` | Leg Press | 1000 coins |

All prices are v1 balance defaults and must remain config-driven for tuning.

---

## 03 Coins and Reward Economy

Equipment purchases use **soft currency (coins)**, not premium currency.

| Event | Coins awarded |
|---|---|
| Daily mission completion | 25 |
| Weekly mission completion | 60 |
| First mission / onboarding session | 40 |
| Rank exam completion | 75 |

Rules:
- Rewards are claim-once per milestone or completion event
- Premium store items (cosmetics, emotes) remain separate from the equipment economy
- Equipment purchases permanently add the item to owned inventory
- Coin balances persist across sessions

---

## 04 Store

The store has three tabs:

### Equipment tab
Surfaces all equipment in the catalog. Each card shows:
- display name
- rarity badge
- category
- description
- coin price
- owned / purchasable state

### Cosmetics tab
Sigil skins, profile frames, background effects, name FX. Coin-purchasable.

| Item | Rarity | Price |
|---|---|---|
| Carbon Frame | Common | 180 |
| Name Glow Effect | Common | 150 |
| Gold Sigil Trim | Uncommon | 250 |
| Neon Frame | Uncommon | 320 |
| Name Glitch FX | Uncommon | 350 |
| Matrix Background | Uncommon | 400 |
| Gold Sigil Trim | Uncommon | 250 |
| Void Sigil Skin | Rare | 800 |
| Void Background | Rare | 900 |

### Emotes tab
Reactions for clan chat and profile. Coin-purchasable.

| Item | Rarity | Price |
|---|---|---|
| System Acknowledged | Common | 80 |
| In the Grind | Common | 80 |
| Silent Protocol | Common | 100 |
| Rank Up | Uncommon | 200 |
| Streak Fire | Uncommon | 200 |
| Iron Will | Uncommon | 220 |
| Void Signal | Rare | 600 |
| Monarch Seal | Rare | 999 |

---

## 05 Mission Loadout

Mission loadout selection applies to **daily and weekly missions only**.

Before starting a newly generated daily or weekly mission:
- Show only owned equipment
- Always include `bodyweight`
- Preselect the saved `preferredMissionLoadoutItemIds`
- Allow the player to confirm or change the loadout
- Persist the confirmed selection as the new preferred loadout

Rules:
- Mission loadout does **not** change ownership
- Mission loadout affects only that mission's generated exercise pool
- Non-owned equipment is never shown as selectable
- Rank exams never show a loadout selector

---

## 06 Rank Exam Equipment Gating

Rank exams check only **owned equipment** against a config-driven requirement table.  
No equipment selector is shown during an exam.

| Rank exam | Required owned equipment |
|---|---|
| E | None |
| D | `resistance-bands`, `dumbbells` |
| C | `pull-up-bar`, `bench` |
| B | `barbell` |
| A | `cable-machine`, `treadmill`, `stationary-bike` |
| S | All store equipment items |
| SS | All store equipment items |
| SSS | All store equipment items |
| Monarch | All store equipment items |

The requirement table must live in one central config object.

---

## 07 Profile Behavior

The Profile surface no longer acts as a manual gear toggle editor.

It shows:
- Hunter card (rank sigil, name, level, title, trust badge)
- XP progress bar
- Combat statistics (Strength, Speed, Stamina, Recovery)
- Health and recovery status (fatigue state, sleep modifier, streak modifier)
- Active skills quick view
- **OPEN INVENTORY** button → launches inventory modal

The inventory modal shows:
- Owned item count summary
- Rarity legend
- 4×N item grid with owned / locked state
- Selected item detail (name, rarity, category, description, OWNED / LOCKED badge)
- Locked items route to store on tap

---

## 08 Session Architecture (unchanged from v6)

### Session archetypes

| Archetype | Focus | Primary stat | Focus selector options |
|---|---|---|---|
| Upper body | Chest, shoulders, back, arms | Strength | Chest & triceps / Back & biceps / Shoulders / Arms only / Full upper |
| Lower body | Quads, hamstrings, glutes, calves | Strength / Speed | Quads & glutes / Hamstrings & glutes / Glute focus / Calves & ankles / Full lower |
| Full body | Compound movements | Strength + Stamina | Strength bias / Cardio bias / Balanced / Athletic |
| Core stability | Anti-rotation, bracing | Recovery | Anti-rotation / Bracing / Lower core / Full core |
| Cardio / endurance | Sustained effort, intervals | Stamina / Speed | HIIT / Steady state / Sprint & agility / Endurance base |
| Mobility / recovery | Stretch, reset | Recovery | Full body / Upper release / Lower release / Active recovery |

### Difficulty scaling by rank

| Rank | Equipment required | Blocks | Duration |
|---|---|---|---|
| E | Bodyweight only | 2–3 | 20–30 min |
| D | Resistance bands or dumbbells | 3–4 | 30–40 min |
| C | Dumbbells | 4–5 | 40–50 min |
| B | Progressive overload tools | 5–6 | 45–55 min |
| A | Full equipment | 6+ | 50–65 min |
| S+ | Full equipment + periodization | 6–8 | 55–75 min |

Focus selector: locked at E and D (system assigns balanced). Unlocks at Rank C.

---

## 09 Stat System (unchanged from v6)

| Stat | Source |
|---|---|
| Strength | Resistance-based block completions. Weighted blocks contribute 1.15× vs bodyweight. |
| Speed | Cardio session pace, sprint performance, agility block rates. |
| Stamina | Sustained cardio and endurance block completions. |
| Discipline (derived) | 50% streak consistency + 30% rest day compliance + 20% weekly mission completion. |

Recovery is not a primary stat. It is a modifier on the fatigue decay formula.

---

## 10 Fatigue & Recovery (unchanged from v6)

`FatigueDecay = BaseDecay × RecoveryModifier × SleepModifier × StreakModifier`

| State | Range | XP rate |
|---|---|---|
| Fresh | 0–25 | 100% |
| Active | 26–50 | 100% |
| Strained | 51–75 | 75% |
| Overloaded | 76–100 | 50% |

Sleep input is optional. Defaults to `SleepModifier = 1.0` if no data.

---

## 11 Rank System (unchanged from v6)

### Standard classification

| Rank | Title | Skill slots | Trust req. | Key unlock |
|---|---|---|---|---|
| E | Unranked Hunter | 1 | None | First mission board |
| D | Initiate | 2 | None | Clan access, first skill, coins begin |
| C | Hunter | 3 | Bronze | Focus selector, weight tracking |
| B | Elite Hunter | 4 | Silver | Clan weekly goals |
| A | Apex Hunter | 5 | Silver | Clan creation (premium) |
| S | Apex Sovereign | 5 | Silver | All hidden skills discoverable |

### Beyond classification

| Rank | Title | Trust req. | UI signature |
|---|---|---|---|
| SS | National Level | Gold (smartwatch) | Deep indigo, sigil glitches |
| SSS | National Elite | Gold maintained | Rank letter replaced by dominant stat icon |
| ??? | Monarch | Gold full tenure | Pure black, 5 spinning rings, no rank letter |

---

## 12 Social & Clan System (unchanged from v6)

| Rank | Social access |
|---|---|
| E | None — solo only |
| D | Clan browser, joining, async chat, rank-up share card |
| C | Clan weekly goals, contribution toward personal missions |
| B | Clan wars, leaderboard |
| A | Clan creation (premium) |
| S+ | Global activity feed, hall of fame |

---

## 13 Skill System (unchanged from v6)

### Mechanical skills

| Path | Tier I | Tier II | Tier III | Tier IV (SS+) |
|---|---|---|---|---|
| Strength | Iron Body +12% Str XP | Steel Body +18% Str XP | Titan Body +25% Str XP | Titan IV |
| Stamina | Endurance Core +12% | 2nd Wind +18% | Iron Lungs | Iron Lungs IV |
| Speed | Quick Step +12% | Velocity Boost +18% | Ghost Step | Ghost Step IV |
| Discipline | Streak Guard | Unbroken Will +15% | System Devotion +20% | Devotion IV |

### Identity skills (no stat benefit)

| Skill | Unlock condition | Effect |
|---|---|---|
| Stealth | Reach Rank C without joining a clan | Hide stats from public view |
| Phantom | 30 sessions 10pm–5am | Appear offline in feeds |
| Analyst | 60 sessions SQS 85+ | Detailed historical stat graphs |
| Iron Specialist | 50 consecutive strength sessions | Strength stat displayed prominently |
| Wanderer | Sessions in 5 GPS locations | Location history on profile |
| Endurance Monk | 20 consecutive sessions rated "Just right" | Animation on discipline stat |

---

## 14 Trust Badge System (unchanged from v6)

| Badge | Label | Requirements |
|---|---|---|
| None | Unverified | No permissions |
| Bronze | Tracked Hunter | Motion sensors OR GPS |
| Silver | Verified Hunter | Motion sensors + GPS |
| Gold | Elite Verified | Motion sensors + GPS + smartwatch |

Trust gate per rank exam: E→D (none), D→C (none), C→B (Bronze), B→A (Silver), A→S (Silver), S→SS (Gold), SS→SSS (Gold), SSS→Monarch (Gold full tenure).

---

## 15 Data Model Requirements

Required progression fields:
- `coins: number`
- `ownedEquipmentItemIds: EquipmentItemId[]`
- `preferredMissionLoadoutItemIds: EquipmentItemId[]`

Equipment catalog metadata per item:
- `id: EquipmentItemId`
- `displayName: string`
- `rarity: 'starter' | 'common' | 'uncommon' | 'rare'`
- `price: number`
- `category: string`

Rank requirement table must be a single config object:
```ts
const RANK_EQUIPMENT_REQUIREMENTS: Record<RankKey, EquipmentItemId[]> = {
  E: [],
  D: ['resistance-bands', 'dumbbells'],
  C: ['pull-up-bar', 'bench'],
  B: ['barbell'],
  A: ['cable-machine', 'treadmill', 'stationary-bike'],
  S: [...ALL_STORE_ITEMS],
  // SS, SSS, Monarch inherit S requirement
};
```

---

## 16 Legacy Player Migration

Players with onboarding-declared equipment from v6 should be migrated:

| Old declaration | Grant |
|---|---|
| `bodyweight` | `bodyweight` |
| `resistance-bands` | `resistance-bands` |
| `dumbbells` | `dumbbells` |
| `full-gym` | All non-starter store equipment items |

No legacy player should lose access they had under the old model.

---

## 17 UX Alignment Rules

- Inventory modal is the single browsing surface
- Store is the single acquisition surface
- Mission loadout selector appears only for daily and weekly missions
- Rank exams never ask which equipment the player wants to use
- Onboarding never asks the player to declare owned gear manually
- Profile shows what you own — not what you want to use today

---

## 18 Open Design Questions

- Exact XP formula per block type — needs tuning to avoid early-game grinding
- SQS → stat growth multiplier curve
- Weight increment protocol: fixed +2.5kg or user-defined?
- Focus selector and stat split: back & biceps session — does it split Strength and Speed?
- Full RPE → PrescriptionEngine adaptive difficulty feedback loop
- Monarch hidden mission specifics beyond 30-day SQS 85+ window
- Clan war mechanics: team size, session types, frequency — deferred
- Trust Badge minimum for global activity feed: Silver for feed, Gold for hall of fame (proposal)
- Stealth + Trust Badge interaction: badge tier visible, stats hidden — confirm intent
- Focus selector → mission generation: should repeated chest-focus unlock chest-specific missions?

---

## 19 Replacement Notes (v6 → v7)

**Obsolete in v7:**
- Onboarding equipment declaration
- Abstract `full-gym` ownership as a permanent model
- Equipment selection as a general-purpose onboarding choice
- Exam equipment flow based on temporary selection rather than owned inventory
- Core / plank calibration test
- Standalone inventory browsing mock pages

**Compatible with v7 (unchanged):**
- Focus selector logic and all 6 archetypes
- Rank progression structure (E through Monarch)
- Session archetypes and difficulty scaling
- Fatigue and recovery formula
- Trust badge system
- Skill system (mechanical and identity)
- Social and clan system
- Behavioral discipline progression
- Permissions and device sensor integrations

---

*System Fitness GDD v7.0 — confidential*
