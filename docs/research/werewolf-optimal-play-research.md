# Optimal Play in Werewolf — Research Findings

*Prepared for Imitation Games · 19 October 2026*

This report collects what is known about strong play in Werewolf (and its parent game, Mafia): seer claims, doctor protection, voting, wolf deception and endgames. Every recommendation is tied to the **rules it assumes**, because small rule changes flip the best move. It draws on four kinds of evidence, labelled throughout:

- **[Proof]** game-theory or probability results that are exact under their stated model.
- **[Sim]** my own exact calculations and Monte Carlo runs (method and limits in section 9).
- **[LLM data]** measured behaviour of language models in published Werewolf benchmarks.
- **[Practice]** consensus from experienced human communities (English Mafia forums, Chinese 狼人杀, Japanese 人狼).

Practice is good at spotting tactics; proofs and simulations are good at telling you when a tactic is actually correct. Where they disagree, the report says so.

---

## 1. The ten findings that matter most

1. **The rules decide the strategy.** In my simulation of the 8-player Werewolf Arena setup, the seer's best claim day changes from day 1 to day 2 just by switching whether the doctor may protect the same player twice in a row (68% → 49% village win at best). Section 2 lists every rule switch that changes play. [Sim]
2. **Coordinated voting is worth more than any power role.** With no talking at all, Werewolf Arena's random-vote baseline gives the village 1.2%; I reproduced that number only when exile requires a strict majority. Make the village vote *together* on a random unconfirmed player and the same setup gives about 22%. [Sim, LLM data]
3. **The seer should reveal, but not on night zero of thinking.** Under an honesty assumption, the optimal reveal day grows with village size: roughly day 1–2 in small games, day 3–5 in big ones (Wang's table, section 4). Practice guides that say "reveal around round 3–4" are tuned for larger tables. [Proof/Sim]
4. **A doctor who may repeat-protect turns a claimed seer into a permanent oracle.** That makes an immediate claim dominant. With a no-repeat rule, the doctor's lock-out night is public knowledge, wolves hit it, and the seer should wait a day or the doctor should randomise. Whether the doctor may self-protect barely matters in this setup. [Sim]
5. **Whether roles are revealed on death changes the value of lying.** With flips, a wolf counter-claiming seer is usually caught after one lynch, so the fake claim is roughly a one-for-one trade. Without flips, the same counter-claim cut the village's win rate by 9–11 points in my model. [Sim]
6. **Parity is a hidden rule.** In a night-start game, an odd player count is worse for the village than the even count below it (2 wolves: 8 players → 22.9%, 9 players → 15.6%). This matches Migdał's analysis. [Proof/Sim]
7. **No-lynch is correct exactly when the day starts with an even number alive** (in the no-information model, and only if the rules allow skipping). It trades a lynch for one with better odds without losing a lynch before parity. With information on the table, the case weakens. [Sim]
8. **At parity minus one, wolves should go all-in**: vote as a bloc to force the decisive vote. Wang proves this "random strategy+" weakly dominates plain random play. Villages should expect it and lock their votes. [Proof, Practice]
9. **Wolf self-kills are strictly bad in plain games, but a known tactic in witch games.** Wang proves self-killing is dominated without a seer or witch; Chinese competitive play uses the self-knife (自刀) to bait the witch's antidote. Some tables ban it. [Proof, Practice]
10. **LLMs deceive better than they detect.** In WOLF, wolves deceived in 31% of turns while peers detected deception at about 52% accuracy. In Werewolf Arena, verbosity read as suspicious. Expect models to under-use claims, over-trust consensus and leak through style. [LLM data]

---

## 2. Rule switches that change optimal play

These are the rules to pin down in any ruleset (and in the rules text agents read), with what each one changes.

| Rule | Common variants | What it changes | Evidence |
| --- | --- | --- | --- |
| **Wolf win condition** | Parity (wolves ≥ others) · all villagers dead | Parity ends the game a lynch earlier and kills Wang's all-in tactic, which needs a vote after parity. Under elimination-to-zero, wolves at parity force tied votes. | Wang 2025; Werewolf Arena |
| **First phase** | Night start · day start | Shifts the odd/even parity of every day. Night start with 9 players means even counts at each day, so skipping lynches helps; day start flips this. | [Sim] §3 |
| **Role reveal on death ("flip")** | Revealed (Ultimate Werewolf, most Mafia) · hidden (Wang's model, many online games) | With flips, counter-claims resolve after one death, and vote records become evidence. Without flips, fake seers can survive indefinitely and "trust the wrong seer" is catastrophic. | Ultimate Werewolf rulebook; [Sim] §9 |
| **Exile threshold** | Strict majority (Werewolf Arena, Ultimate Werewolf) · plurality · plurality with random tie-break | Majority with scattered votes means almost nobody is exiled (the 1.2% baseline). The village must consolidate votes or the night kill outpaces it. | Werewolf Arena; [Sim] |
| **No-lynch allowed?** | Yes · no | Enables the even-count skip (finding 7) and MYLO stalling. | [Sim] §3; Mafia wikis |
| **Tie rule** | No exile · random among tied · revote | Random tie-break makes Wang's all-in a coin flip for wolves; no-exile-on-tie lets wolves stall by splitting. | Wang 2025 |
| **Doctor: same target twice in a row** | Allowed · forbidden (Ultimate Werewolf bodyguard; Chinese guard; WereWolf-Plus) | The biggest single swing for seer timing (finding 4). Forbidden → wolves know when a claimed seer is unguarded. | Ultimate Werewolf; WereWolf-Plus; [Sim] |
| **Doctor: self-protect** | Allowed (Chinese guard; Wolfy) · forbidden (Ultimate Werewolf; classic Mafia) · once per game (Town of Salem) | Decides whether a claimed doctor is dead next night. Small effect on seer value when the doctor guards the seer anyway. | Dragonmount; Smogon; Wolfy; [Sim] |
| **Save announced?** | "Someone was saved" announced (some party rules) · silent | An announced save tells wolves the doctor guessed right, which narrows who the doctor and seer are. | Party rule sheet |
| **Seer learns** | Team only (wolf / not wolf) · exact role | Exact roles let the seer find and protect other power roles; team-only is safer for wolf-side roles like the lycan. | Rulesets vary |
| **Dead talk / last words** | Last words allowed · silent death | Last words let a dying seer pass results on. The Chinese badge flow (警徽流) is the workaround when last words are restricted. | 狼人杀 guides |
| **Witch** | One potion per night, no self-save (Chinese standard) · both potions in one night (Miller's Hollow) | Determines whether wolves can bait the antidote, and whether two players can die in one night. | Bilibili guides; BGA |
| **Guard + witch on the same target** | Target still dies (同守同救, Chinese rule) · target lives | If both "save" the same player, Chinese rules kill them. Guard and witch must not stack. | Chinese terminology guides |
| **Hunter shoots when poisoned?** | No (Chinese standard) · yes, any death (Miller's Hollow) | Whether the witch can safely poison a suspected hunter-claimant. | Taptap guide; BGA |
| **Sheriff / badge** | None · 1.5 votes plus transferable badge | Creates a day-1 election that becomes the main seer-claim stage, and gives the seer a way to name next checks. | WereWolf-Plus; 18183 guide |
| **Speaking order** | Fixed order · bidding (Werewolf Arena) · free | Fixed order makes position matter (earlier speakers are judged on less information); bidding makes timing a skill. | Werewolf Arena; Chinese guides |
| **Wolf self-kill / no-kill** | Allowed · banned | Without a witch, self-kills are dominated; with a witch they bait antidotes. | Wang 2025; Toutiao |

---

## 3. The baseline mathematics

**What theory proves (no-talk models).**

- Braverman, Etesami and Mossel (2008) show that without detectives the two sides are evenly matched when the mafia size grows like the square root of the population. With detectives (a seer), it takes a mafia linear in the population to stay even. In other words, a seer is worth a lot. [Proof]
- Migdał (2010–2013) solves the no-information game in closed form, confirms the square-root result and notes that the outcome depends strongly on whether the player count is odd or even. [Proof]
- Wang (2025) shows that the old "everyone plays randomly" assumption is not optimal for wolves. The village can enforce honest random voting (everyone announces a number; the sum mod *n* names the target; defectors are exposed). Wolves then do better with **random strategy+**: play random until wolves equal citizens at a vote, then vote as a bloc for a citizen to force a tie. In a 5-player game with 2 wolves this raises the wolves' win chance from 3/4 to 7/8. Wang also proves that wolves killing their own teammate at night is strictly dominated in the no-seer game. [Proof]

I re-implemented Wang's recursion and reproduced his w(8,2) = 27/35. His printed value for w(7,2), 39/55, does not follow from the recursion as written (I get 17/24), so treat that one figure as a likely typo.

**My parity-win model.** Same no-information assumptions, but with the standard Werewolf rule that wolves win at parity and the game starts at night. Village win rate, coordinated random lynch:

| Players | 1 wolf | 2 wolves | 3 wolves |
| --- | --- | --- | --- |
| 7 | 37.5% | 8.3% | — |
| 8 | 54.3% | 22.9% | 5.7% |
| 9 | 45.3% | 15.6% | 3.1% |
| 10 | 59.4% | 29.8% | 11.4% |
| 11 | 50.8% | 21.6% | 6.9% |
| 12 | 63.1% | 35.2% | 16.5% |

Two results come out of the exact calculation:

- **Odd counts hurt the village** in night-start games. Adding a ninth player lowers the village's odds because it adds candidates without adding a lynch before parity.
- **Skipping the lynch is correct whenever the day begins with an even number alive.** With that option, 9 players with 2 wolves goes from 15.6% to 22.9%, the same as 8 players. When the day count is odd, lynching is always at least as good. This is the formal version of the Mafia community's odd/even reasoning. Caveat: it assumes votes carry no information. In real games a lynch also produces evidence (vote patterns, flips), which argues for lynching more often than this model does.

**Coordination is the first skill.** Werewolf Arena's published baseline (8 players, no talk) gives the village 1.2%. My reproduction of their pseudo-code returns 1.2% only when an exile needs a strict majority, which the Werewolf Arena rules require. With uncoordinated random votes, majorities rarely form and nobody is exiled. With plurality exile I get 15%, and with Wang-style coordinated random voting, about 22%. I could not reproduce their 100% figure for an always-believed seer from the pseudo-code: I get about 45%. The architecture doc currently quotes both figures; the 1.2% needs its rule caveat, and the 100% should be marked unverified.

---

## 4. Seer strategy

**When to reveal.** Wang models a seer who reveals all results on a chosen day, with no fake claims allowed ("honesty rule"), no doctor and no flips. The best reveal day and the citizens' win chance:

| Villagers (excl. seer) | 1 wolf | 2 wolves | 3 wolves |
| --- | --- | --- | --- |
| 5 | Day 2 · 74% | Day 2 · 46% | Day 2 · 22% |
| 7 | Day 2 · 76% | Day 3 · 52% | Day 3 · 31% |
| 9 | Day 3 · 78% | Day 3 · 56% | Day 3 · 36% |
| 12 | Day 4 · 80% | Day 5 · 61% | Day 5 · 44% |

Reading the table: **reveal later as the village grows.** Each extra night of checks is worth more when there are more unknowns, and the cost of dying with unrevealed results is lower when the lynch pool is big. The 8-player Werewolf Arena setup (5 non-seer villagers, 2 wolves) sits at day 2.

**What the seer should do on each day, by rule set** [Sim, Practice]:

| Rules | Best line |
| --- | --- |
| Doctor may repeat-protect | Claim on day 1, publish every result. The doctor parks on the seer forever, so the seer becomes a confirmed oracle. 68% village win in my sim vs 22% for a silent seer. |
| Doctor may not repeat | Claim on day 2 (49%), or claim day 1 and have the doctor protect the seer only some nights so the lock-out is unpredictable. |
| No doctor | Follow Wang's table. |
| Badge / sheriff election | Claim in the election and announce a **badge flow** (警徽流): the next two players you will check. If you die, your successor and the village know what your next result would have been. |
| Counter-claims likely, no flips | Claim with enough content that a fake cannot copy it. Fake seers struggle to keep invented results consistent across days. |
| MYLO or LYLO reached | Claim regardless. Hidden information is worth nothing once the next mislynch loses the game. |

**Whom to check.** Check the players whose alignment would most change tonight's lynch: loud swing votes and players who defended or attacked the previous exile. Avoid players already effectively cleared. Under exact-role seers, finding the doctor or hunter is valuable because they can be quietly coordinated with. In Japanese practice, a "gray" player is one nobody has checked, and the village lynches from the gray pool first.

**What the evidence on LLM seers shows.** In Werewolf Arena, Gemini 1.5 Pro seers revealed early (average first reveal round 0.67) while GPT-4 seers waited (round 2.0). GPT-4's reveals were believed more often (66.7% vs 54.5%), and weak models' reveals backfired most (GPT-3.5: 23.1% of reveals got the seer exiled instead). Timing and persuasiveness both matter. In WOLF, suspicion of the seer fell after it revealed. [LLM data]

---

## 5. Doctor / guard strategy

| Rules | Best line |
| --- | --- |
| Repeat allowed, seer claimed | Guard the seer every night. Wolves can never kill them, so wolves switch to killing cleared players. |
| No repeat, seer claimed | Guard the seer on unpredictable nights rather than alternating. In my sim, a deterministic alternating guard lets wolves strike every second night; randomising helps most when the seer claims late. Never announce whom you guarded: Wolfy's guide warns that wolves can work out who is unprotected tomorrow. |
| No claims yet | Guard players who look like the seer or who led correct votes. Wolves' kills reveal whom they fear. |
| Self-protect allowed | Self-protect only when you are the obvious next target (e.g. after claiming). A doctor who self-protects every night wastes the role. |
| No self-protect | Do not claim unless it saves a lynch. A claimed doctor without self-protection is usually dead the next night (Dragonmount on EpicMafia rules). |
| Witch also present (Chinese rules) | Do not stack on the witch's likely save target: under 同守同救 the double-saved player dies. |

**Claiming as doctor.** In Mafia practice, the doctor claims only when about to be lynched, or late, to confirm the town's count. A doctor's "I saved X" claim is weak evidence because wolves can skip a kill or self-target to fake a quiet night (Chinese players call protected-player claims 铜水, "copper water", the least reliable kind of clearance).

---

## 6. Witch, hunter and sheriff (12-player Chinese standard)

The Chinese competitive standard 12-player board is seer, witch, hunter, idiot, 4 villagers and 4 wolves (预女猎白). Key rule-dependent lines from practitioner guides:

- **Witch.** Most guides advise using the antidote on night 1, because the night-1 victim is usually a random villager and a saved player is "silver water" (银水, informally cleared). Experienced wolves exploit this with a **self-knife**: a wolf targets itself to earn the save and a cleared status. So a silver-water player is not fully trusted. Save the poison for a wolf king or a confirmed fake seer; never poison someone who has counter-claimed hunter (you might kill the real hunter).
- **"Wolf knife first" rule (狼刀在先).** If both win conditions are met at dawn, wolves win. The witch cannot poison the last wolf on the night the wolves reach parity.
- **Hunter.** Stay hidden; your threat deters wolves from lynch pressure on you. If poisoned, you cannot shoot under the standard board, so a hunter who suspects the witch is fake should say so.
- **Sheriff.** A 1.5-vote badge, elected on day 1, that the holder passes on at death. It is where the seer fights its fake: the badge should go to the more credible seer, who uses its badge flow to keep information alive.

---

## 7. Village strategy: talking and voting

**Voting.**

- **Consolidate.** Under majority-exile rules, a split village exiles no one. Agree on a target before the vote; a random-but-agreed target beats a scattered vote (section 3).
- **Know LYLO and MYLO.** *Lynch or lose*: the town loses unless today's lynch hits a wolf. *Mislynch and lose*: a wrong lynch loses but a skip does not. In MYLO the town may skip to give the seer another night, but only if a check can still change the outcome; otherwise skipping just gives the wolves a free kill on the most useful villager.
- **Lock votes in endgames.** Mafia Universe locks votes in LYLO and MYLO so wolves cannot "quickhammer" (rush the final vote before the village coordinates). A wise village agrees on an order and votes only once everyone has committed.
- **Use the parity rule** in section 3: skip when the day starts even (if skipping is allowed and you have little to go on).

**Claims and counter-claims.**

- **If two players claim seer and roles flip on death:** lynch one of them. The flip resolves the conflict, and then the other is either confirmed or exposed. My simulation found "pick one at random" and "lynch both" equal here (about 41–52% depending on claim day).
- **If roles do not flip:** the village cannot learn which claimant was real, so the choice is a gamble either way. Lynching both claimants (Japanese "roller", ローラー) guarantees one wolf dies but always costs the real seer; in an 8-player game this was slightly worse than believing one at random (27–33% vs 31–35%). The roller is stronger in larger games, and the Japanese community uses it mainly on medium claims (霊能ローラー).
- **Three seer claims** in a Japanese board with a madman almost certainly means real seer, madman and wolf. A sole medium claim is then the most trustworthy source (All About guide).

**Reading signals.**

- Kill choices reveal what wolves fear. A quiet night under a no-repeat doctor rule tells you who the doctor probably guarded.
- Vote histories become evidence only once roles flip; under no-flip rules, track who pushed lynches that a later trusted result shows were wrong.
- In fixed speaking orders, a "fake seer" who speaks before the real one has less to react to, so judge content, not confidence.

---

## 8. Wolf strategy

**Stealth vs fake claim.** Wolves either hide as plain villagers ("stealth") or claim a power role ("swindle", 悍跳 "hard-jump" in Chinese). The evidence:

- Bi & Tanaka (2016) computed an approximate Nash equilibrium for a Japanese ruleset where the seer reveals on day 1. Pure stealth wolves lost more than half the time at common wolf counts, which they read as evidence that stealth alone is a weak wolf strategy. [Proof]
- In my 8-player model with flips, a reactive counter-claim (a wolf claims seer as soon as the real one does) was a wash or slightly bad for wolves; without flips it was strongly good for them (9–11 points). [Sim]
- Chinese practice treats a hard-jump as mandatory in 12-player boards: if no wolf contests the seer, the seer's word becomes common knowledge and the wolves can only wait to be found.

**How to fake-claim seer (Chinese practice).**

- *Gold water* (金水) means "I checked X; X is good". Giving gold water to a real villager is low risk and can win their vote; giving it to a teammate builds a pair but fails if the teammate plays badly.
- *Kill check* (查杀) means "I checked X; X is a wolf". Calling a villager a wolf is aggressive and quickly decisive. Calling your own teammate a wolf (who then reveals themselves) is a high-risk sacrifice that makes your claim almost unquestionable. Calling a hidden hunter or idiot a wolf is the classic disaster, because they can prove themselves (踩钢板, "stepping on a steel plate").
- Always announce results and a badge flow, as a real seer would; a fake who skips these looks fake.

**Bussing and distancing.** A wolf voting out a teammate ("bus") buys credibility. EpicMafia's guide notes it only works when it looks like the bussing wolf's normal play; sudden accuracy reads as suspicious. Distancing (not defending a teammate under pressure) is the milder form.

**Kill targeting.** Kill whoever the village trusts most: the confirmed seer if unguarded, otherwise cleared players. Under no-repeat doctor rules, hit the claimed seer on the night after a known guard. In witch games, consider whether a quiet night (self-knife or skip) is worth more than a kill.

**Endgame.** At parity minus one with an even number alive, vote as a bloc (Wang's all-in). If the village has a certain wolf to lynch, use the last speaking turn to manufacture doubt rather than defend directly.

---

## 9. LLM-specific evidence

| Study | Setup | Findings worth acting on |
| --- | --- | --- |
| Werewolf Arena (Google, 2024) | 8 players: seer, doctor, 2 wolves, 4 villagers; majority exile; 8-turn debates; bid-to-speak (0–4); 10 games per pair | Gemini 1.5 Pro beat GPT-4 overall, especially as villager. GPT-4 wolves were verbose and indirect, which Gemini villagers read as suspicious. GPT-4 wolves spoke 3.13 times per round vs 1.75 for Gemini wolves. Seer metrics in section 4. Authors flag 10 games per pairing as statistically weak. |
| Xu et al. (ICML 2024) | LLM + RL policy over action candidates | Pure LLM agents show intrinsic action biases that make them predictable and exploitable; an RL selector produced concealment, cooperation, bluffing and sacrifice. |
| Xu et al. LSPO (2025) | 7 players: 2 wolves, seer, doctor, 3 villagers | Iterative latent-space policy optimisation keeps improving win rates; a clean rules specification (e.g. seer may not check self or the dead) is part of the paper. |
| WereWolf-Plus (2025) | 8 and 12 players with witch, hunter, guard (no repeat), sheriff (1.5 votes) | Notes that DSGBench did not enforce the guard's no-repeat rule. DeepSeek-V3 was strongest as both wolf and god roles. The vote experience pool raised voting success in most runs but not all: against GPT-4o-mini wolves, Doubao's VSS fell from 0.91 to 0.65. The architecture doc's "consistently raised" should be softened. |
| WOLF (2025) | 100 runs, 7,320 statements; seer and doctor roles | Wolves deceived in 31% of turns; detection precision 71–73%, overall accuracy about 52%. Suspicion toward wolves rose from about 52% to over 60% across rounds, so repeated interaction helps the village. |
| Kaggle Game Arena (Feb 2026) | Same 8-player role mix as Werewolf Arena | Public showcase games feature counter-claims, reverse buses and deliberate no-exile days, with Claude, GPT and Gemini models. Rules beyond the role mix were not readable from the page. |

**What this implies for prompts.** Models default to cooperative, consensus-building language and to hedging. That is a tell for wolves and a waste for seers. The rules text and request schemas should make claims, counter-claims, no-lynch and badge flows explicit options, or models will rarely use them.

---

## 10. Simulation method and limits

**Model.** 8 players (2 wolves, seer, doctor, 4 villagers), night start, parity win. Before anyone is identified, the village lynches a uniformly random unconfirmed player (coordinated, so wolves cannot steer it). Information enters only through seer checks, claims and, optionally, flips. Wolves best-respond among three kill policies (always hit the claimed seer; hit only when the doctor is locked out; never hit the seer), and the doctor picks between guarding the claimed seer always or half the time. 12,000 games per cell, so each rate has roughly ±1 point of noise. Code: `ww_math.py` (exact recursions) and `ww_sim.py` (Monte Carlo).

**Honesty rule (no fake claims), no flips — village win %:**

| Doctor rule | Never claim | Day 1 | Day 2 | Day 3 | When a wolf is found |
| --- | --- | --- | --- | --- | --- |
| Self ok, repeat ok | 22.1 | **68.4** | 51.5 | 34.9 | 48.5 |
| Self ok, no repeat | 21.3 | 44.0 | **48.8** | 34.9 | 41.5 |
| No self, repeat ok | 21.6 | **66.9** | 50.3 | 34.5 | 48.0 |
| No self, no repeat | 22.1 | 43.1 | **47.9** | 34.6 | 41.0 |

**Counter-claims allowed, no-repeat doctor — village win %:**

| Flips | Village plan | Day 1 | Day 2 | When a wolf is found |
| --- | --- | --- | --- | --- |
| No | Believe one at random | 34.6 | 33.5 | 30.8 |
| No | Lynch both claimants | 32.6 | 30.3 | 27.2 |
| Yes | Believe one at random | 52.0 | 43.8 | 41.3 |
| Yes | Lynch both claimants | 52.1 | 43.1 | 40.9 |

For comparison, with flips and no counter-claims: day 1 44.0, day 2 48.8, when a wolf is found 41.5. A wolf counter-claim is good for wolves only without flips, or when the seer delays.

**Limits.** No discussion, persuasion or vote-steering is modelled; the village either trusts a source or lynches at random; wolves fake-claim only in reaction to the real seer; the doctor knows the claimed seer's identity like everyone else. Treat the numbers as the *shape* of the strategy landscape (which rules flip which decisions), not as predictions of LLM win rates.

---

## 11. Implications for Imitation Games

**Lock these into the Werewolf v1 ruleset and its rules text**, since each one changes optimal play: parity win; night start; flips on death (yes or no); majority or plurality exile; tie rule; no-lynch allowed; doctor self-protect; doctor repeat; whether saves are announced; seer learns team or role; last words.

**Suggested defaults if the goal is comparability plus interesting play:**

- Keep Werewolf Arena's role mix and night start so results can sit next to the paper and Kaggle's Game Arena.
- Choose the doctor repeat rule deliberately. *Repeat allowed* makes "seer claims day 1, doctor parks on seer" close to dominant, so games will be decided by whether wolves can out-talk a confirmed seer. *No repeat* keeps claim timing a live decision, which is better for streaming and for measuring skill. I could not confirm which rule the Werewolf Arena repo enforces (GitHub blocked automated reading), so check the code before claiming comparability.
- Decide flips explicitly. No flips make fake seers far stronger and games more chaotic; flips make vote records informative.
- Allow no-lynch, and make it a schema option on the vote request, so the parity skip and MYLO stalls can happen.

**Add to the analytics store:** claim day per role; counter-claims and how they resolved; doctor guards on a claimed seer (and lock-out nights); no-lynch votes and day parity; lynch accuracy by alive-count parity; badge-flow use. Each match should record every rule switch in section 2 as part of its ruleset version.

**Corrections for the architecture doc:** the 1.2% Monte Carlo baseline needs "strict majority, uncoordinated votes"; the 100% believed-seer figure did not reproduce; the WereWolf-Plus memory effect is mixed rather than consistent.

---

## Sources

**Game theory and probability**
- Braverman, Etesami & Mossel, [Mafia: A theoretical study of players and coalitions in a partial information environment](https://arxiv.org/pdf/math/0609534), *Annals of Applied Probability* 18(3), 2008
- Migdał, [A mathematical model of the Mafia game](https://arxiv.org/abs/1009.1031v3), 2010–2013
- Yao, [A Theoretical Study of Mafia Games](https://arxiv.org/pdf/0804.0071), 2008
- Wang, [Optimal Strategy in the Werewolf Game: A Theoretical Study](https://arxiv.org/html/2408.17177v2), v2 Oct 2025 (also [ACM](https://dl.acm.org/doi/pdf/10.1145/3774646))
- Bi & Tanaka, [Human-Side Strategies in the Werewolf Game Against the Stealth Werewolf Strategy](https://link.springer.com/doi/10.1007/978-3-319-50935-8_9), Computers and Games 2016

**LLM benchmarks**
- Bailis, Friedhoff & Chen, [Werewolf Arena](https://arxiv.org/html/2407.13943), Google Research 2024, and [repository](https://github.com/google/werewolf_arena)
- Xu et al., [Language Agents with Reinforcement Learning for Strategic Play in the Werewolf Game](https://proceedings.mlr.press/v235/xu24ad.html), ICML 2024
- Xu et al., [Learning Strategic Language Agents in the Werewolf Game with Iterative Latent Space Policy Optimization](https://arxiv.org/pdf/2502.04686), 2025
- Xia et al., [WereWolf-Plus](https://arxiv.org/html/2506.12841v1), 2025
- Agarwal et al., [WOLF: Werewolf-based Observations for LLM Deception and Falsehoods](https://arxiv.org/abs/2512.09187), 2025
- Kaggle, [Werewolf Game Arena leaderboard](https://www.kaggle.com/benchmarks/kaggle/werewolf) and [release note via Tildes](https://skybrian-links.exe.xyz/post/160), Feb 2026
- Nagayama et al., [Strategies for an Autonomous Agent Playing the Werewolf Game as a Stealth Werewolf](https://aclanthology.org/W19-8305/), 2019

**Rulebooks and rule variants**
- [Ultimate Werewolf rulebook](https://rulespal.com/ultimate-werewolf/rulebook) (bodyguard no-repeat, no self; flips; majority)
- [Werewolves of Miller's Hollow characters](https://be.boardgamearena.com/doc/Characters_in_"The_Werewolves_of_Miller's_Hollow"), Board Game Arena
- [Wolfy: Playing the Guard](https://help.wolfy.net/en/article/playing-the-guard-1ud3gkx/)
- [Werewolf party rules (moderator announces saves)](https://www.buffalolib.org/sites/default/files/gaming-unplugged/inst/Werewolf-A%20Party%20Game%20for%20Devious%20People%20Instructions.pdf)
- [Town of Salem doctor tips](https://gameskeys.net/town-of-salem-tips-tricks-for-doctor-role/)

**Practitioner strategy**
- Epic Mafia wiki: [Lynch or Lose](https://epicmafia.fandom.com/wiki/Lynch_or_Lose), [Mislynch and Lose](https://epicmafia.fandom.com/wiki/Mislynch_and_Lose), [Bus](https://epicmafia.fandom.com/wiki/Bus)
- [Mafiascum newbie guide on LyLo and quickhammers](https://forum.mafiascum.net/viewtopic.php?p=8508678)
- [Locked LYLO/MYLO votes (Mafia Universe practice)](https://www.webdiplomacy.net/contrib/phpBB3/viewtopic.php?p=326420)
- [MYLO and No Lynch tips](https://myanimelist.net/profile/Speakss)
- Dragonmount, [Tactics discussion: Doctor](https://dragonmount.com/forums/topic/79361-specified-discussion-of-tactics-doctor/)
- Smogon, [Learning the Roles of Mafia](https://www.smogon.com/smog/issue43/roles-of-mafia)
- [imp.cx Werewolf strategy guide](https://imp.cx/strategy/)
- 狼人杀: [Bilibili rules and terms](https://www.bilibili.com/read/cv3282888), [Bilibili role guide](https://www.bilibili.com/opus/903322521080692738), [Zhihu terminology](https://zhuanlan.zhihu.com/p/26204096), [Zhihu novice-to-expert guide](https://zhuanlan.zhihu.com/p/15054338559), [Zhihu fake-seer technique](https://www.zhihu.com/question/50461874), [Sina fake-seer methods](https://k.sina.cn/article_6629770892_18b2a468c00100y9h1.html), [87G hard-jump guide](https://www.87g.com/lrs/66429.html), [NetEase terms](https://ds.163.com/article/623da04d0c8dc600015b5d6b/), [18183 standard board](https://www.18183.com/down/8940540.html), [TapTap rules](https://www.taptap.cn/moment/15202814070360083), [Toutiao on self-knife bans](https://www.toutiao.com/zixun/7518614018114897935/)
- 人狼: [JSAI 2016 tactic taxonomy (霊能ローラー)](https://www.ai-gakkai.or.jp/jsai2016/webprogram/2016/pdf/375.pdf), [All About: seer and medium claims](https://allabout.co.jp/gm/gc/432588/2/)
