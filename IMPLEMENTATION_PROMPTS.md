# SysFit Implementation Prompts

## Recommended Implementation Order

1. **Prompt 0** — Full Audit (read-only)
2. **Prompt 1** — Homepage: Feed Filter Pills + Post Filtering Logic
3. **Prompt 2** — Homepage: Delete Posts, Delete Comments, Own-Post Indicators
4. **Prompt 3** — Homepage: Event Detail Modal (click-to-preview)
5. **Prompt 4** — Welcome Screen: S Rank Preview Layout
6. **Prompt 5** — Profile Screen: 2x2 Action Grid + Edit Profile + Log Out
7. **Prompt 6** — Profile Screen: Clan Display Card
8. **Prompt 7** — My Clan Screen: New Route + Full Design
9. **Prompt 8** — Floating Chat: Component + Chat Head + Panel
10. **Prompt 9** — Floating Chat: Router Integration + Session Hiding
11. **Prompt 10** — Final QA + Integration Check

---

# Prompt 0: Full Audit — Read-Only Inspection

## Goal
Audit the codebase before making any changes. Identify the current state of each feature area, confirm which components and services exist, and flag any surprises before implementation begins.

## Context
We are about to implement 5 features from the standalone HTML design file into the React app. Before writing any code, we need to understand the full baseline.

**Design reference file:** `sysfit/SysFit_Hub_v1_standalone.html` (5102 lines)
**React app root:** `system-fitness/src/`

## Files to inspect (do NOT modify any of these)

1. **Standalone HTML designs** — read these line ranges and summarize the design for each feature:
   - Lines 1965–1991: `Welcome — Rank S preview` (S rank onboarding hero)
   - Lines 1483–1791: `ProfileScreen` (edit profile, log out, clan entry)
   - Lines 3805–3961: `Clan — Iron Republic` (clan screen design)
   - Lines 4115–4284: `Chat — floating head + panel` (floating message system)
   - Lines 998–1390: `HomeFeedScreen` (filter pills, delete, event modal)
   - Lines 716–860: `HighTierStatsPanel` component

2. **Current React app files** — read and summarize current state:
   - `src/screens/welcome/WelcomeScreen.tsx` + `.module.css`
   - `src/screens/profile/ProfileScreen.tsx` + `.module.css`
   - `src/screens/home/HomeScreen.tsx` + `.module.css`
   - `src/screens/social/ClanProfileScreen.tsx`
   - `src/components/AppShell/AppShell.tsx` + `.module.css`
   - `src/components/HighTierStatsPanel/HighTierStatsPanel.tsx` (already exists!)
   - `src/components/index.ts`
   - `src/app/router.tsx`
   - `src/domain/types.ts` (ClanProfile interface, lines ~182–209)
   - `src/services/supabaseFeed.ts` (exported functions)
   - `src/services/supabaseSocial.ts` (getClanProfile, createClan)
   - `src/domain/contracts.ts` (logOut method at ~line 70)
   - `src/stores/useAuthStore.ts`

## Required output
Produce a structured report with:

1. **Component inventory**: Which relevant components already exist vs. need to be created
2. **Service inventory**: Which service methods exist for feed delete, clan fetch, auth logout
3. **Type inventory**: What types exist for ClanProfile, feed posts, comments
4. **Route inventory**: Current routes relevant to profile, clan, home, welcome, session
5. **Gap analysis per feature**: For each of the 5 features, list exactly what's missing in the React app compared to the standalone HTML design
6. **Risk flags**: Anything that might break during implementation (circular deps, missing exports, type mismatches)

## Constraints
- Do NOT modify any files
- Do NOT create any files
- This is a read-only audit

## Verification
- Confirm `npx tsc --noEmit` passes before any changes
- Confirm `npm run dev` starts cleanly

---

# Prompt 1: Homepage — Feed Filter Pills + Post Filtering Logic

## Goal
Add feed filter pills (All / Events / Clan / Hunters / Mine) to the HomeScreen and implement the filtering logic that shows/hides events and posts based on the selected filter.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 1117–1181) shows a horizontal scrollable row of filter pill buttons above the feed content. Each pill uses a clip-path hexagonal shape. The active pill has gradient fill + glow, inactive pills are transparent with rank-color text. The filtering logic controls which sections are visible:
- `all`: show events + all posts
- `events`: only show events strip
- `clan`: only posts where `isClan === true`
- `public`: posts where `!isClan` and not the user's own
- `mine`: only posts where the post's `userId` matches the current user

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 1117–1181 (filter pills + filtering logic)
- `system-fitness/src/screens/home/HomeScreen.tsx` (current state — no filters exist)
- `system-fitness/src/screens/home/HomeScreen.module.css`

## Files to modify
- `system-fitness/src/screens/home/HomeScreen.tsx`
- `system-fitness/src/screens/home/HomeScreen.module.css`

## Required changes

### HomeScreen.tsx
1. Add new state: `const [feedFilter, setFeedFilter] = useState<'all' | 'events' | 'clan' | 'public' | 'mine'>('all');`

2. Add a filter pills row inside `feedScroll`, ABOVE the "Events & Updates" section label. Render 5 pills:
   ```
   { id: 'all', label: 'All' }
   { id: 'events', label: 'Events' }
   { id: 'clan', label: 'Clan' }
   { id: 'public', label: 'Hunters' }
   { id: 'mine', label: 'Mine' }
   ```

3. Each pill is a `<button>` with:
   - `onClick={() => setFeedFilter(f.id)}`
   - Active state: `background: linear-gradient(135deg, ${color}cc, ${color}77)`, `color: #fff`, `boxShadow: 0 0 14px ${color}55`, `border: 0.5px solid ${color}`
   - Inactive state: `background: ${color}10`, `color: ${color}aa`, `border: 0.5px solid ${color}40`
   - Both use `clipPath: polygon(5px 0%, 100% 0%, calc(100% - 5px) 100%, 0% 100%)`
   - Font: 10px, fontWeight 600, letterSpacing 0.1em, uppercase, mono font, `whiteSpace: nowrap`, `flexShrink: 0`

4. Wrap the "Events & Updates" section (section label + event cards) in a conditional:
   ```tsx
   {(feedFilter === 'all' || feedFilter === 'events') && ( ... events section ... )}
   ```

5. Wrap the "Clan & Hunter Posts" section in a conditional:
   ```tsx
   {(feedFilter === 'all' || feedFilter === 'clan' || feedFilter === 'public' || feedFilter === 'mine') && ( ... posts section ... )}
   ```

6. Update the posts section label text dynamically:
   - `feedFilter === 'clan'` → "Clan Posts"
   - `feedFilter === 'public'` → "Public Hunter Posts"
   - `feedFilter === 'mine'` → "My Posts"
   - default → "Clan & Hunter Posts"

7. Filter `allPosts` before mapping:
   ```tsx
   allPosts.filter(post => {
     if (feedFilter === 'clan') return post.isClan;
     if (feedFilter === 'public') return !post.isClan && post.userId !== userId;
     if (feedFilter === 'mine') return post.userId === userId;
     return true;
   })
   ```

### HomeScreen.module.css
Add these new classes:
- `.filterRow` — `display: flex; gap: 6px; margin-bottom: 14px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px;`
- `.filterRow::-webkit-scrollbar` — `display: none;`
- `.filterPill` — base pill styling (font, padding `5px 14px`, cursor pointer, transition, etc.)
- `.filterPillActive` — active state overrides (or use inline styles for dynamic color)

## Constraints
- Do NOT touch the notification panel, post detail modal, or composer functionality
- Do NOT change the post card component structure
- Do NOT add new dependencies
- Keep all existing post/comment/like logic working
- Use inline styles for dynamic rank-color values, CSS module classes for structural layout

## Verification
- `npm run dev` — navigate to `/home`
- All 5 filter pills render horizontally
- Clicking "Events" hides posts, shows only events
- Clicking "Clan" hides events, shows only clan-tagged posts
- Clicking "Hunters" shows only non-clan, non-own posts
- Clicking "Mine" shows only the current user's posts
- Clicking "All" restores everything
- Active pill has gradient glow, inactive pills are dim
- `npx tsc --noEmit` passes
- No console errors

## Final output required
Summarize: files changed, what was implemented, what was preserved, what needs manual verification, any risks.

---

# Prompt 2: Homepage — Delete Posts, Delete Comments, Own-Post Indicators

## Goal
Add the ability for users to delete their own posts and comments, and add visual type indicators ("YOU" / "CLAN" / "HUNTER") to posts in the feed.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`) shows:
- **Lines 1198–1208**: Own posts show a "⋯" menu button (top-right). Clicking it reveals a dropdown with a trash icon + "Delete post" in red.
- **Lines 1299–1311**: Own comments in the post detail modal show a "DELETE" text button (right-aligned, red, mono font).
- **Lines 1184–1194**: Each post card has a type tag next to the hunter name — "YOU" (gold), "CLAN" (post's rank color), or "HUNTER" (rank color).

The current `HomeScreen.tsx` has no delete functionality and no own-post indicators.

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 1184–1208, 1299–1311
- `system-fitness/src/screens/home/HomeScreen.tsx` — current post rendering and comment rendering
- `system-fitness/src/screens/home/HomeScreen.module.css`
- `system-fitness/src/services/supabaseFeed.ts` — check for existing delete functions (there are NONE — we need to handle delete client-side for now)

## Files to modify
- `system-fitness/src/screens/home/HomeScreen.tsx`
- `system-fitness/src/screens/home/HomeScreen.module.css`

## Required changes

### HomeScreen.tsx

**New state variables** (add near the other useState calls):
```tsx
const [deletedPosts, setDeletedPosts] = useState<Set<string>>(new Set());
const [deletedComments, setDeletedComments] = useState<Set<string>>(new Set());
const [postMenuFor, setPostMenuFor] = useState<string | null>(null);
```

**Delete functions:**
```tsx
function deletePost(id: string) {
  setDeletedPosts(prev => new Set([...prev, id]));
  setPostMenuFor(null);
  setSelectedPost(null);
}
function deleteComment(commentId: string) {
  setDeletedComments(prev => new Set([...prev, commentId]));
}
```

**Filter deleted posts** — in the `allPosts.filter(...)` chain (from Prompt 1), add:
```tsx
if (deletedPosts.has(post.id)) return false;
```

**Own-post type label** — inside the post card header (next to hunter name), add a tag:
```tsx
const isOwnPost = post.userId === userId;
const postTypeLabel = isOwnPost ? 'YOU' : post.isClan ? 'CLAN' : 'HUNTER';
const postTypeColor = isOwnPost ? '#ffc040' : post.isClan ? pr.c : color;
```
Render as a `<span>` with: `fontSize: 8, border: 0.5px solid ${postTypeColor}50, padding: 1px 5px, fontFamily: var(--font-mono), letterSpacing: 0.06em, color: postTypeColor`

**"⋯" menu on own posts** — after the post header meta div, add:
```tsx
{isOwnPost && (
  <button onClick={(e) => { e.stopPropagation(); setPostMenuFor(postMenuFor === post.id ? null : post.id); }}
    className={styles.postMenuTrigger}>⋯</button>
)}
```

**Dropdown menu** — render conditionally after the menu trigger:
```tsx
{postMenuFor === post.id && (
  <div className={styles.postDeleteMenu} onClick={(e) => e.stopPropagation()}>
    <button onClick={() => deletePost(post.id)} className={styles.postDeleteBtn}>
      <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
        <path d="M2 3 L9 3 M4 3 V2 H7 V3 M3 3 L3.5 9 H7.5 L8 3" stroke="#ff3a5c" strokeWidth="1.1" fill="none"/>
      </svg>
      Delete post
    </button>
  </div>
)}
```

**Delete comment button** — in the post detail modal's comment list, for own comments add:
```tsx
{comment.userId === userId && (
  <button onClick={() => deleteComment(comment.id)} className={styles.deleteCommentBtn}>DELETE</button>
)}
```
Style: `marginLeft: auto, fontSize: 9, color: #ff3a5caa, cursor: pointer, fontFamily: var(--font-mono), letterSpacing: 0.08em, background: none, border: none`

**Filter deleted comments** — when rendering comments in the detail modal:
```tsx
{(commentMap[selectedPost.id] ?? [])
  .filter(c => !deletedComments.has(c.id))
  .map(comment => ...)}
```

### HomeScreen.module.css
Add classes:
- `.postMenuTrigger` — padding, cursor pointer, color, fontSize 14, lineHeight 1, background none, border none
- `.postDeleteMenu` — position absolute, top 42px, right 10px, zIndex 5, background var(--color-bg2), border 0.5px solid #ff3a5c50, boxShadow, clipPath
- `.postDeleteBtn` — padding 8px 14px, fontSize 10, color #ff3a5c, fontFamily mono, letterSpacing 0.1em, uppercase, cursor pointer, display flex, alignItems center, gap 6, background none, border none
- `.deleteCommentBtn` — the inline delete button for comments
- `.postTypeTag` — the YOU/CLAN/HUNTER badge

## Constraints
- Do NOT add Supabase delete calls yet — use client-side state only (Sets)
- Do NOT modify the post composer or notification panel
- Preserve all existing like/comment/navigation functionality
- The "⋯" menu must only appear on the user's OWN posts (compare `post.userId === userId`)
- The DELETE button must only appear on the user's OWN comments (compare `comment.userId === userId`)

## Verification
- `npm run dev` → navigate to `/home`
- Own posts show "YOU" tag in gold, clan posts show "CLAN", others show "HUNTER"
- Own posts show "⋯" menu trigger
- Clicking "⋯" shows red delete dropdown
- Clicking "Delete post" removes the post from the feed
- Opening a post detail → own comments show "DELETE" button
- Clicking DELETE removes the comment from the list
- Deleted items don't reappear when switching filters
- `npx tsc --noEmit` passes
- No console errors

## Final output required
Summarize: files changed, what was implemented, what was preserved, what needs manual verification, any risks.

---

# Prompt 3: Homepage — Event Detail Modal (Click-to-Preview)

## Goal
Make event cards clickable. Clicking an event opens a full-screen bottom-sheet modal showing the event's complete details with hero icon, description, stats grid, and a CTA button.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 1346–1390) shows the event detail modal. Currently, `HomeScreen.tsx` renders event cards inside `OrnateCard` components but they are NOT clickable and have no detail view.

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 1346–1395 (event detail modal design)
- `system-fitness/src/screens/home/HomeScreen.tsx` — current event rendering (lines ~375–392)
- `system-fitness/src/screens/home/HomeScreen.module.css`

## Files to modify
- `system-fitness/src/screens/home/HomeScreen.tsx`
- `system-fitness/src/screens/home/HomeScreen.module.css`

## Required changes

### HomeScreen.tsx

**New state:**
```tsx
const [selectedEvent, setSelectedEvent] = useState<typeof events[number] | null>(null);
```

**Make event cards clickable** — add `onClick` and a chevron to each event `OrnateCard`:
```tsx
<OrnateCard key={ev.id} accent={ev.accent} style={{ marginBottom: 14, cursor: 'pointer' }}
  onClick={() => setSelectedEvent(ev)}>
```
Add a chevron `›` inside the event meta row: `<span style={{ marginLeft: 'auto', fontSize: 14, color: ev.accent + '80' }}>›</span>`

**Event detail modal** — render after the existing `selectedPost` modal block and before the `notifOpen` block:
```tsx
{selectedEvent && (() => {
  const ev = selectedEvent;
  return (
    <div className={styles.eventDetailOverlay}>
      <div className={styles.eventDetailScrim} onClick={() => setSelectedEvent(null)} />
      <div className={styles.eventDetailPanel}
        style={{ borderColor: `${ev.accent}55`, backgroundImage: `linear-gradient(180deg, ${ev.accent}22 0%, var(--color-bg2) 50%, var(--color-bg2) 100%)` }}>
        {/* Handle bar + close */}
        <div className={styles.eventDetailHeader} style={{ borderBottomColor: `${ev.accent}30` }}>
          <div className={styles.eventDetailHandle} />
          <button className={styles.eventDetailClose} onClick={() => setSelectedEvent(null)}>x</button>
        </div>
        <div className={styles.eventDetailBody}>
          {/* Hero row */}
          <div className={styles.eventDetailHero}>
            <div className={styles.eventDetailHeroIcon}
              style={{ background: `linear-gradient(135deg, ${ev.accent}30, ${ev.accent}10)`, border: `0.5px solid ${ev.accent}80`, color: ev.accent, boxShadow: `0 0 30px ${ev.accent}40 inset` }}>
              {ev.art}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={styles.eventDetailMeta}>
                <span className={styles.eventType} style={{ color: ev.accent }}>{ev.type}</span>
                <span className={styles.eventBadge} style={{ background: `${ev.badgeColor}25`, border: `0.5px solid ${ev.badgeColor}`, color: ev.badgeColor }}>{ev.badge}</span>
              </div>
              <div className={styles.eventDetailTitle} style={{ textShadow: `0 0 18px ${ev.accent}50` }}>{ev.title}</div>
              <div className={styles.eventSub} style={{ color: ev.accent }}>{ev.sub}</div>
            </div>
          </div>
          {/* Body text */}
          <p className={styles.eventDetailText}>{ev.body}</p>
          {/* Stats grid — 3 columns */}
          <div className={styles.eventStatsGrid}>
            {[
              ['DURATION', ev.type === 'EVENT' ? '7D' : '24H'],
              ['REWARD', ev.type === 'EVENT' ? '1.8x' : '+XP'],
              ['TIER', 'S+'],
            ].map(([label, value]) => (
              <div key={label} className={styles.eventStatCell}
                style={{ background: `${ev.accent}10`, border: `0.5px solid ${ev.accent}40` }}>
                <div className={styles.eventStatValue} style={{ color: ev.accent }}>{value}</div>
                <div className={styles.eventStatLabel}>{label}</div>
              </div>
            ))}
          </div>
          {/* CTA */}
          <button className={styles.eventDetailCta}
            style={{ background: `linear-gradient(135deg, ${ev.accent}cc, ${ev.accent}77)`, boxShadow: `0 0 24px ${ev.accent}60` }}
            onClick={() => setSelectedEvent(null)}>
            ACKNOWLEDGED
          </button>
        </div>
      </div>
    </div>
  );
})()}
```

### HomeScreen.module.css
Add modal classes matching the same pattern used by `postDetailOverlay`:
- `.eventDetailOverlay` — position fixed, inset 0, zIndex 80, display flex, flexDirection column, justifyContent flex-end
- `.eventDetailScrim` — position absolute, inset 0, background rgba(2,5,9,0.92), backdropFilter blur(6px)
- `.eventDetailPanel` — position relative, height 82%, display flex, flexDirection column, background var(--color-bg2), borderRadius 16px 16px 0 0, border 0.5px solid, overflow hidden, animation riseUp 0.32s
- `.eventDetailHeader` — padding 10px 16px 8px, flexShrink 0, display flex, alignItems center, justifyContent space-between, borderBottom 0.5px solid
- `.eventDetailHandle` — width 28px, height 3px, borderRadius 2px, background var(--color-b2)
- `.eventDetailClose` — background none, border none, color var(--color-text-2), fontSize 20, cursor pointer
- `.eventDetailBody` — flex 1, overflowY auto, scrollbarWidth none, padding 18px 18px 24px
- `.eventDetailHero` — display flex, gap 14, alignItems flex-start, marginBottom 18
- `.eventDetailHeroIcon` — width 72px, height 72px, flexShrink 0, display flex, alignItems center, justifyContent center, fontSize 32, clipPath polygon(10px 0%,100% 0%,100% calc(100% - 10px),calc(100% - 10px) 100%,0% 100%,0% 10px)
- `.eventDetailTitle` — fontSize 18, fontWeight 700, color var(--color-text-0), marginBottom 4, lineHeight 1.15
- `.eventDetailText` — fontSize 12, color var(--color-text-1), lineHeight 1.75, marginBottom 18
- `.eventStatsGrid` — display grid, gridTemplateColumns 1fr 1fr 1fr, gap 6, marginBottom 18
- `.eventStatCell` — padding 10px 6px, textAlign center, clipPath polygon(5px 0%,100% 0%,100% calc(100% - 5px),calc(100% - 5px) 100%,0% 100%,0% 5px)
- `.eventStatValue` — fontSize 13, fontWeight 700, fontFamily var(--font-mono)
- `.eventStatLabel` — fontSize 8, color var(--color-text-muted), textTransform uppercase, letterSpacing 0.08em, marginTop 2
- `.eventDetailCta` — width 100%, padding 12px 0, textAlign center, cursor pointer, fontSize 10, fontWeight 700, color #fff, fontFamily var(--font-mono), letterSpacing 0.15em, border none, clipPath polygon(10px 0%,100% 0%,calc(100% - 10px) 100%,0% 100%)

## Constraints
- Do NOT modify event data structure — use the existing `events` array
- Do NOT affect the post detail modal or notification panel
- Use the same animation pattern (`riseUp`) as the existing post detail modal
- Close modal when clicking scrim or close button

## Verification
- `npm run dev` → `/home`
- Event cards show a `›` chevron
- Clicking an event opens the detail modal
- Modal shows hero icon, type badge, title, subtitle, body, stats grid, CTA
- Clicking scrim or "x" closes the modal
- Clicking CTA closes the modal
- `npx tsc --noEmit` passes
- No console errors

## Final output required
Summarize: files changed, what was implemented, what was preserved, what needs manual verification, any risks.

---

# Prompt 4: Welcome Screen — S Rank Preview Layout

## Goal
Redesign the Welcome/onboarding screen to show an S Rank preview with the rank badge, projected S-class stats panel, and pink/red color theme — matching the standalone HTML design.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 1965–1991) shows a "Welcome — Rank S preview" screen with:
- S rank gradient background (#d04488/#0d0208)
- Pink-tinted scan lines
- `RankBadgeImg` at size 84 with spin ring and glow
- Rank label "Apex Sovereign" in pink uppercase
- Headline "This is where you're going."
- Subtitle explaining the system
- `HighTierStatsPanel` in mode "S" with "Projected S-class stats": Strength 99, Speed 94, Stamina 100, footer Recovery: HIDDEN
- CTA button in S rank color
- "Already a hunter? Log in" link

The current `WelcomeScreen.tsx` has a simple SVG hero art, rank chips strip, headline, and two buttons.

**Important:** `HighTierStatsPanel` already exists at `src/components/HighTierStatsPanel/HighTierStatsPanel.tsx` and is exported from `src/components/index.ts`. `RankSigil` also exists. `ScanLines` also exists.

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 1965–1991
- `system-fitness/src/screens/welcome/WelcomeScreen.tsx`
- `system-fitness/src/screens/welcome/WelcomeScreen.module.css`
- `system-fitness/src/components/HighTierStatsPanel/HighTierStatsPanel.tsx` (props interface)
- `system-fitness/src/components/RankSigil/RankSigil.tsx` (props interface)
- `system-fitness/src/components/ScanLines/ScanLines.tsx` (props interface)
- `system-fitness/src/lib/rankColors.ts` — `getRankTheme('S')` to get S rank colors

## Files to modify
- `system-fitness/src/screens/welcome/WelcomeScreen.tsx`
- `system-fitness/src/screens/welcome/WelcomeScreen.module.css`

## Required changes

### WelcomeScreen.tsx
Replace the current layout with:

```tsx
import { useNavigate } from 'react-router-dom';
import { CornerBrackets, ScanLines, RankSigil, HighTierStatsPanel } from '../../components';
import { getRankTheme } from '../../lib/rankColors';
import styles from './WelcomeScreen.module.css';

export function WelcomeScreen() {
  const navigate = useNavigate();
  const sRank = getRankTheme('S');

  return (
    <div className={styles.screen} style={{ background: `linear-gradient(170deg, ${sRank.bg} 0%, #060408 100%)` }}>
      <ScanLines color="212,83,126" opacity={0.01} />
      <div className={styles.radialGlow} style={{ background: `radial-gradient(ellipse 80% 60% at 50% 30%, ${sRank.glow} 0%, transparent 70%)` }} />

      <div className={styles.content}>
        {/* Rank badge */}
        <div className={styles.badgeWrap}>
          <RankSigil rank="S" size={84} animated={true} />
        </div>

        {/* Rank label */}
        <div className={styles.rankLabel} style={{ color: sRank.c }}>
          {sRank.label ?? 'Apex Sovereign'}
        </div>

        {/* Headline */}
        <h1 className={styles.headline}>
          This is where<br />you're going.
        </h1>

        {/* Subtitle */}
        <p className={styles.sub} style={{ color: sRank.c }}>
          Every session. Every rep. Every day you show up. The system tracks it all and rewards you for it.
        </p>

        {/* Stats panel */}
        <HighTierStatsPanel
          accent={sRank.c}
          mode="S"
          title="Projected S-class stats"
          rows={[
            { label: 'Strength', value: 99 },
            { label: 'Speed', value: 94 },
            { label: 'Stamina', value: 100 },
          ]}
          footerLabel="Recovery"
          footerValue="HIDDEN"
          style={{ marginBottom: 22, maxWidth: 318, width: '100%' }}
        />

        {/* CTA */}
        <button className={styles.btnPrimary} style={{ background: `linear-gradient(135deg, ${sRank.c}dd, ${sRank.c}88)`, boxShadow: `0 0 24px ${sRank.c}50` }} onClick={() => navigate('/auth/signup')}>
          Begin your assessment
        </button>
        <div className={styles.loginLink}>
          Already a hunter?{' '}
          <span className={styles.loginLinkAccent} style={{ color: sRank.c }} onClick={() => navigate('/auth/login')}>
            Log in
          </span>
        </div>
      </div>
    </div>
  );
}
```

### WelcomeScreen.module.css
Rewrite styles to support the new layout:
- `.screen` — flex column, alignItems center, justifyContent center, padding 24px 20px, position relative, minHeight 100dvh, overflow hidden
- `.radialGlow` — position absolute, inset 0, pointerEvents none
- `.content` — position relative, zIndex 5, display flex, flexDirection column, alignItems center, width 100%, maxWidth 390px
- `.badgeWrap` — marginBottom 18
- `.rankLabel` — fontSize 9, textTransform uppercase, letterSpacing 0.2em, fontFamily var(--font-mono), marginBottom 10
- `.headline` — fontSize 24, fontWeight 700, color var(--color-text-0), textAlign center, lineHeight 1.2, marginBottom 8
- `.sub` — fontSize 11, textAlign center, lineHeight 1.7, marginBottom 26, maxWidth 260
- `.btnPrimary` — width 100%, padding 14px 0, border none, color #fff, fontSize 12, fontWeight 700, fontFamily var(--font-mono), letterSpacing 0.14em, textTransform uppercase, cursor pointer, clipPath polygon(8px 0%,100% 0%,calc(100% - 8px) 100%,0% 100%), position relative, overflow hidden, marginBottom 12
- `.loginLink` — fontSize 10, color var(--color-text-muted), textAlign center
- `.loginLinkAccent` — cursor pointer

Remove all old classes (heroArt, rankStrip, rchip, scanOverlay, btnGhost, spacer, accent) that are no longer used.

## Constraints
- Do NOT change routing — `/welcome` still goes to `WelcomeScreen`
- Do NOT change `HighTierStatsPanel` component code — only consume it
- Keep CornerBrackets import but you may choose whether to render it
- The `getRankTheme('S')` call may return different property names than the standalone's `RANKS.S` — check the actual return shape and adapt (the app uses `.c` for color, `.bg` for background, `.glow` for glow, `.label` for label name)

## Verification
- `npm run dev` → navigate to `/welcome`
- Screen shows S rank badge, pink/red theme, projected stats panel
- Stats panel shows Strength 99, Speed 94, Stamina 100, Recovery HIDDEN
- "Begin your assessment" button navigates to `/auth/signup`
- "Log in" link navigates to `/auth/login`
- Layout is centered and responsive on mobile widths
- `npx tsc --noEmit` passes
- No console errors

## Final output required
Summarize: files changed, what was implemented, what was preserved, what needs manual verification, any risks.

---

# Prompt 5: Profile Screen — 2x2 Action Grid + Edit Profile + Log Out

## Goal
Expand the Profile screen's action tile grid from 2 tiles to a 2x2 grid of 4 tiles: Skill Tree, Inventory, Edit Profile, Log Out.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 1733–1770) shows a 2x2 grid with 4 action tiles. The current `ProfileScreen.tsx` only has 2 tiles (Skill Tree, Inventory) in `styles.actionTileRow`.

The existing tiles already use: gradient background, clip-path, shimmer animation, SVG icons. The Edit Profile tile follows the same pattern. The Log Out tile is RED themed.

**Auth logout:** The app has `services.auth.logOut()` (defined in `src/domain/contracts.ts` line 70, implemented in `src/services/supabaseAuth.ts` line 142).

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 1733–1770
- `system-fitness/src/screens/profile/ProfileScreen.tsx` — current actionTileRow section (lines ~318–354)
- `system-fitness/src/screens/profile/ProfileScreen.module.css` — actionTileRow, actionTile classes
- `system-fitness/src/services/index.ts` — how `services` is exported
- `system-fitness/src/domain/contracts.ts` line ~70 — `logOut()` method signature

## Files to modify
- `system-fitness/src/screens/profile/ProfileScreen.tsx`
- `system-fitness/src/screens/profile/ProfileScreen.module.css`

## Required changes

### ProfileScreen.tsx

1. Add import: `import { services } from '../../services';`  (if not already imported — check, it may already be there)

2. After the existing 2 action tiles (Skill Tree, Inventory), add 2 more tiles inside the same `actionTileRow` div:

**Edit Profile tile:**
```tsx
<button
  className={styles.actionTile}
  style={{
    background: `linear-gradient(135deg, ${color}22, ${color}10)`,
    border: `1px solid ${color}45`,
    color,
    boxShadow: `0 0 20px ${color}12`,
  }}
  onClick={() => navigate('/profile/edit')}
>
  <div className={styles.actionTileShimmer} />
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M2.5 13.5 L2.5 11 L11 2.5 L13.5 5 L5 13.5 Z" stroke={color} strokeWidth="1.1" strokeLinejoin="round" fill="none"/>
    <path d="M9.5 4 L12 6.5" stroke={color} strokeWidth="1.1"/>
  </svg>
  <span>Edit Profile</span>
  <span className={styles.actionTileSub} style={{ color: `${color}50` }}>Bio · stats · privacy</span>
</button>
```

**Log Out tile (RED themed):**
```tsx
<button
  className={styles.actionTile}
  style={{
    background: 'linear-gradient(135deg, #ff3a5c18, #ff3a5c08)',
    border: '1px solid #ff3a5c40',
    color: '#ff3a5c',
    boxShadow: '0 0 18px #ff3a5c10',
  }}
  onClick={async () => {
    await services.auth.logOut();
    navigate('/welcome');
  }}
>
  <div className={styles.actionTileShimmer} />
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M9 2.5 L4 2.5 L4 13.5 L9 13.5" stroke="#ff3a5c" strokeWidth="1.2" strokeLinecap="round" fill="none"/>
    <path d="M7.5 8 L13.5 8 M11 5.5 L13.5 8 L11 10.5" stroke="#ff3a5c" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </svg>
  <span>Log Out</span>
  <span className={styles.actionTileSub} style={{ color: '#ff3a5c60' }}>End session</span>
</button>
```

### ProfileScreen.module.css

Update `.actionTileRow` to be a 2x2 grid:
```css
.actionTileRow {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 10px;
}
```
(If it currently uses `display: flex`, change it to `display: grid` with `grid-template-columns: 1fr 1fr`.)

## Constraints
- Do NOT change the Skill Tree or Inventory tiles
- Do NOT change any other section of the profile screen
- The `/profile/edit` route already exists — just navigate to it
- Use `services.auth.logOut()` for logout — do NOT directly call Supabase
- After logout, navigate to `/welcome`
- The Log Out tile MUST use red (#ff3a5c) color, NOT the rank color

## Verification
- `npm run dev` → navigate to `/profile`
- 4 tiles visible in 2x2 grid: Skill Tree, Inventory, Edit Profile, Log Out
- Edit Profile tile has pencil icon, navigates to `/profile/edit`
- Log Out tile is red-themed, has door icon
- Clicking Log Out signs the user out and redirects to `/welcome`
- All 4 tiles have shimmer animation
- `npx tsc --noEmit` passes
- No console errors

## Final output required
Summarize: files changed, what was implemented, what was preserved, what needs manual verification, any risks.

---

# Prompt 6: Profile Screen — Clan Display Card

## Goal
Add a clan entry card below the action tile grid on the Profile screen. Clicking it navigates to the clan screen.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 1772–1791) shows a full-width clickable card with:
- Hexagonal clan sigil SVG (double-polygon with "IR" text inside)
- "// Your Clan" tag in rank color
- Clan name "Iron Republic" (13px, bold)
- "Rank A · 24 / 30 hunters" subtitle
- Chevron "›" on the right
- Gradient background, clip-path, positioned below the action tile grid

The current `ProfileScreen.tsx` has NO clan entry section.

The app has `services.social.getClanProfile(clanId)` and `services.social.getClans()`. The `ClanProfile` type includes: `id, name, tag, memberCount, avgRank, focus, membership, accentColor, foundedDate, leader, weeklyGoal, topMembers, weekRank, clanRank`.

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 1772–1791
- `system-fitness/src/screens/profile/ProfileScreen.tsx` — where to add (after actionTileRow)
- `system-fitness/src/screens/profile/ProfileScreen.module.css`
- `system-fitness/src/domain/types.ts` — ClanSummary / ClanProfile interfaces
- `system-fitness/src/services/mockSocial.ts` — `getClans()` returns ClanSummary[]

## Files to modify
- `system-fitness/src/screens/profile/ProfileScreen.tsx`
- `system-fitness/src/screens/profile/ProfileScreen.module.css`

## Required changes

### ProfileScreen.tsx

1. Add state for the user's clan:
```tsx
const [userClan, setUserClan] = useState<ClanSummary | null>(null);
```

2. In the existing `useEffect`, add a call to fetch clans and pick the first one (or the user's joined clan):
```tsx
services.social.getClans().then(clans => {
  if (!cancelled && clans.length > 0) setUserClan(clans[0]);
}).catch(() => {});
```

3. After the `actionTileRow` div and before the `</div>` that closes `styles.content`, add the clan entry:
```tsx
{userClan && (
  <button
    className={styles.clanEntry}
    style={{
      background: `linear-gradient(135deg, ${color}15, ${color}05)`,
      border: `0.5px solid ${color}40`,
    }}
    onClick={() => navigate(`/social/my-clan`)}
  >
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
      <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" fill={`${color}20`} stroke={color} strokeWidth="1.4"/>
      <polygon points="16,7 23,11 23,21 16,25 9,21 9,11" fill="none" stroke={color} strokeWidth="1"/>
      <text x="16" y="19" textAnchor="middle" fontSize="9" fontWeight="700" fill={color} fontFamily="var(--font-mono)">{userClan.tag.substring(0, 2).toUpperCase()}</text>
    </svg>
    <div className={styles.clanEntryInfo}>
      <div className={styles.clanEntryTag} style={{ color: `${color}80` }}>// Your Clan</div>
      <div className={styles.clanEntryName}>{userClan.name}</div>
      <div className={styles.clanEntrySub} style={{ color }}>{userClan.avgRank ? `Rank ${userClan.avgRank}` : ''} · {userClan.memberCount} hunters</div>
    </div>
    <span className={styles.clanEntryChevron} style={{ color }}>›</span>
  </button>
)}
```

### ProfileScreen.module.css
Add:
- `.clanEntry` — display flex, alignItems center, gap 12, padding 12px 14px, borderRadius 6, cursor pointer, clipPath polygon(8px 0%,100% 0%,100% calc(100% - 8px),calc(100% - 8px) 100%,0% 100%,0% 8px), position relative, overflow hidden, width 100%, textAlign left, fontFamily inherit
- `.clanEntryInfo` — flex 1, minWidth 0
- `.clanEntryTag` — fontSize 8, fontFamily var(--font-mono), textTransform uppercase, letterSpacing 0.12em
- `.clanEntryName` — fontSize 13, fontWeight 700, color var(--color-text-0), marginTop 2
- `.clanEntrySub` — fontSize 9, fontFamily var(--font-mono), marginTop 1
- `.clanEntryChevron` — fontSize 11

## Constraints
- For now, navigate to `/social/my-clan` even though that route doesn't exist yet (it will be added in Prompt 7)
- If the user has no clans, do not render the clan entry (the `userClan &&` guard handles this)
- Do NOT modify the existing action tiles or inventory modal
- Import `ClanSummary` type from domain/types

## Verification
- `npm run dev` → `/profile`
- Clan entry card appears below the 4-tile action grid
- Shows hexagonal sigil with clan tag letters, clan name, rank, member count
- Clicking the card attempts to navigate to `/social/my-clan` (may show 404 until Prompt 7)
- If no clans exist, the card does not render
- `npx tsc --noEmit` passes

## Final output required
Summarize: files changed, what was implemented, what was preserved, what needs manual verification, any risks.

---

# Prompt 7: My Clan Screen — New Route + Full Design

## Goal
Create a new `MyClanScreen` component at `/social/my-clan` that faithfully ports the rich clan screen design from the standalone HTML.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 3805–3961) shows a full clan screen with:
- Banner header with hexagonal sigil, tier label, clan name, motto
- Clan rank XP progress bar with tick marks
- 4-column stats grid (Members, Sessions, Volume, W-L)
- Clan missions section with progress bars
- Member roster with rank badges, online status, contribution
- Bottom action buttons (Clan Chat, War Room)

The app has `services.social.getClans()` and `services.social.getClanProfile(id)`. The `ClanProfile` type has: id, name, tag, memberCount, avgRank, foundedDate, leader, weeklyGoal, topMembers, weekRank, clanRank (tier, xp, xpToNext, perks).

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 3805–3961
- `system-fitness/src/screens/social/ClanProfileScreen.tsx` — existing simpler version (for reference, do NOT modify)
- `system-fitness/src/screens/social/Social.module.css` — existing social styles
- `system-fitness/src/domain/types.ts` — ClanProfile, ClanRank, ClanRankTier interfaces
- `system-fitness/src/services/mockSocial.ts` — getClanProfile mock data
- `system-fitness/src/app/router.tsx` — where to add route
- `system-fitness/src/components/index.ts` — available components (ScanLines, CornerBrackets, OrnateCard, RankSigil, AppShell, BottomNav)

## Files to create
- `system-fitness/src/screens/social/MyClanScreen.tsx`
- `system-fitness/src/screens/social/MyClanScreen.module.css`

## Files to modify
- `system-fitness/src/app/router.tsx` — add route

## Required changes

### router.tsx
Add import and route inside `RequireCompletedOnboardingGate` children, BEFORE the existing `/social/clan/:id` route:
```tsx
import { MyClanScreen } from '../screens/social/MyClanScreen';
// ...
{ path: '/social/my-clan', element: <MyClanScreen /> },
```

### MyClanScreen.tsx
Create a full screen component that:

1. Fetches the first clan from `services.social.getClans()`, then fetches its profile via `services.social.getClanProfile(id)`
2. Shows a loading state while fetching
3. Renders the full design:

**Banner header:**
- Hexagonal sigil div (64x64, clipPath polygon, background radial gradient, clan tag text inside)
- Tier label (e.g., "Tier III · Battalion") from `clan.clanRank?.tier`
- Clan name (20px bold, text-shadow)
- Motto (italic, use clan focus or a fallback)

**Clan rank XP bar:**
- Label "CLAN RANK" + rank badge
- Progress bar with tick marks at 25%, 50%, 75%
- Percentage + XP remaining text
- Use `clan.clanRank.xp / clan.clanRank.xpToNext` for progress

**Stats grid (4 columns):**
- Members: show `topMembers.filter(online).length / memberCount`
- Sessions: weekly session count from `weeklyGoal.current`
- Volume: calculated or mock value
- W-L: mock "14-3" or derive from data if available

**Clan missions section:**
- Use mock mission data (similar to standalone lines 3835–3839)
- Each mission: title, subtitle, progress bar, reward label, active/locked state

**Roster/member list:**
- Map `clan.topMembers` to rows with RankSigil, name, role, online dot, contribution
- Highlight the current user's row with a subtle background

**Bottom action buttons:**
- "CLAN CHAT" (filled, gradient) — for now just logs or does nothing
- "WAR ROOM" (outlined) — navigates to `/social/clan/${clan.id}/wars`

Use `AppShell` with `BottomNav` for the shell, `ScanLines`, `CornerBrackets` for decorations.

### MyClanScreen.module.css
Create all necessary classes matching the standalone design patterns. Use CSS variables from the app's design system where possible.

## Constraints
- Do NOT modify `ClanProfileScreen.tsx` — this is a NEW screen
- Reuse existing components: `AppShell`, `BottomNav`, `ScanLines`, `CornerBrackets`, `OrnateCard`, `RankSigil`
- Mock any data that isn't available in the `ClanProfile` type (missions, volume, W-L)
- Use inline styles for dynamic clan-color values
- Keep the component self-contained

## Verification
- `npm run dev` → navigate to `/social/my-clan`
- Full clan screen renders with banner, XP bar, stats, missions, roster
- Clicking "WAR ROOM" navigates to the clan wars page
- Back navigation works
- Clicking the clan entry card on `/profile` (from Prompt 6) navigates here
- `npx tsc --noEmit` passes
- No console errors
- Responsive on mobile widths

## Final output required
Summarize: files changed/created, what was implemented, what mock data was used, what needs real backend integration later, any risks.

---

# Prompt 8: Floating Chat — Component + Chat Head + Panel

## Goal
Create the `FloatingChat` component with the floating chat head (hexagonal, bobbing) and the slide-up chat panel with Clan/Friends/Public tabs, message bubbles, and composer.

## Context
The standalone HTML (`sysfit/SysFit_Hub_v1_standalone.html`, lines 4115–4284) shows:
- **Chat head** (closed state): 54x54 hexagonal button with chatBob animation, pulsing glow, unread badge
- **Chat panel** (open state): 88% height bottom sheet with tabs, messages, typing indicator, composer

This prompt creates the component only. Prompt 9 will integrate it into the router.

## Files to inspect
- `sysfit/SysFit_Hub_v1_standalone.html` lines 4115–4284
- `system-fitness/src/components/RankSigil/RankSigil.tsx` — for reference on rank badge usage
- `system-fitness/src/lib/rankColors.ts` — getRankTheme
- `system-fitness/src/styles/global.css` — existing keyframe animations

## Files to create
- `system-fitness/src/components/FloatingChat/FloatingChat.tsx`
- `system-fitness/src/components/FloatingChat/FloatingChat.module.css`

## Files to modify
- `system-fitness/src/components/index.ts` — add export

## Required changes

### FloatingChat.tsx

Props interface:
```tsx
interface FloatingChatProps {
  rankColor: string;
  rankKey: string;
  visible: boolean;
}
```

Internal state:
```tsx
const [open, setOpen] = useState(false);
const [activeTab, setActiveTab] = useState<'clan' | 'friends' | 'public'>('clan');
const [draft, setDraft] = useState('');
```

**Tab definitions:**
```tsx
const tabs = [
  { id: 'clan' as const,    label: 'Clan',    color: '#ffc040', sub: 'Iron Republic' },
  { id: 'friends' as const, label: 'Friends', color: '#00b8ff', sub: '4 online' },
  { id: 'public' as const,  label: 'Public',  color: '#9040d0', sub: 'Global · Rank C+' },
];
```

**Mock message threads** (use same data as standalone lines 4128–4144):
```tsx
const threads = {
  clan: [
    { hunter: 'Kael', rankKey: 'D', time: '12:42', text: 'Weekly volume target — we need 15k more by Sunday.', mine: false },
    { hunter: 'Mira Sol', rankKey: 'A', time: '12:44', text: 'Got 90 min in the gym now. Pulling some of it.', mine: false },
    { hunter: 'Zara Voss', rankKey: 'B', time: '12:46', text: 'War prep tomorrow 8pm. Confirm if you\'re in.', mine: false },
    { hunter: 'You', rankKey: 'C', time: '12:51', text: 'Confirmed. I can do 2 sessions tomorrow.', mine: true },
    { hunter: 'Kael', rankKey: 'D', time: '12:53', text: '🔥', mine: false },
  ],
  friends: [
    { hunter: 'Mira Sol', rankKey: 'A', time: '11:20', text: 'How\'s your B exam prep going?', mine: false },
    { hunter: 'You', rankKey: 'C', time: '11:34', text: 'Strength is solid, my mobility is the bottleneck.', mine: true },
    { hunter: 'Mira Sol', rankKey: 'A', time: '11:36', text: 'Try the ankle flow before every session for 2 weeks.', mine: false },
  ],
  public: [
    { hunter: 'IronBjorn', rankKey: 'D', time: '08:02', text: 'anyone else getting matched against B+ in war queue?', mine: false },
    { hunter: 'Hunter_V9', rankKey: 'C', time: '08:04', text: 'Yeah it\'s broken since last patch', mine: false },
    { hunter: 'Tatsu', rankKey: 'B', time: '08:10', text: 'It\'s not broken, you\'re queuing during peak.', mine: false },
  ],
};
```

**When `visible` is false**, return `null`.

**Closed state (chat head):**
- 54x54 div with hexagonal clipPath: `polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)`
- Background: `linear-gradient(135deg, ${rankColor}ee, ${rankColor}88)`
- Border: `1px solid ${rankColor}`
- Chat bubble SVG icon (from standalone line 4188–4193)
- Ambient glow div behind (radial gradient, blur, pulse animation)
- `chatBob` animation on the wrapper
- Unread badge: red circle, top-right, shows "3"
- Position: fixed, bottom 74px (above bottom nav), right 18px, zIndex 60
- onClick: `setOpen(true)`

**Open state (chat panel):**
- Full overlay with scrim (rgba(2,5,9,0.92), backdrop blur)
- Bottom sheet div at 88% height with `riseUp` animation
- Background with tab-color gradient at top
- **Header**: drag handle bar + close button
- **Tab bar**: 3 tabs, each with label + subtitle, selected has color highlight + bottom border
- **Message list**: scrollable, each message is a row with:
  - Other person's messages: RankSigil (26px) on left, name above bubble, dark bg bubble, left-aligned
  - Own messages: right-aligned, gradient fill bubble matching tab color, no name
  - Time below each bubble (8px mono)
- **Typing indicator**: 3 pulsing dots
- **Composer bar**: "+" button, text input, circular send button (gradient when draft has text, gray otherwise)

### FloatingChat.module.css
Include all keyframe animations:
```css
@keyframes chatBob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}
```
Plus all structural and visual styles matching the standalone design.

### index.ts
Add: `export { FloatingChat } from './FloatingChat/FloatingChat';`

## Constraints
- This component is standalone — do NOT integrate it into the router yet (Prompt 9 does that)
- Use mock data only — no real messaging backend
- Use `RankSigil` from existing components for message avatars
- The chat panel must scroll messages to bottom on open
- Use CSS Modules for all styling
- The component must accept `visible` prop and render nothing when false

## Verification
- `npx tsc --noEmit` passes
- Component can be imported and rendered standalone in any screen for testing
- No circular dependencies

## Final output required
Summarize: files created, component API, what mock data was used, what's needed for real integration later.

---

# Prompt 9: Floating Chat — Router Integration + Session Hiding

## Goal
Integrate the `FloatingChat` component into the app so it appears on all authenticated screens EXCEPT during active sessions and exams.

## Context
The FloatingChat component was created in Prompt 8. Now we need to render it in the app layout. The preferred approach is to create a layout wrapper that renders FloatingChat alongside the `<Outlet>` for all authenticated post-onboarding routes.

**Routes where FloatingChat should be HIDDEN:**
- `/session/:missionId` (ActiveSessionScreen)
- `/exam/active` (ExamActiveScreen)
- `/level-up` (LevelUpScreen)
- `/achievement` (AchievementUnlockScreen)
- `/exam/pass` and `/exam/cinematic` (RankUpCinematicScreen)

## Files to inspect
- `system-fitness/src/app/router.tsx` — current RequireCompletedOnboardingGate layout
- `system-fitness/src/components/FloatingChat/FloatingChat.tsx` — props interface
- `system-fitness/src/lib/rankColors.ts` — getRankTheme
- `system-fitness/src/services/sessionPersistence.ts` — readProgression (to get current rank)

## Files to create
- `system-fitness/src/app/MainAppLayout.tsx`

## Files to modify
- `system-fitness/src/app/router.tsx`

## Required changes

### MainAppLayout.tsx
```tsx
import { Outlet, useLocation } from 'react-router-dom';
import { FloatingChat } from '../components';
import { getRankTheme } from '../lib/rankColors';
import { readProgression } from '../services/sessionPersistence';
import type { Rank } from '../domain/types';

const HIDDEN_PATHS = ['/session/', '/exam/active', '/exam/pass', '/exam/cinematic', '/level-up', '/achievement'];

export function MainAppLayout() {
  const location = useLocation();
  const progression = readProgression();
  const rank = (progression.rank ?? 'E') as Rank;
  const theme = getRankTheme(rank);

  const chatVisible = !HIDDEN_PATHS.some(path => location.pathname.startsWith(path));

  return (
    <>
      <Outlet />
      <FloatingChat rankColor={theme.c} rankKey={rank} visible={chatVisible} />
    </>
  );
}
```

### router.tsx
1. Import `MainAppLayout`: `import { MainAppLayout } from './MainAppLayout';`

2. Wrap the `RequireCompletedOnboardingGate` children with `MainAppLayout`. Change:
```tsx
{
  element: <RequireCompletedOnboardingGate />,
  children: [
    { path: '/home', element: <HomeScreen /> },
    // ... all routes
  ],
}
```
to:
```tsx
{
  element: <RequireCompletedOnboardingGate />,
  children: [
    {
      element: <MainAppLayout />,
      children: [
        { path: '/home', element: <HomeScreen /> },
        // ... all routes
      ],
    },
  ],
}
```

This nests all post-onboarding routes inside MainAppLayout, which renders FloatingChat alongside every screen.

## Constraints
- Do NOT move any existing routes — just wrap them inside a new layout element
- Do NOT modify `RequireCompletedOnboardingGate`
- The FloatingChat must NOT appear on auth/onboarding routes (it's only inside the completed-onboarding gate)
- The `readProgression()` call is synchronous (reads from localStorage) — no async needed
- Make sure the FloatingChat renders ABOVE the bottom nav (z-index 60, positioned fixed)

## Verification
- `npm run dev`
- Navigate to `/home` → floating chat head visible (bottom-right, above nav)
- Navigate to `/profile` → chat head visible
- Navigate to `/missions` → chat head visible
- Start a session → chat head disappears
- Navigate to `/exam/active` → chat head disappears
- Click chat head → panel opens with tabs and messages
- Switch between Clan/Friends/Public tabs
- Type in composer → send button activates
- Click scrim or close button → panel closes
- `npx tsc --noEmit` passes
- No console errors
- Chat head does NOT overlap with bottom nav

## Final output required
Summarize: files changed/created, routing structure, which routes hide the chat, any z-index or positioning issues.

---

# Prompt 10: Final QA + Integration Check

## Goal
Perform a comprehensive integration check across all 5 features to verify everything works together, there are no regressions, and the codebase is clean.

## Context
All features have been implemented:
1. Homepage: filter pills, delete posts/comments, own-post indicators, event detail modal
2. Welcome: S rank preview with HighTierStatsPanel
3. Profile: 2x2 action grid (edit profile, log out), clan entry card
4. My Clan: new `/social/my-clan` route with full design
5. Floating chat: chat head + panel across all authenticated screens

## Files to inspect
- `system-fitness/src/app/router.tsx` — all routes are correctly defined
- `system-fitness/src/components/index.ts` — all new components are exported
- All new files created in Prompts 1–9
- `system-fitness/src/screens/home/HomeScreen.tsx`
- `system-fitness/src/screens/welcome/WelcomeScreen.tsx`
- `system-fitness/src/screens/profile/ProfileScreen.tsx`
- `system-fitness/src/screens/social/MyClanScreen.tsx`
- `system-fitness/src/components/FloatingChat/FloatingChat.tsx`
- `system-fitness/src/app/MainAppLayout.tsx`

## Required checks

### 1. TypeScript
Run `npx tsc --noEmit` — must pass with zero errors.

### 2. Build
Run `npm run build` — must complete successfully.

### 3. Route verification
Verify these routes all work:
- `/` → splash
- `/welcome` → S rank preview welcome
- `/auth/signup` → signup
- `/auth/login` → login
- `/home` → homepage with filter pills + floating chat
- `/profile` → profile with 4-tile grid + clan entry + floating chat
- `/profile/edit` → edit profile (existing)
- `/social/my-clan` → my clan screen
- `/social/clan/:id` → existing clan profile (unchanged)
- `/session/:missionId` → active session (no floating chat)
- `/exam/active` → exam active (no floating chat)

### 4. Feature-specific checks

**Homepage:**
- [ ] Filter pills render and filter correctly
- [ ] Own posts show "YOU" tag + "⋯" menu
- [ ] Clan posts show "CLAN" tag
- [ ] Other posts show "HUNTER" tag
- [ ] Deleting a post removes it from feed
- [ ] Deleting a comment removes it from detail modal
- [ ] Event cards are clickable → detail modal opens
- [ ] Event detail modal shows hero, stats grid, CTA

**Welcome:**
- [ ] S rank badge renders with glow
- [ ] HighTierStatsPanel shows 3 stats + Recovery HIDDEN
- [ ] "Begin assessment" navigates to signup
- [ ] "Log in" link navigates to login
- [ ] Pink/red color theme throughout

**Profile:**
- [ ] 4 tiles in 2x2 grid
- [ ] Edit Profile → navigates to /profile/edit
- [ ] Log Out → signs out, redirects to /welcome
- [ ] Clan entry card shows clan info
- [ ] Clan entry card → navigates to /social/my-clan

**My Clan:**
- [ ] Banner renders with sigil, name, tier
- [ ] XP bar shows progress
- [ ] Stats grid shows 4 columns
- [ ] Missions show with progress bars
- [ ] Roster lists members with rank badges
- [ ] War Room button navigates to wars page

**Floating Chat:**
- [ ] Chat head visible on /home, /profile, /missions
- [ ] Chat head hidden on /session/* and /exam/active
- [ ] Clicking head opens panel
- [ ] Three tabs switch correctly
- [ ] Messages render with correct alignment (own = right, others = left)
- [ ] Typing indicator shows
- [ ] Composer input + send button work visually
- [ ] Closing panel returns to chat head

### 5. Responsive checks
- Test at 390px width (mobile)
- Test at 768px width (tablet)
- Verify no horizontal overflow on any screen
- Verify floating chat doesn't overlap with content

### 6. Console checks
- No React warnings
- No TypeScript runtime errors
- No 404 errors for assets
- No uncaught promise rejections

### 7. Regression checks
- [ ] Existing post creation still works
- [ ] Existing comment creation still works
- [ ] Existing like toggle still works
- [ ] Existing notification panel still works
- [ ] Existing skill tree navigation still works
- [ ] Existing inventory modal still works
- [ ] Existing social sheets (followers/following/likes) still work
- [ ] Login/signup/forgot-password flows unchanged
- [ ] Onboarding flow unchanged

## Constraints
- Do NOT make any code changes unless a bug is found
- If a bug is found, fix it minimally
- Do NOT refactor or "improve" working code

## Final output required
Provide a complete QA report:
- Overall status: PASS / FAIL
- Per-feature status
- List of any bugs found and fixes applied
- List of any known limitations or TODOs
- Files that were changed (if any bug fixes)
- Recommendations for future work (real messaging backend, Supabase delete endpoints, etc.)
