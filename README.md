# Hero Duel - playable HTML demo

A fully client-side single-player-vs-AI prototype of the 1v1 shared-deck game designed in this conversation.

## Play
Open the published private site, choose a hero and four secret equipment cards, and start the duel. Quick start uses the suggested equipment for the selected hero. Tap a hand card to choose its printed use or Attack. Glowing equipped items have an available activated ability. Reaction choices appear above your hand. Tap a highlighted hand card or choose its listed response. The battle chronicle records plays and their outcomes, and History shows draws, reactions and end-of-turn effects.

On phones, choose Single duel or Challenge on the hero screen. The equipment grid holds all 15 items plus Suggested build and Clear choices. During your turn, tap a hand card to see its illustration and rules above your hero, then tap an action to play it. Tap the same card again to return to the chronicle. Use History to see the full record. When a response is due, the choices take priority.

The hand, health and actions stay on screen as the battle chronicle and longer prompts scroll independently. Swipe across a larger hand to see more cards. Tap Armory to inspect gear, including in the compact landscape layout. When playing Purchase, Borrow or Disarm, tap the information symbol beside an item to read its effect before choosing. Challenge rewards show the next opponent and the outcome of each option before the normal draw.

Menu → Download HTML downloads a self-contained offline copy, including artwork, rules, code and sound effects. It starts a fresh game when opened. No external libraries, accounts or network are required in that downloaded copy.

## Implemented
- Six starting heroes, one unlockable Quartermaster and fifteen equipment cards.
- The sixty-card shared deck, all fifteen card types, any card as a basic Attack.
- Multiple Purchases per turn, hidden prepared equipment, face-up reserve after Disarm.
- Recursive Counter chains, Powerful Dodge theft, two-Dodge Attacks and unlimited Buckler.
- HP costs distinct from damage, Sentinel before emergency healing, negative-HP rescue.
- Alchemist conversions, Whisky stacking and end-of-next-turn seals.
- Per-physical-equipment once-per-turn tracking.
- A local AI that chooses from its own cards and public battlefield information.
- Responsive layout, battle log, sound toggle, rematches and offline HTML export.

## Challenge mode
Select Challenge / 6 heroes on the setup screen. Defeat Berserker, Sentinel, Duelist, Trickster, Alchemist and Seer in one run. Keep your current HP, hand, chosen equipment and equipped items. Between the first five wins, choose exactly one reward: heal 1 HP (up to 6) or draw two bonus cards. The normal start-of-turn draw still follows. Opponents start fresh at 6 HP with four opening cards and their hidden equipment. Temporary seals and Whisky or Axe bonuses clear between fights. A loss ends the run. The sixth win awards Challenge Victory and unlocks the Quartermaster for future single duels and challenges in that browser. With storage unavailable, the unlock lasts for the current session. The challenge route always contains the original six heroes.

## Prototype defaults and rulings
Heroes start with 6 HP and four cards. Draw two cards each turn and discard down to five at the end of the turn. Borrow, Twin Blades and Ninja Star can grant extra basic Attacks in addition to the one normal Attack.
After Resupply draws two cards, the opponent may discard a Dodge or Powerful Dodge to draw two. Disarm returns an item to its owner's reserve unless the opponent discards a Dodge or Powerful Dodge to keep it.
Borrow returns one of your equipped items to its owner's reserve and uses the Borrow card as the extra Attack. Attack Seal prevents the extra Attack. A successful Counter stops the tactic before any item returns.
Shield can prevent an event dealing exactly 1 damage and returns to its owner's reserve. Blood Coin and Blood Axe each require at least 2 HP to activate, and Shield can cover either cost. If a discarded Heal reverses Blood Curse, the direct HP loss to the caster bypasses Shield. Trickster swaps hands after resolving the damage and any rescue if they survive, including when they use Shield. Sentinel triggers on damage actually dealt.
Ninja Star spends the equipped item and one hand card for an extra basic Attack. The hand card becomes the Attack card. The discarded item is spent for the rest of the duel or Challenge run.
A Powerful Dodge steals when played against an Attack. A stolen Dodge can be used as the second response to a Powerful Attack.
A Duelist recovers one physical card from a combined Twin Blades Attack or Buckler Dodge.
When Seer declares an Attack, including Twin Blades, predict whether the opponent will block it. A correct prediction draws two cards after the Attack resolves. A block requires all the needed Dodges.
Berserker chooses +1 damage or a two-Dodge requirement on every Attack, including Twin Blades. Multiple two-Dodge effects still require two.
Quartermaster may trade any mixture of hand cards and their own equipped items once on their turn. Each selection draws one card. Traded gear returns face up to its reserve and can be equipped again with Purchase.
Card-triggered equipment must already be equipped when that tactic is played to count toward Scholar's Tome.

## Source
src/cards.json is the exact current card data.
src/engine.js has no DOM or network dependency and is tested independently.
src/ui.js and src/style.css provide the interface.
src/assets.json contains the original hero, card and equipment artwork, the Quartermaster portrait, citadel, griffin card back, tournament arena and armory. The two panoramic paintings are embedded as 1380 × 460 WebP images.
src/audio/ contains original sound effects from that pack.
scripts/build.mjs bundles everything into dist/index.html without dependencies.

## Commands
node scripts/build.mjs
node --test tests/*.test.cjs

## Verification
Automated tests cover key rules, all forty-nine AI hero matchups, card conservation and self-contained HTML export.
Browser checks covered the Berserker attack choice on an ordinary deal. A separate test deal exercised the six victory screens, both recovery choices, the saved unlock after reloading, and a mixed exchange of Heal and an equipped Blood Coin.
Phone viewport checks of the artwork and battle controls covered 320 × 568, 360 × 740, 375 × 667, 390 × 690, 390 × 844, 414 × 896, 430 × 932, 667 × 375 and 844 × 390. A separate empty-hand deal exercised the enemy turn, damage messages and final recap on the smallest screen.
The prototype runs locally against an AI opponent.

