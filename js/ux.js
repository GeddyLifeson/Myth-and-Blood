/**
 * UI/UX, controls, accessibility, onboarding, and pause systems.
 */
const UX = (() => {
  const TUTORIAL_KEY = 'myth-and-blood-tutorial-progress';
  const MESSAGE_LOG_MAX = 80;

  let messageLog = [];
  let tutorialStep = 0;
  let tutorialDisplayIndex = -1;
  let tutorialDismissed = false;
  let tutorialRevealEl = null;
  let pauseOpen = false;
  let pauseOverlayHidden = false;
  let minimapCanvas = null;
  let minimapCtx = null;
  let lastHintKey = '';
  let lastUnitPanelKey = '';
  let lastUnitPanelStructure = '';
  let unitMoreOpen = false;

  /** Mouse and touch rows of the pause list. The key rows come from js/hotkeys.js. */
  const PAUSE_POINTER_SHORTCUTS = [
    { keys: 'Drag (empty)', label: 'Box select' },
    { keys: 'Right-click', label: 'Deselect / cancel order' },
    { keys: 'Shift+click', label: 'Place more of the same' },
    { keys: 'Shift+click (move)', label: 'Move and hold' },
    { keys: 'Wheel / pinch', label: 'Zoom the map' },
    { keys: 'Hold (touch)', label: 'Cancel armed order' },
  ];

  /** The pause list: the keys that work while paused, then how to see the rest. */
  function pauseShortcuts() {
    const rows = typeof Hotkeys !== 'undefined' ? Hotkeys.sheet('pause') : [];
    return [
      ...rows,
      { keys: '?', label: 'In play: the keys for what you are doing' },
      ...PAUSE_POINTER_SHORTCUTS,
    ];
  }

  const TUTORIAL_STEPS = [
    {
      maxWave: 1,
      title: 'Welcome, Commander',
      body: 'Deploy Footmen with <kbd>1</kbd> or the left panel, then click the map to position them. Enemies march from the north - survive as long as you can.',
      highlight: 'left-panel',
    },
    {
      maxWave: 2,
      title: 'Tactical Points',
      body: 'Clear each wave to earn TP. Spend it on troops, walls, and strikes. Watch the top bar for your pool and +TP/round.',
      highlight: 'top-bar',
    },
    {
      maxWave: 3,
      title: 'Hunt and Hold',
      body: 'Every soldier hunts from his post on his own. Click a unit, then click the map to move him: that spot is his new post. <kbd>Shift</kbd>+click sends him there to <strong>hold</strong>: he stays put and only fights what comes in reach. <kbd>H</kbd> releases a hold, <kbd>Shift</kbd>+<kbd>H</kbd> holds where he stands.',
      highlight: 'hunt-toggle',
    },
    {
      maxWave: 5,
      title: 'Build & Defend',
      body: 'Deploy a Builder (<kbd>7</kbd>), select BUILD, click the map. A <strong>Research Lab</strong> brings each doctrine choice five waves sooner.',
      highlight: 'left-panel',
    },
    {
      maxWave: 8,
      title: 'Spy Network',
      body: 'One spy action per wave from the right panel. Scout reveals the exact next roster - invaluable before big waves.',
      highlight: 'right-panel',
    },
    {
      maxWave: 10,
      title: 'Territory Grows',
      body: 'Every 10 waves the realm expands. The minimap shows biomes, your view box, and (from wave 25+) a <strong>flank compass</strong> - glowing edges mark active assault directions.',
      highlight: 'minimap-panel',
    },
    {
      maxWave: 12,
      title: 'Courier Orders',
      body: 'Deploy a Courier, pick a royal message, and they ride to the King. Tax Levy is free TP once per wave.',
      highlight: 'right-panel',
    },
    {
      maxWave: 15,
      title: 'Veteran Stars',
      body: 'Core troops earn stars from kills - three gold makes them eligible for a <strong>TP promotion</strong> (research Veteran Doctrine). Evolved operatives scale with waves automatically; footmen do not.',
      highlight: 'unit-info-panel',
    },
    {
      maxWave: 18,
      title: 'Box Select & Formations',
      body: 'Drag empty map to box-select allies (or <kbd>Shift</kbd>+drag anywhere). <kbd>Ctrl</kbd>+drag adds to selection. With two or more selected, pick a <strong>FORMATION</strong> under MORE in the left panel - Line, Column, Wedge, Box, or Spread - then click to move. <kbd>G</kbd> reforms the group; <kbd>Alt+1–5</kbd> quick presets.',
      highlight: 'left-panel',
    },
    {
      maxWave: 20,
      title: 'Night Prep',
      body: 'After each cleared wave, night falls for 1 minute: no spawns, +35% build speed. Press D or BEGIN DAY to start early - or wait for auto dawn.',
      highlight: 'begin-day-btn',
    },
    {
      minWave: 8,
      maxWave: 35,
      when: (gs) => gs.wave >= 8,
      title: 'Neutral Wildlife',
      body: 'Wild beasts roam from wave 8 - they attack whichever army is nearest. Slay them for TP, but over-hunting turns them <strong>feral</strong>. Dispatch a <strong>Hunt Pact</strong> courier message to ally with wildlife instead.',
      highlight: 'right-panel',
    },
    {
      minWave: 10,
      maxWave: 60,
      when: (gs) => !!gs.researchActive,
      title: 'Doctrines',
      body: 'After every tenth wave you take one of two <strong>doctrines</strong> for the rest of the siege. Open <strong>DOCTRINES</strong> to choose. The one you pass over is closed.',
      highlight: 'research-open',
    },
    {
      when: (gs) => gs.wweUnlocked,
      title: 'Champions’ Hall',
      body: 'The grand arena is yours - open <strong>CHAMPIONS’ HALL</strong>, build the hall on the field, then sign champions. They scale with waves and bring morale bombs and finishers.',
      highlight: 'champions-hall-open',
    },
    {
      when: (gs) => gs.crossoverUnlocked,
      title: 'Legion Operatives',
      body: 'Open <strong>FREE COMPANIES</strong> to browse factions, place barracks, and recruit operatives. One copy of each hero per field - combine tags (melee, ranged, support) for research perks.',
      highlight: 'companies-open',
    },
    {
      minWave: 20,
      when: (gs) =>
        (gs.crossoverOnField?.length ?? 0) > 0 ||
        (gs.wweOnField?.length ?? 0) > 0 ||
        gs.operativeSkills?.active,
      title: 'Operative Skill Trees',
      body: 'Recruiting operatives earns <strong>skill points</strong> each run - spend them on faction skill nodes (accuracy, damage, morale). Lifetime mastery from achievements raises your budget. Watch the <strong>SYN</strong> chip for unlocked nodes.',
      highlight: 'tab-ops',
    },
    {
      minWave: 22,
      when: (gs) => (gs.factionSynergies?.length ?? 0) > 0,
      title: 'Faction Synergies',
      body: 'Field operatives from matching factions to activate <strong>synergy bonuses</strong> - extra damage, accuracy, morale, and siege power. Too many factions at once triggers soup penalties; anchor with 2–4 core tags.',
      highlight: 'tab-ops',
    },
    {
      minWave: 20,
      when: (gs) => gs.livingPlanet?.active || (gs.territoryTier ?? 0) >= 2,
      title: 'Living Planet Biomes',
      body: 'Expanded territory unlocks <strong>forest, mountain, and corrupted</strong> bands. Biomes change cover, speed, and which enemies spawn where. Check the <strong>REALM</strong> chip as your borders grow.',
      highlight: 'tab-ops',
    },
    {
      minWave: 6,
      when: (gs) => gs.factionReputation?.active,
      title: 'Faction Reputation',
      body: 'Host realms track hostility from wave 6 - aggressive kills and raids raise evolution pressure. <strong>Truce</strong> couriers and quiet waves ease threats toward economic probes instead of military surges.',
      highlight: 'tab-ops',
    },
    {
      minWave: 25,
      maxWave: 40,
      title: 'Multi-Front Sieges',
      body: 'New flanks open every 25 waves - East, West, then South. Wave intel shows coordinated vs competing assaults. Split garrisons or lean on hunt mode and strikes per front.',
      highlight: 'tab-ops',
    },
    {
      minWave: 12,
      maxWave: 18,
      title: 'Dynamic Planet Events',
      body: 'Volcanic eruptions, ley storms, and ruin awakenings appear on the map. Respond during night prep - ignore them and both armies suffer; exploit them for TP and tempo.',
      highlight: 'tab-ops',
    },
    {
      minWave: 5,
      maxWave: 14,
      title: 'War Camps',
      body: "The enemy now raises <strong>war camps</strong> on the top edge at night. Each one strengthens the next wave. Select soldiers and click a camp to attack it, drop a strike on it, or send the spy's raid. Its garrison comes out to fight. A camp left standing digs in and sends raiders at your buildings.",
      highlight: 'tab-ops',
    },
    {
      minWave: 30,
      maxWave: 80,
      when: (gs) => gs.kingdomRaidsUnlocked || (gs.hamletCount ?? 0) > 0 || gs.hasResearchLab,
      title: 'Settlement Economy',
      body: 'Hamlets through Metropolises plus Merchant Guilds fuel your TP/round. Wall them in: raiders from a dug-in war camp go for the nearest one.',
      highlight: 'left-panel',
    },
    {
      minWave: 100,
      when: (gs) => gs.wave >= 100 || gs.rtsEra,
      title: 'Empire Ascendant',
      body: 'From wave 100 the hosts come heavier and enemy <strong>operatives</strong> grow with your own. Nothing is taken from you: your field, walls and veterans stand. Keep burning <strong>war camps</strong> before they dig in.',
      highlight: 'tab-ops',
    },
    {
      minWave: 6,
      maxWave: 20,
      when: (gs) => (gs.settlementRaids?.missions?.length ?? 0) > 0,
      title: 'Strike Raids',
      body: 'Every standing war camp is listed under <strong>Ops</strong>. Select two or more hunters and dispatch them: they march on the camp, and razing it pays loot on top of the bounty. A dug-in camp pays more.',
      highlight: 'tab-ops',
    },
    {
      minWave: 80,
      maxWave: 140,
      when: (gs) =>
        (gs.counterEvolution?.activeExpeditions?.length ?? 0) > 0 || !!gs.counterEvolution?.summary,
      title: 'Counter-Offensives',
      body: 'Launch expeditions from the right panel to debuff host factions temporarily. Pair them with spy disruption and strike raids on war camps.',
      highlight: 'right-panel',
    },
  ];

  function tutorialStepExpired(step, wave) {
    return step.maxWave != null && wave > step.maxWave;
  }

  function tutorialStepMatches(step, gs) {
    if (step.when && !step.when(gs)) return false;
    if (step.minWave != null && gs.wave < step.minWave) return false;
    if (step.maxWave != null && gs.wave > step.maxWave) return false;
    return true;
  }

  function pruneTutorialProgress(gs) {
    let changed = false;
    while (
      tutorialStep < TUTORIAL_STEPS.length &&
      tutorialStepExpired(TUTORIAL_STEPS[tutorialStep], gs.wave)
    ) {
      tutorialStep++;
      changed = true;
    }
    if (changed) saveTutorialProgress();
  }

  function resolveTutorialStep(gs) {
    pruneTutorialProgress(gs);
    for (let i = tutorialStep; i < TUTORIAL_STEPS.length; i++) {
      const step = TUTORIAL_STEPS[i];
      if (tutorialStepExpired(step, gs.wave)) continue;
      if (!tutorialStepMatches(step, gs)) continue;
      return { step, index: i };
    }
    return null;
  }

  function announce(text) {
    Settings?.announce?.(text);
  }

  function loadTutorialProgress() {
    try {
      const raw = localStorage.getItem(TUTORIAL_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        tutorialStep = data.step || 0;
        tutorialDismissed = !!data.dismissed;
      }
    } catch (_) {
      /* ignore */
    }
  }

  function saveTutorialProgress() {
    try {
      localStorage.setItem(
        TUTORIAL_KEY,
        JSON.stringify({ step: tutorialStep, dismissed: tutorialDismissed })
      );
    } catch (_) {
      /* ignore */
    }
  }

  // The log keeps more than it shows: the filter picks what the player reads.
  const LOG_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'alert', label: 'Alerts' },
    { id: 'supply', label: 'Supplies' },
    { id: 'event', label: 'Events' },
    { id: 'system', label: 'System' },
  ];
  let logFilter = 'all';

  function classifyMessage(text, source) {
    if (source === 'system') return 'system';
    if (/breach|has fallen|realm falls|line is broken|warlord|boss|wiped out/i.test(text)) {
      return 'alert';
    }
    if (/\bgold\b|\bTP\b|spoils|crate|upkeep|recruit|trained|built|forged|cost/i.test(text)) {
      return 'supply';
    }
    return 'event';
  }

  function onMessage(text, source = 'game') {
    if (!text) return;
    const wave = Game.isPlaying?.() ? Game.getState().wave : 0;
    const last = messageLog.slice(0, 8).find((m) => m.text === text && m.wave === wave);
    // The same line again in the same wave folds into one row with a count.
    if (last) {
      last.count = (last.count || 1) + 1;
      last.time = Date.now();
    } else {
      messageLog.unshift({
        text,
        source,
        kind: classifyMessage(text, source),
        time: Date.now(),
        wave,
        count: 1,
      });
      if (messageLog.length > MESSAGE_LOG_MAX) messageLog.length = MESSAGE_LOG_MAX;
    }
    renderMessageLog();
    announce(text);
  }

  function formatLogTime(ts) {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function setLogFilter(id) {
    if (!LOG_FILTERS.some((f) => f.id === id)) return;
    logFilter = id;
    renderMessageLog();
  }

  function renderMessageLog() {
    const list = document.getElementById('message-log-list');
    if (!list) return;
    const tabs = document.getElementById('message-log-filters');
    if (tabs) {
      tabs.innerHTML = LOG_FILTERS.map((f) => {
        const n =
          f.id === 'all' ? messageLog.length : messageLog.filter((m) => m.kind === f.id).length;
        return `<button type="button" class="msg-log-filter${f.id === logFilter ? ' on' : ''}" data-filter="${f.id}" aria-pressed="${f.id === logFilter}">${f.label} ${n}</button>`;
      }).join('');
    }
    const shown = messageLog.filter((m) => logFilter === 'all' || m.kind === logFilter);
    list.innerHTML =
      shown
        .slice(0, 60)
        .map(
          (m) => `
      <div class="msg-log-entry msg-log-${m.kind}">
        <span class="msg-log-wave">W${m.wave}</span>
        <span class="msg-log-time">${formatLogTime(m.time)}</span>
        <span class="msg-log-text">${escapeHtml(m.text)}${m.count > 1 ? ` <b class="msg-log-count">×${m.count}</b>` : ''}</span>
      </div>
    `
        )
        .join('') ||
      `<p class="msg-log-empty">${messageLog.length ? 'Nothing in this filter.' : 'No messages yet.'}</p>`;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function formatStars(u) {
    const parts = [];
    if (u.vetBronze)
      parts.push(
        `<span class="star-bronze" title="Bronze">${'★'.repeat(Math.min(9, u.vetBronze))}</span>`
      );
    if (u.vetSilver)
      parts.push(
        `<span class="star-silver" title="Silver">${'◆'.repeat(Math.min(3, u.vetSilver))}</span>`
      );
    if (u.vetGold)
      parts.push(
        `<span class="star-gold" title="Gold">${'♛'.repeat(Math.min(3, u.vetGold))}</span>`
      );
    if (u.vetTier) parts.push(`<span class="vet-tier">V${u.vetTier}</span>`);
    return parts.join(' ') || '<span class="star-none">-</span>';
  }

  function formatPerks(u) {
    const perks = u.perks || [];
    if (!perks.length) return '<span class="perk-none">None</span>';
    return perks
      .map((p) => {
        const name = (typeof PerkDefs !== 'undefined' && PerkDefs[p]?.name) || p;
        return `<span class="perk-chip">${escapeHtml(name)}</span>`;
      })
      .join('');
  }

  function formatPctMult(pct) {
    const s = (Math.round(pct) / 100).toFixed(2);
    return s.replace(/\.?0+$/, '') || '1';
  }

  function tenureBarFill(pct, capPct) {
    if (!pct || pct <= 100) return 0;
    return Math.min(100, Math.round(((pct - 100) / (capPct - 100)) * 100));
  }

  function formatTenureBar(s) {
    if (!s || s.tenure <= 0) return '';
    const hpCap = s.tenureCapPct || 215;
    const dmgCap = s.tenureDmgCapPct || 175;
    if (s.tenureHpPct && s.tenureDmgPct) {
      const hpFill = tenureBarFill(s.tenureHpPct, hpCap);
      const dmgFill = tenureBarFill(s.tenureDmgPct, dmgCap);
      return `<div class="tenure-meter dual">
        <span class="tenure-meter-label">Field tenure · ${s.tenure} wave${s.tenure > 1 ? 's' : ''}${s.spawnWave != null ? ` (since W${s.spawnWave})` : ''}</span>
        <div class="tenure-bar-row">
          <span class="tenure-bar-key">HP</span>
          <div class="tenure-bar-track"><div class="tenure-bar-fill hp" style="width:${hpFill}%"></div></div>
          <span class="tenure-bar-val">×${formatPctMult(s.tenureHpPct)}</span>
        </div>
        <div class="tenure-bar-row">
          <span class="tenure-bar-key">DMG</span>
          <div class="tenure-bar-track"><div class="tenure-bar-fill dmg" style="width:${dmgFill}%"></div></div>
          <span class="tenure-bar-val">×${formatPctMult(s.tenureDmgPct)}</span>
        </div>
        <span class="tenure-meter-note">Caps at ×${formatPctMult(hpCap)} HP · ×${formatPctMult(dmgCap)} DMG</span>
      </div>`;
    }
    const bonus = s.tenureCombatBonus || Math.round(Math.min(10, s.tenure * 0.6));
    const fill = Math.min(100, s.tenure * 10);
    return `<div class="tenure-meter">
      <span class="tenure-meter-label">Field tenure · ${s.tenure} wave${s.tenure > 1 ? 's' : ''}${s.spawnWave != null ? ` (since W${s.spawnWave})` : ''}</span>
      <div class="tenure-bar-track"><div class="tenure-bar-fill tenure-soft" style="width:${fill}%"></div></div>
      <span class="tenure-meter-note">+${bonus}% combat pace offset vs wave pressure</span>
    </div>`;
  }

  function formatScaling(u) {
    const s = u.scaling;
    if (!s) return '';
    if (s.kind === 'doomslayer') {
      return `<div class="unit-info-scaling">
        <span class="scaling-title">Scaling</span>
        <span class="scaling-chip doom">Hellwalker - fixed blade; heals 50% missing HP every 2 waves</span>
      </div>`;
    }
    if (s.kind === 'ip') {
      const tenureLine =
        s.tenure > 0
          ? `<span class="scaling-chip tenure">Tenure ${s.tenure}w · HP ×${formatPctMult(s.tenureHpPct)} · DMG ×${formatPctMult(s.tenureDmgPct)}</span>`
          : `<span class="scaling-chip tenure-dim">New deploy (W${s.spawnWave ?? '?'}) - tenure bonus grows each survived wave</span>`;
      return `<div class="unit-info-scaling">
        <span class="scaling-title">Tenure &amp; Wave Scaling</span>
        <span class="scaling-chip wave">Wave HP ×${formatPctMult(s.waveHpPct)} · DMG ×${formatPctMult(s.waveDmgPct)}</span>
        ${tenureLine}
        ${formatTenureBar(s)}
        <span class="scaling-chip combined">Effective ${s.hpPct}% HP · ${s.dmgPct}% DMG</span>
        <span class="scaling-chip tenure-dim">Evolved operatives auto-scale with wave + tenure each dawn.</span>
      </div>`;
    }
    if (s.kind === 'vanilla') {
      const warn = s.combatPct < 85 ? ' warn' : '';
      const tenure =
        s.tenure > 0
          ? `<span class="scaling-chip tenure">Field ${s.tenure} wave${s.tenure > 1 ? 's' : ''}${s.tenureCombatBonus ? ` (+${s.tenureCombatBonus}% eff.)` : ''}</span>`
          : '<span class="scaling-chip tenure-dim">Fresh deploy - tenure softens obsolete pressure over time</span>';
      const vet = s.vetOffsetPct
        ? `<span class="scaling-chip vet">Vet −${s.vetOffsetPct}% pressure</span>`
        : '';
      return `<div class="unit-info-scaling">
        <span class="scaling-title">Tenure &amp; Combat Pace</span>
        <span class="scaling-chip combat${warn}">Combat ${s.combatPct}% vs wave</span>
        ${tenure}${vet}
        ${formatTenureBar(s)}
        <span class="scaling-chip tenure-dim">Promote with TP (Veteran Doctrine) to restore full combat %.</span>
      </div>`;
    }
    if (s.kind === 'specialist') {
      const rankPct =
        s.rankProgressPct ??
        (s.maxRankTier > 0 ? Math.round((s.rankTier / s.maxRankTier) * 100) : 0);
      const lateHint =
        s.lateAbilityName && !s.lateAbilityUnlocked
          ? `<span class="scaling-chip tenure-dim">${s.lateAbilityTier || 3} gold stars unlocks ${escapeHtml(s.lateAbilityName)}</span>`
          : s.lateAbilityUnlocked
            ? `<span class="scaling-chip specialist-active">✦ ${escapeHtml(s.lateAbilityName)} active</span>`
            : '';
      return `<div class="unit-info-scaling">
        <span class="scaling-title">Specialist Rank &amp; Tenure</span>
        <span class="scaling-chip tenure">${escapeHtml(s.rankLabel || 'Unranked')} · V${s.rankTier || 0}/${s.maxRankTier || 6}</span>
        <div class="tenure-meter">
          <span class="tenure-meter-label">Rank progress to V${s.maxRankTier || 6}</span>
          <div class="tenure-bar-track"><div class="tenure-bar-fill specialist" style="width:${rankPct}%"></div></div>
        </div>
        ${s.tenureNote ? `<span class="scaling-chip tenure">${escapeHtml(s.tenureNote)}</span>` : '<span class="scaling-chip tenure-dim">Fresh deploy - work each wave to earn ranks.</span>'}
        <span class="scaling-chip tenure-dim">Heal, build, or dispatch once per wave - or promote with TP after Veteran Doctrine.</span>
        ${lateHint}
      </div>`;
    }
    return '';
  }

  function formatLateAbility(u) {
    const a = u.lateAbility;
    if (!a) return '';
    const needStars = a.unlockGoldStars || a.unlockTier || 3;
    const header = `<span class="scaling-title">Extra Ability (${needStars} gold stars)</span>`;
    if (a.unlocked) {
      return `<div class="unit-info-ability unlocked">
        ${header}
        <span class="ability-chip unlocked active" title="${escapeHtml(a.desc)}">✦ ${escapeHtml(a.name)} - ACTIVE</span>
        <span class="ability-desc">${escapeHtml(a.desc)}</span>
        <span class="scaling-chip tenure-dim">Unlocked at ${escapeHtml(a.unlockRank || `${needStars} gold stars`)}</span>
      </div>`;
    }
    const earned = a.goldStarsEarned || 0;
    const need =
      a.rankNeeded === 1 ? '1 gold star to unlock' : `${a.rankNeeded} gold stars to unlock`;
    const prog = needStars > 0 ? Math.min(100, Math.round((earned / needStars) * 100)) : 0;
    const promoteHint = u.canVetUpgrade
      ? ' - eligible for TP promotion now'
      : ' - work each wave (gold-star credit) or earn gold stars in battle';
    return `<div class="unit-info-ability locked">
      ${header}
      <span class="ability-chip locked">◇ ${escapeHtml(a.name)} · ${needStars} gold stars</span>
      <div class="tenure-meter">
        <span class="tenure-meter-label">♛${earned} → ♛${needStars} · ${need}</span>
        <div class="tenure-bar-track"><div class="tenure-bar-fill ability" style="width:${prog}%"></div></div>
      </div>
      <span class="ability-desc">${escapeHtml(a.desc)}</span>
      <span class="scaling-chip tenure-dim">${escapeHtml(promoteHint.trim())}</span>
    </div>`;
  }

  function updateUnitPanel(gs) {
    const panel = document.getElementById('unit-info-panel');
    if (!panel) return;
    if (!Game.isPlaying?.() || gs.state !== 'playing') {
      panel.classList.remove('visible');
      return;
    }
    const info = Game.getSelectedUnitsInfo?.() || [];
    if (!info.length) {
      panel.classList.remove('visible');
      panel.setAttribute('aria-hidden', 'true');
      lastUnitPanelKey = '';
      lastUnitPanelStructure = '';
      return;
    }
    panel.classList.add('visible');
    panel.setAttribute('aria-hidden', 'false');
    const multi = info.length > 1;
    const body = document.getElementById('unit-info-body');
    if (!body) return;

    // Include vet stars / promote eligibility so rank-ups refresh the panel while selected.
    const structureKey = multi
      ? `m:${info.length}:${info.filter((x) => x.holding).length}:${gs.selectionFormationLabel || 'Box'}`
      : `s:${info[0].id}:${info[0].holding ? 1 : 0}:${info[0].vetBronze || 0}:${info[0].vetSilver || 0}:${info[0].vetGold || 0}:${info[0].vetTier || 0}:${info[0].canVetUpgrade ? 1 : 0}:${info[0].vetUpgradeEligible ? 1 : 0}:${info[0].canPromote ? 1 : 0}:${info[0].honorName || ''}:${info[0].kills || 0}:${info[0].wavesSurvived || 0}`;

    if (!multi) {
      const u = info[0];
      const barKey = `${u.id}:${Math.floor(u.hp)}:${Math.floor(u.morale ?? 0)}:${u.damage || 0}`;
      if (structureKey === lastUnitPanelStructure) {
        if (barKey === lastUnitPanelKey) return;
        const hpFill = body.querySelector('.unit-bar-fill.hp');
        if (hpFill) {
          const hpPct = Math.round((u.hp / u.maxHp) * 100);
          const moralePct = u.maxMorale > 0 ? Math.round((u.morale / u.maxMorale) * 100) : 0;
          hpFill.style.width = `${hpPct}%`;
          const moraleFill = body.querySelector('.unit-bar-fill.morale');
          if (moraleFill) moraleFill.style.width = `${moralePct}%`;
          const barLabels = body.querySelectorAll('.unit-info-bars .unit-bar > span:last-child');
          if (barLabels[0]) barLabels[0].textContent = `${Math.ceil(u.hp)}/${u.maxHp}`;
          if (barLabels[1] && u.maxMorale > 0) barLabels[1].textContent = `${Math.ceil(u.morale)}`;
          // Keep combat chips in sync when damage rises from star bumps.
          const dmgChip = body.querySelector('.unit-info-combat .combat-chip');
          if (dmgChip && dmgChip.textContent.startsWith('DMG')) {
            dmgChip.textContent = `DMG ${u.damage == null ? '-' : Math.round(u.damage)}`;
          }
          lastUnitPanelKey = barKey;
          return;
        }
      }
      lastUnitPanelKey = barKey;
    } else if (structureKey === lastUnitPanelStructure) {
      return;
    }

    lastUnitPanelStructure = structureKey;

    if (multi) {
      const avgHp = Math.round(
        info.reduce((s, u) => s + (u.hp / Math.max(1, u.maxHp)) * 100, 0) / info.length
      );
      const totalDmg = info.reduce((s, u) => s + (u.damage || 0), 0);
      const wounded = info.filter((u) => u.hp / u.maxHp < 0.35).length;
      body.innerHTML = `
        <div class="unit-info-head"><span class="unit-info-name">${info.length} units selected</span></div>
        <div class="unit-info-combat multi">
          <span class="combat-chip">AVG HP ${avgHp}%</span>
          <span class="combat-chip">Σ DMG ${Math.round(totalDmg)}</span>
          ${wounded ? `<span class="combat-chip warn">${wounded} wounded</span>` : ''}
        </div>
        <div class="unit-info-stance"><strong>${info.filter((x) => x.holding).length ? `HOLD ${info.filter((x) => x.holding).length}` : 'HUNT'}</strong> ${info.filter((x) => x.holding).length} holding, ${info.length - info.filter((x) => x.holding).length} hunting · ${escapeHtml(Game.getState?.()?.selectionFormationLabel || 'Box')} formation</div>
        <div class="unit-info-chips">${info
          .slice(0, 8)
          .map((u) => `<span class="unit-chip">${escapeHtml(u.displayName)}</span>`)
          .join(
            ''
          )}${info.length > 8 ? `<span class="unit-chip">+${info.length - 8}</span>` : ''}</div>
        <div class="unit-info-actions formation-quick-row">
          <button class="unit-quick-btn" data-action="form-line" title="Line (Alt+1)">Line</button>
          <button class="unit-quick-btn" data-action="form-column" title="Column (Alt+2)">Col</button>
          <button class="unit-quick-btn" data-action="form-wedge" title="Wedge (Alt+3)">Wedge</button>
          <button class="unit-quick-btn" data-action="form-box" title="Box (Alt+4)">Box</button>
          <button class="unit-quick-btn" data-action="form-spread" title="Spread (Alt+5)">Spread</button>
        </div>
        <div class="unit-info-actions">
          <button class="unit-quick-btn" data-action="form-reform" title="Reform in place (G)">Reform</button>
          <button class="unit-quick-btn" data-action="hunt-on" title="Hunt from their posts again (H)">Hunt</button>
          <button class="unit-quick-btn" data-action="hunt-off" title="Hold here: stay put, fight only what comes in reach (Shift+H)">Hold here</button>
          <button class="unit-quick-btn" data-action="focus" title="Center camera">Focus</button>
          <button class="unit-quick-btn" data-action="deselect" title="Clear selection">Deselect</button>
        </div>
      `;
    } else {
      const u = info[0];
      const hpPct = Math.round((u.hp / u.maxHp) * 100);
      const moralePct = u.maxMorale > 0 ? Math.round((u.morale / u.maxMorale) * 100) : 0;
      const stance = !u.canHold
        ? ''
        : u.holding
          ? 'Holding: stays put, fights what comes in reach'
          : 'Hunting: fights from his post and walks back';
      const extra = [
        formatScaling(u),
        formatLateAbility(u),
        u.counterNote
          ? `<div class="unit-info-row counter-row">${escapeHtml(u.counterNote)}</div>`
          : '',
        u.roster
          ? `<div class="unit-info-row roster-row">${escapeHtml(u.roster.trait)}</div><div class="unit-info-row roster-weak">Weakness: ${escapeHtml(u.roster.weak)}</div>`
          : '',
        u.line
          ? `<div class="unit-info-row roster-row">${escapeHtml(u.line.job)}</div>${u.line.beats ? `<div class="unit-info-row roster-row">Strong against: ${escapeHtml(u.line.beats)}</div>` : ''}${u.line.stars ? `<div class="unit-info-row roster-row">${escapeHtml(u.line.stars)}</div>` : ''}`
          : '',
        u.formation
          ? `<div class="unit-info-row roster-row">${escapeHtml(u.formation.label)} formation: ${escapeHtml(u.formation.desc)}</div>`
          : '',
        formatTraits(u),
        `<div class="unit-info-row perks-row"><span>Perks</span> ${formatPerks(u)}</div>`,
        u.scaling?.kind === 'vanilla' && u.obsoletePct != null && u.obsoletePct < 90
          ? `<div class="unit-info-status obsolete-hint">${escapeHtml(
              u.obsoletePct < 85
                ? 'Below wave pace: promote with TP or deploy evolved operatives.'
                : `Combat ${u.obsoletePct}%: promote to close the gap.`
            )}</div>`
          : '',
        u.scaling?.kind === 'specialist' && u.lateAbility && !u.lateAbility.unlocked
          ? (() => {
              const need = u.lateAbility.unlockGoldStars || u.lateAbility.unlockTier || 3;
              const earned = u.lateAbility.goldStarsEarned || 0;
              const hint = u.canVetUpgrade
                ? `Promote now (${u.vetUpgradeCost} TP). ${u.lateAbility.name} unlocks at ${need} gold stars.`
                : `Earn ${need} gold stars to unlock ${u.lateAbility.name} (${earned}/${need}).`;
              return `<div class="unit-info-status specialist-hint">${escapeHtml(hint)}</div>`;
            })()
          : '',
        u.ascensionLabel
          ? `<div class="unit-info-status ascension-badge">${escapeHtml(u.ascensionLabel)}${u.ascensionWeapon ? ` · ${escapeHtml(u.ascensionWeapon)}` : ''}</div>`
          : '',
        u.ancestralWeapon
          ? '<div class="unit-info-status ancestral-badge">Ancestral Arms</div>'
          : '',
        u.wizardKing ? '<div class="unit-info-status wizard-king-badge">Wizard-King</div>' : '',
        u.honorLegion
          ? `<div class="unit-info-status honor-legion-badge">Honor Legion${u.honorMeleeOnly ? ' · sword & shield' : ''}</div>`
          : '',
        u.crownLegend
          ? `<div class="unit-info-status crown-legend-badge">Legend: ${escapeHtml(u.crownLegend)}</div>`
          : '',
      ].join('');
      body.innerHTML = `
        <div class="unit-info-head">
          <canvas class="unit-info-icon" data-sprite="${u.spriteType}" width="32" height="32"></canvas>
          <div>
            <div class="unit-info-name">${escapeHtml(u.displayName)}${u.honorName ? ' <span class="honor-badge">Honor</span>' : ''}</div>
            <div class="unit-info-role">${escapeHtml(u.roster?.role || u.roleLabel || u.type)}</div>
          </div>
        </div>
        <div class="unit-info-facts">
          <div class="unit-fact"><span>Rank</span><strong>${escapeHtml(rankName(u))}</strong> <span class="unit-info-stars" aria-hidden="true">${formatStars(u)}</span></div>
          <div class="unit-fact"><span>Kills</span><strong>${u.kills || 0}</strong> <em>${u.wavesSurvived || 0} wave${u.wavesSurvived === 1 ? '' : 's'} served</em></div>
        </div>
        <div class="unit-info-bars">
          <div class="unit-bar"><span>Health</span><div class="unit-bar-track"><div class="unit-bar-fill hp" style="width:${hpPct}%"></div></div><span>${Math.ceil(u.hp)}/${u.maxHp}</span></div>
          ${u.maxMorale > 0 ? `<div class="unit-bar"><span>Morale</span><div class="unit-bar-track"><div class="unit-bar-fill morale" style="width:${moralePct}%"></div></div><span>${Math.ceil(u.morale)}</span></div>` : ''}
        </div>
        ${stance ? `<div class="unit-info-stance ${u.holding ? 'holding' : 'hunting'}"><strong>${u.holding ? 'HOLD' : 'HUNT'}</strong> ${escapeHtml(stance.replace(/^[A-Za-z]+: /, ''))}</div>` : ''}
        ${u.status ? `<div class="unit-info-status">${escapeHtml(u.status)}</div>` : ''}
        <div class="unit-info-combat">
          <span class="combat-chip" title="Damage per hit">DMG ${u.damage == null ? '-' : Math.round(u.damage)}</span>
          <span class="combat-chip" title="Attack range">${(u.combatType || '') === 'ranged' || (u.range || 0) > (u.meleeRange || 0) + 2 ? 'RNG' : 'MEL'} ${u.range ?? u.meleeRange ?? '-'}</span>
          <span class="combat-chip" title="Accuracy">ACC ${u.accuracy ?? '-'}%</span>
          <span class="combat-chip" title="Move speed">SPD ${u.speed ?? '-'}</span>
        </div>
        <div class="unit-info-actions">
          ${u.canHold ? `<button class="unit-quick-btn" data-action="hunt-toggle" title="${u.holding ? 'Release the hold: hunt from this post again (H)' : 'Stay put and fight only what comes in reach (Shift+H). Shift+click the map to move and hold.'}">${u.holding ? 'Release hold' : 'Hold here'}</button>` : ''}
          <button class="unit-quick-btn" data-action="focus" title="Center camera">Focus</button>
          <button class="unit-quick-btn" data-action="deselect" title="Clear selection">Deselect</button>
          ${(u.honourOffer?.options || [])
            .map(
              (h) =>
                `<button class="unit-quick-btn ascension-btn" data-action="honour-${h.id}" ${h.enabled ? '' : 'disabled aria-disabled="true"'} title="${escapeHtml(h.enabled ? h.desc : `${h.desc} ${h.reason}`)}">Honour: ${escapeHtml(h.label)}</button>`
            )
            .join('')}
          ${u.honourOffer?.options?.[0]?.reason ? `<div class="unit-info-status">Honour waiting: ${escapeHtml(u.honourOffer.options[0].reason)}</div>` : ''}
          ${
            u.echoOffer
              ? `<button class="unit-quick-btn echo-btn" data-action="recruit-echo" title="${escapeHtml(u.echoOffer.label)}">Echo: ${escapeHtml(u.echoOffer.short)} (${u.echoOffer.cost} LP)</button>`
              : ''
          }
          ${
            u.canVetUpgrade
              ? `<button class="unit-quick-btn vet-upgrade-btn" data-action="vet-upgrade" title="Spend TP to promote (U)">Promote (${u.vetUpgradeCost} TP)</button>`
              : u.vetUpgradeEligible
                ? `<button class="unit-quick-btn vet-upgrade-btn locked" data-action="vet-upgrade" title="Research Veteran Doctrine (wave 12+) to spend TP">Promote: needs Veteran Doctrine</button>`
                : ''
          }
          ${u.canPromote ? '<button class="unit-quick-btn" data-action="promote" title="Promote to General">General</button>' : ''}
        </div>
        <details class="unit-info-more"${unitMoreOpen ? ' open' : ''}><summary>Service record and traits</summary>${extra}</details>
      `;
      body.querySelector('.unit-info-more')?.addEventListener('toggle', (e) => {
        unitMoreOpen = e.currentTarget.open;
        keepCardClear();
      });
      const icon = body.querySelector('.unit-info-icon');
      if (icon && SpriteGen?.UNIT_STYLE?.[u.spriteType]) {
        SpriteGen.drawIcon(icon.getContext('2d'), u.spriteType);
      }
    }
    bindUnitQuickActions();
    keepCardClear();
  }

  /** Earned traits with their deed, gain and price, then what the next rank opens. */
  function formatTraits(u) {
    const v = u.vet;
    if (!v) return '';
    const rows = v.traits.map(
      (t) =>
        `<div class="unit-info-row trait-row" title="${escapeHtml(t.measure)}"><strong>${escapeHtml(t.name)}</strong> ${escapeHtml(t.deed)}: ${escapeHtml(t.gain)}, ${escapeHtml(t.cost)} <button class="unit-quick-btn trait-forget-btn" data-trait="${escapeHtml(t.id)}" title="Give up this trait for good to free the slot for the next deed">Give up</button></div>`
    );
    const free = v.slots - v.traits.length;
    let slots = `Trait slots ${v.traits.length}/${v.slots}`;
    if (free > 0) slots += ', open for the next deed';
    if (v.nextSlotTier) slots += `. Rank ${v.nextSlotTier} opens another`;
    const hall = u.onHallRoll
      ? `<div class="unit-info-row trait-row">On the Hall of Veterans roll${u.timesRaised ? `, raised ${u.timesRaised} time${u.timesRaised === 1 ? '' : 's'} (-10% health each)` : ''}</div>`
      : '';
    return `${rows.join('')}<div class="unit-info-row trait-slots">${escapeHtml(slots)}.</div>${hall}`;
  }

  let hallRollKey = '';
  /** The Hall roll in the Halls pane: every top-rank name, and a Raise button for the fallen. */
  function updateHallRoll(gs) {
    const box = document.getElementById('hall-roll');
    if (!box) return;
    const roll = gs.hallRoll || [];
    const key = JSON.stringify(roll);
    if (key === hallRollKey) return;
    hallRollKey = key;
    box.innerHTML = roll.length
      ? roll
          .map((e) => {
            const traits = e.traits.length ? escapeHtml(e.traits.join(', ')) : 'no traits';
            if (!e.fallen)
              return `<div class="hall-row"><strong>${escapeHtml(e.name)}</strong> on the field. ${traits}</div>`;
            const why = e.block ? ` title="${escapeHtml(e.block)}"` : '';
            return `<div class="hall-row fallen"><strong>${escapeHtml(e.name)}</strong> fell on wave ${e.fellWave}. ${traits}<button class="unit-quick-btn hall-raise-btn${e.block ? ' locked' : ''}" data-hall-id="${e.id}"${why}>Raise (${e.cost} TP)${e.block ? `: ${escapeHtml(e.block)}` : ''}</button></div>`;
          })
          .join('')
      : '<p class="panel-hint">No names yet. A veteran is written here on reaching rank 6.</p>';
    box.querySelectorAll('.hall-raise-btn').forEach((btn) => {
      btn.onclick = () => Game.raiseVeteran?.(Number(btn.dataset.hallId));
    });
  }

  /** "Bronze 2", "Silver 1", "Gold 3" or "Recruit": the rank in words. */
  function rankName(u) {
    const tier = u.vetTier ? ` · Veteran ${u.vetTier}` : '';
    if (u.vetGold) return `Gold ${u.vetGold}${tier}`;
    if (u.vetSilver) return `Silver ${u.vetSilver}${tier}`;
    if (u.vetBronze) return `Bronze ${u.vetBronze}${tier}`;
    return `Recruit${tier}`;
  }

  /**
   * The selection card never covers the message banner (where the introduction lines
   * appear) or the tutorial card: if its box meets theirs it is lifted above them.
   */
  function keepCardClear() {
    const panel = document.getElementById('unit-info-panel');
    if (!panel || !panel.classList.contains('visible')) return;
    panel.style.bottom = '';
    const card = panel.getBoundingClientRect();
    let lift = 0;
    for (const id of ['message-box', 'tutorial-callout']) {
      const other = document.getElementById(id);
      if (!other) continue;
      const shown = other.classList.contains('show') || other.classList.contains('visible');
      if (!shown) continue;
      const r = other.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const meets =
        card.left < r.right && card.right > r.left && card.top < r.bottom && card.bottom > r.top;
      if (meets) lift = Math.max(lift, card.bottom - r.top + 8);
    }
    if (lift > 0) {
      const base = parseFloat(getComputedStyle(panel).bottom) || 0;
      panel.style.bottom = `${Math.round(base + lift)}px`;
    }
  }

  function bindUnitQuickActions() {
    document.querySelectorAll('.unit-quick-btn').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const action = btn.dataset.action;
        AudioEngine?.SFX?.click?.();
        if (action === 'focus') Game.focusSelection?.();
        else if (action === 'deselect') Game.clearSelection?.();
        else if (action === 'hunt-toggle') Game.toggleSelectedHunt?.();
        else if (action === 'hunt-on') Game.setSelectedHunt?.(true);
        else if (action === 'hunt-off') Game.setSelectedHunt?.(false);
        else if (action === 'promote') Game.creativePromoteSelectedGeneral?.();
        else if (action === 'vet-upgrade') Game.upgradeSelectedVeteran?.();
        else if (action?.startsWith('honour-')) Game.ascendSelectedUnit?.(action.slice(7));
        else if (btn.dataset.trait) Game.forgetSelectedTrait?.(btn.dataset.trait);
        else if (action === 'recruit-echo') Game.recruitSelectedEcho?.();
        else if (action?.startsWith('form-')) {
          const map = {
            'form-line': 'line',
            'form-column': 'column',
            'form-wedge': 'wedge',
            'form-box': 'box',
            'form-spread': 'spread',
            'form-reform': null,
          };
          if (action === 'form-reform') Game.reformSelectionFormation?.();
          else if (map[action]) {
            Game.setSelectionFormation?.(map[action]);
            Game.reformSelectionFormation?.(map[action]);
          }
        }
        UI.updateHUD(true);
      };
    });
  }

  function hasActiveOrder(gs) {
    return !!(
      gs.selectedDeploy ||
      gs.selectedBuild ||
      gs.selectedAbility ||
      gs.selectedDemolish ||
      gs.selectedMoveBuilding ||
      gs.selectedRotateWall
    );
  }

  function bindHintBarActions() {
    document.getElementById('hint-cancel-btn')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      Game.clearPlacementMode?.();
      UI.updateHUD(true);
    });
    document.getElementById('hint-log-btn')?.addEventListener('click', toggleMessageLog);
  }

  function updateHintBar(gs) {
    const bar = document.getElementById('hint-bar');
    if (!bar || gs.creativeMode) return;
    if (Settings?.get('showHintBar') === false) return;
    let hint = '';
    if (gs.paused) hint = 'PAUSED - Space or Resume to continue · Esc for pause menu';
    else if (gs.selectedDeploy)
      hint = `Deploy ${getPlayerUnitDef(gs.selectedDeploy)?.name || gs.selectedDeploy} - click map · Shift+click place more · Esc/Cancel`;
    else if (gs.selectedBuild === 'wall')
      hint = `Build Wall (facing ${gs.pendingWallFacing || 'north'}) - R rotate · click map · Esc/Cancel`;
    else if (gs.selectedBuild)
      hint = `Build ${BuildDefs[gs.selectedBuild]?.name || gs.selectedBuild} - click map · Esc/Cancel`;
    else if (gs.selectedAbility)
      hint = `Strike: ${Abilities[gs.selectedAbility]?.name || gs.selectedAbility} - click target · Esc/Cancel`;
    else if (gs.selectedDemolish)
      hint = 'Demolish - click your structure (up to 50% TP back, less if damaged) · Esc/Cancel';
    else if (gs.selectedMoveBuilding)
      hint = gs.moveBuildingType
        ? `Move ${BuildDefs[gs.moveBuildingType]?.name || 'structure'} - click destination · Esc/Cancel`
        : 'Move building - click structure, then destination (free) · Esc/Cancel';
    else if (gs.selectedRotateWall)
      hint = 'Rotate wall - click a wall to turn 90° (free) · Esc/Cancel';
    else if (gs.timeOfDay === 'night') {
      const tip = gs.feedback?.nightTips?.[0]?.text;
      hint = tip
        ? `Night (${gs.nightSecondsLeft ?? 60}s) - ${tip} · D begins day`
        : `Night prep (${gs.nightSecondsLeft ?? 60}s) - D or BEGIN DAY · builders +35% · Shift+drag select`;
    } else if ((gs.territoryTier ?? 0) > 0)
      hint =
        'Drag empty map to box-select · Shift+drag · G reform · F focus · Tab next soldier · Space pause';
    else
      hint =
        'Drag empty map to select · Shift+drag · G formation · Click an enemy to attack · Right-click deselect · Tab next soldier · ? keys';

    if (gs.story?.branchLabel) {
      hint = `${gs.story.branchLabel}${gs.story.summary ? ` - ${gs.story.summary}` : ''} · ${hint}`;
    } else if (gs.online?.statusLine) {
      hint = `${escapeHtml(gs.online.statusLine)} · ${hint}`;
    }

    const showCancel = hasActiveOrder(gs);
    const key = `${hint}|${showCancel}|${gs.wave || 0}`;
    if (key === lastHintKey) return;
    lastHintKey = key;
    const cancelBtn = showCancel
      ? '<button id="hint-cancel-btn" class="hint-cancel-btn" type="button" title="Cancel order (Esc)">Cancel</button>'
      : '';
    bar.innerHTML = `<span class="hint-text">${hint}</span>${cancelBtn}<button id="hint-log-btn" class="hint-log-btn" title="Message history (Shift+Tab)" aria-label="Open message log">Log</button>`;
    bindHintBarActions();
  }

  function toggleMessageLog() {
    const panel = document.getElementById('message-log-panel');
    if (!panel) return;
    const open = panel.classList.toggle('open');
    if (open) renderMessageLog();
    AudioEngine?.SFX?.click?.();
  }

  let pauseSlotsDrawn = false;

  function updatePauseMenu(gs) {
    const screen = document.getElementById('pause-screen');
    if (!screen) return;
    const shouldShow = gs.state === 'playing' && gs.paused && pauseOpen && !pauseOverlayHidden;
    screen.classList.toggle('active', shouldShow);
    if (!shouldShow) {
      pauseSlotsDrawn = false;
      return;
    }

    // Drawn once per opening: redrawing every tick drops the focus from a slot button.
    if (!pauseSlotsDrawn && typeof SaveManager !== 'undefined') {
      SaveManager.renderPauseSlots();
      pauseSlotsDrawn = true;
    }

    const stats = document.getElementById('pause-stats');
    if (stats) {
      const fb = gs.feedback || {};
      const last = fb.lastSummary;
      const losses = gs.playerDeaths ?? gs.misses ?? 0;
      const sl = gs.siegeLoop || {};
      stats.innerHTML = `
        <div class="pause-stat"><span>Wave</span><strong>${gs.wave}</strong></div>
        <div class="pause-stat"><span>Phase</span><strong>${gs.timeOfDay === 'night' ? 'Night' : 'Day'}</strong></div>
        <div class="pause-stat"><span>TP</span><strong>${Math.floor(gs.tactical)}</strong></div>
        <div class="pause-stat"><span>Army</span><strong>${gs.army}</strong></div>
        <div class="pause-stat"><span>Breaches</span><strong>${sl.breaches ?? 0}/${sl.breachLimit ?? 10}</strong></div>
        <div class="pause-stat"><span>Kills</span><strong>${gs.kills ?? 0}</strong></div>
        <div class="pause-stat"><span>Lost</span><strong>${losses}</strong></div>
        <div class="pause-stat"><span>Speed</span><strong>${gs.gameSpeed ?? 1}×</strong></div>
        <div class="pause-stat wide"><span>Difficulty</span><strong>${escapeHtml(gs.difficultyLabel ?? 'Normal')} ${gs.difficultyPercent}%${gs.gameMode ? ` · ${escapeHtml(gs.gameMode.challengeLabel || gs.gameMode.modeId)}${gs.gameMode.ironman ? ' · Ironman' : ''}` : ''}</strong></div>
        ${
          last
            ? `<div class="pause-stat wide"><span>Last wave</span><strong>Wave ${last.wave}: +${last.tp} TP, ${last.kills} kills, ${last.deaths} lost</strong></div>`
            : ''
        }
      `;
    }
    const tipsEl = document.getElementById('pause-scaling-tips');
    if (tipsEl) tipsEl.closest('details').hidden = !gs.scalingTips?.length;
    if (tipsEl && gs.scalingTips?.length) {
      tipsEl.innerHTML = `<ul>${gs.scalingTips.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`;
    }
    const shortcutsEl = document.getElementById('pause-shortcuts');
    if (shortcutsEl) {
      shortcutsEl.innerHTML = `
        <div class="pause-shortcuts-items">
          ${pauseShortcuts()
            .map(
              (s) => `
            <div class="pause-shortcut">
              <kbd>${escapeHtml(s.keys)}</kbd><span>${escapeHtml(s.label)}</span>
            </div>
          `
            )
            .join('')}
        </div>`;
    }
    const qsBtn = document.getElementById('pause-quicksave');
    const qlBtn = document.getElementById('pause-quickload');
    const rwBtn = document.getElementById('pause-restart-wave');
    const iron =
      gs.gameMode?.ironman || gs.gameMode?.modeId === 'daily' || gs.gameMode?.modeId === 'weekly';
    if (qsBtn) qsBtn.disabled = iron;
    if (qlBtn) qlBtn.disabled = iron;
    if (rwBtn) rwBtn.disabled = !!gs.gameMode?.ironman;
    const qsPanel = document.getElementById('pause-quicksave-panel');
    if (qsPanel && typeof SaveThumbnail !== 'undefined') {
      SaveThumbnail.renderQuickSavePanel(qsPanel, Game.getQuickSaveMeta?.());
    }

    const handoffBtn = document.getElementById('pause-coop-handoff');
    const onlinePanel = document.getElementById('pause-online-panel');
    const isCoop =
      gs.online?.type === 'coop' ||
      gs.gameMode?.onlineCoop ||
      gs.gameMode?.displayModeId === 'async_coop';
    if (handoffBtn) {
      handoffBtn.hidden = !isCoop;
      handoffBtn.disabled = isCoop && gs.online && !gs.online.myTurn;
    }
    if (onlinePanel) {
      if (gs.online?.statusLine) {
        onlinePanel.hidden = false;
        onlinePanel.innerHTML = `<div class="pause-online-title">Online</div><p>${escapeHtml(gs.online.statusLine)}</p>`;
      } else {
        onlinePanel.hidden = true;
        onlinePanel.innerHTML = '';
      }
    }
  }

  function openPauseMenu() {
    if (!Game.isPlaying?.()) return;
    const gs = Game.getState();
    if (!gs.paused) Game.setPaused?.(true);
    pauseOpen = true;
    pauseOverlayHidden = false;
    updatePauseMenu(gs);
    announce('Game paused. Pause menu open.');
  }

  function suppressPauseForOverlay() {
    pauseOverlayHidden = true;
    document.getElementById('pause-screen')?.classList.remove('active');
  }

  function closePauseMenu(resume = false) {
    pauseOpen = false;
    pauseOverlayHidden = false;
    document.getElementById('pause-screen')?.classList.remove('active');
    if (resume) Game.setPaused?.(false);
  }

  function resetTutorial() {
    tutorialDismissed = false;
    tutorialStep = 0;
    tutorialDisplayIndex = -1;
    saveTutorialProgress();
  }

  function bindPauseMenu() {
    document.getElementById('pause-resume')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      closePauseMenu(true);
    });
    document.getElementById('pause-quicksave')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      if (Game.quickSave?.()) onMessage('Quick save stored.', 'system');
    });
    document.getElementById('pause-quickload')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      if (Game.quickLoad?.()) closePauseMenu(false);
    });
    document.getElementById('pause-restart-wave')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      Game.restartCurrentWave?.();
      UI.updateHUD(true);
    });
    document.getElementById('pause-skip-intro')?.addEventListener('click', (e) => {
      AudioEngine?.SFX?.click?.();
      if (typeof SiegeLoop !== 'undefined') SiegeLoop.skipIntroduction();
      e.currentTarget.hidden = true;
      onMessage('Introduction skipped - every command is on the HUD.', 'system');
      UI.updateHUD(true);
    });
    document.getElementById('pause-menu')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      closePauseMenu(false);
      Game.quitToMenu?.();
    });
    document.getElementById('top-pause-btn')?.addEventListener('click', () => {
      AudioEngine?.SFX?.click?.();
      if (pauseOpen) closePauseMenu(true);
      else openPauseMenu();
    });
  }

  function drawMinimap() {
    if (!Settings?.get('showMinimap') || !minimapCtx || !Game.isPlaying?.()) return;
    const data = Game.getMinimapData?.();
    if (!data) return;
    const w = minimapCanvas.width;
    const h = minimapCanvas.height;
    minimapCtx.clearRect(0, 0, w, h);
    minimapCtx.fillStyle = 'rgba(12,10,8,0.92)';
    minimapCtx.fillRect(0, 0, w, h);
    const sx = w / data.worldW;
    const sy = h / data.worldH;

    minimapCtx.strokeStyle = 'rgba(90,72,48,0.8)';
    minimapCtx.strokeRect(0.5, 0.5, w - 1, h - 1);

    const lp = data.livingPlanet;
    if (lp?.bands?.length) {
      for (const band of lp.bands) {
        if (band.x0 != null) {
          minimapCtx.fillStyle = band.tint || 'rgba(60,80,50,0.2)';
          minimapCtx.fillRect(
            band.x0 * sx,
            band.y0 * sy,
            (band.x1 - band.x0) * sx,
            (band.y1 - band.y0) * sy
          );
        } else if (band.y1 > band.y0) {
          minimapCtx.fillStyle = band.tint || 'rgba(60,80,50,0.2)';
          minimapCtx.fillRect(0, band.y0 * sy, w, (band.y1 - band.y0) * sy);
        }
      }
    }

    let flankLabel = null;
    if (typeof VisualPolish !== 'undefined') {
      flankLabel = VisualPolish.drawMinimapOverlay(minimapCtx, w, h, data, 'bands');
    }

    for (const b of data.buildings) {
      minimapCtx.fillStyle =
        b.owner === 'enemy' ? '#804040' : b.isSettlement ? '#a08040' : '#506050';
      minimapCtx.fillRect(b.x * sx - 1, b.y * sy - 1, 3, 3);
    }
    for (const u of data.units) {
      minimapCtx.fillStyle =
        u.team === 'player' ? '#60a0ff' : u.team === 'neutral' ? '#c0a040' : '#ff5050';
      minimapCtx.fillRect(u.x * sx - 1, u.y * sy - 1, 2, 2);
    }

    if (typeof VisualPolish !== 'undefined') {
      flankLabel = VisualPolish.drawMinimapOverlay(minimapCtx, w, h, data, 'overlay') || flankLabel;
    }

    const vx = data.viewX * sx;
    const vy = data.viewY * sy;
    const vw = data.viewW * sx;
    const vh = data.viewH * sy;
    minimapCtx.strokeStyle = 'rgba(240,200,100,0.9)';
    minimapCtx.lineWidth = 1;
    minimapCtx.strokeRect(vx, vy, vw, vh);

    minimapCtx.font = '7px Cinzel';
    minimapCtx.textAlign = 'right';
    minimapCtx.textBaseline = 'top';
    let labelY = 8;
    if (flankLabel) {
      minimapCtx.fillStyle = 'rgba(255,150,100,0.9)';
      minimapCtx.fillText(flankLabel, w - 4, labelY);
      labelY += 10;
    }
    if (lp?.summary) {
      minimapCtx.fillStyle = 'rgba(120,160,110,0.8)';
      minimapCtx.fillText(lp.summary.slice(0, 18), w - 4, labelY);
    } else if (data.territoryTier > 0) {
      minimapCtx.fillStyle = 'rgba(200,160,80,0.7)';
      minimapCtx.fillText(`Land ${data.territoryTier}`, w - 4, labelY);
    }

    const panel = document.getElementById('minimap-panel');
    if (panel) {
      const unlocked = data.unlockedAttackSides || ['north'];
      const sides = data.attackSides || ['north'];
      if (unlocked.length > 1) {
        const active = sides.join(', ');
        const quiet = unlocked.filter((s) => !sides.includes(s));
        panel.title =
          `Minimap - active: ${active}` +
          (quiet.length ? ` · quiet: ${quiet.join(', ')}` : '') +
          (data.multiFront?.intel ? ` · ${data.multiFront.intel}` : '') +
          ' - click to pan';
      } else {
        panel.title = 'Strategic overview - assaults from the north - click to pan';
      }
    }
  }

  function minimapFractionFromEvent(e) {
    const rect = minimapCanvas.getBoundingClientRect();
    return {
      fx: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      fy: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  function bindMinimap() {
    minimapCanvas = document.getElementById('minimap-canvas');
    if (!minimapCanvas) return;
    minimapCtx = minimapCanvas.getContext('2d');
    let dragging = false;
    minimapCanvas.addEventListener('pointerdown', (e) => {
      if (!Game.isPlaying?.()) return;
      dragging = true;
      minimapCanvas.setPointerCapture?.(e.pointerId);
      const { fx, fy } = minimapFractionFromEvent(e);
      Game.panCameraToFraction?.(fx, fy);
    });
    minimapCanvas.addEventListener('pointermove', (e) => {
      if (!dragging || !Game.isPlaying?.()) return;
      const { fx, fy } = minimapFractionFromEvent(e);
      Game.panCameraToFraction?.(fx, fy);
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        minimapCanvas.releasePointerCapture?.(e.pointerId);
      } catch (_) {
        /* ignore */
      }
      AudioEngine?.SFX?.click?.();
    };
    minimapCanvas.addEventListener('pointerup', endDrag);
    minimapCanvas.addEventListener('pointercancel', endDrag);
  }

  function clearTutorialHighlights() {
    document
      .querySelectorAll('.tutorial-highlight')
      .forEach((n) => n.classList.remove('tutorial-highlight'));
    if (tutorialRevealEl) {
      tutorialRevealEl.style.display = '';
      tutorialRevealEl = null;
    }
  }

  function revealTutorialTarget(target) {
    if (!target) return;
    const hidden =
      target.style.display === 'none' ||
      getComputedStyle(target).display === 'none' ||
      target.offsetParent === null;
    if (hidden && !tutorialRevealEl) {
      target.style.display = '';
      tutorialRevealEl = target;
    }
    target.classList.add('tutorial-highlight');
  }

  function updateTutorial(gs) {
    // Retired: the staged introduction (SiegeLoop first steps, drawn by Onboarding) is the
    // one in-run teacher. The callout stays hidden.
    if (
      typeof SiegeLoop !== 'undefined' ||
      !Settings?.get('tutorialEnabled') ||
      tutorialDismissed ||
      !Game.isPlaying?.() ||
      gs.creativeMode
    ) {
      document.getElementById('tutorial-callout')?.classList.remove('visible');
      clearTutorialHighlights();
      tutorialDisplayIndex = -1;
      return;
    }
    const resolved = resolveTutorialStep(gs);
    const el = document.getElementById('tutorial-callout');
    if (!el || !resolved) {
      el?.classList.remove('visible');
      clearTutorialHighlights();
      tutorialDisplayIndex = -1;
      return;
    }
    const { step, index } = resolved;
    tutorialDisplayIndex = index;
    el.classList.add('visible');
    const guided = typeof Onboarding !== 'undefined' && Onboarding.isGuidedRunActive?.();
    el.classList.toggle('guided-run', !!guided);
    el.querySelector('.tutorial-title').textContent = guided
      ? `Guided campaign · ${step.title}`
      : step.title;
    el.querySelector('.tutorial-body').innerHTML = step.body;
    clearTutorialHighlights();
    if (step.highlight) {
      revealTutorialTarget(document.getElementById(step.highlight));
    }
    const nextBtn = document.getElementById('tutorial-next');
    if (nextBtn) {
      const remaining = TUTORIAL_STEPS.length - index - 1;
      nextBtn.textContent = remaining > 0 ? 'Next tip' : 'Got it';
    }
  }

  function bindTutorial() {
    document.getElementById('tutorial-next')?.addEventListener('click', () => {
      tutorialStep = Math.max(tutorialStep, tutorialDisplayIndex + 1);
      saveTutorialProgress();
      AudioEngine?.SFX?.click?.();
      UI.updateHUD(true);
    });
    document.getElementById('tutorial-dismiss')?.addEventListener('click', () => {
      dismissTutorial();
      AudioEngine?.SFX?.click?.();
    });
  }

  function dismissTutorial() {
    tutorialDismissed = true;
    saveTutorialProgress();
    document.getElementById('tutorial-callout')?.classList.remove('visible');
    document.getElementById('tutorial-callout')?.classList.remove('guided-run');
    clearTutorialHighlights();
    if (typeof Onboarding !== 'undefined') Onboarding.onGuidedTutorialDismissed?.();
  }

  const VICTORY_COPY = {
    economy: {
      title: 'CAMPAIGN WON!',
      subtitle: 'The northern host is broken - their war economy lies in ruins.',
      crest: '⚔',
    },
    planet_conquest: {
      title: 'TRUE VICTORY!',
      subtitle: 'Wave one hundred is cleared - the realm stands and the campaign is won.',
      crest: '☀',
    },
    default: {
      title: 'VICTORY!',
      subtitle: 'Your banner holds. The assault is turned.',
      crest: '✦',
    },
  };

  function spawnVictoryConfetti(host) {
    if (typeof Cosmetics !== 'undefined' && Cosmetics.spawnVictoryConfetti) {
      Cosmetics.spawnVictoryConfetti(host);
      return;
    }
    if (!host) return;
    host.innerHTML = '';
    const colors = ['#f0c040', '#ffd700', '#80c0ff', '#40e0a0', '#ff8060', '#e8d5b0'];
    for (let i = 0; i < 48; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.animationDelay = `${Math.random() * 2.8}s`;
      piece.style.animationDuration = `${2.4 + Math.random() * 2}s`;
      piece.style.background = colors[i % colors.length];
      piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      host.appendChild(piece);
    }
  }

  function renderVictoryScreen(gs) {
    const screen = document.getElementById('gameover-screen');
    const title = document.getElementById('result-title');
    const subtitle = document.getElementById('result-subtitle');
    const crest = document.getElementById('result-crest');
    const stats = document.getElementById('result-stats');
    const confetti = document.getElementById('gameover-confetti');
    if (!screen || !title || !stats) return;

    const isVictory = gs.state === 'victory';
    const reason = gs.victoryReason || 'default';
    const copy = isVictory ? VICTORY_COPY[reason] || VICTORY_COPY.default : null;

    screen.className = 'screen active';
    screen.classList.toggle('gameover-victory', isVictory);
    screen.classList.toggle('gameover-defeat', !isVictory);
    screen.classList.toggle('gameover-economy', isVictory && reason === 'economy');
    screen.classList.toggle('gameover-conquest', isVictory && reason === 'planet_conquest');
    const themeBackdrop =
      isVictory && typeof Cosmetics !== 'undefined' ? Cosmetics.getVictoryBackdropClass() : null;
    screen.classList.toggle('gameover-theme-imperial', themeBackdrop === 'theme-imperial');
    screen.classList.toggle('gameover-theme-crystal', themeBackdrop === 'theme-crystal');
    screen.classList.toggle('gameover-theme-blood', themeBackdrop === 'theme-blood');
    screen.classList.toggle('gameover-theme-void', themeBackdrop === 'theme-void');
    screen.classList.toggle('gameover-theme-conquest', themeBackdrop === 'theme-conquest');

    if (isVictory) {
      const themedCopy =
        typeof Cosmetics !== 'undefined' && Cosmetics.resolveVictoryCopy
          ? Cosmetics.resolveVictoryCopy(reason, copy)
          : copy;
      title.textContent = themedCopy.title;
      title.className = 'victory';
      if (subtitle) subtitle.textContent = themedCopy.subtitle;
      if (crest) {
        crest.textContent = themedCopy.crest;
        crest.hidden = false;
      }
      spawnVictoryConfetti(confetti);
    } else {
      title.textContent = 'DEFEAT';
      title.className = 'defeat';
      if (subtitle) subtitle.textContent = 'The line broke. Rally again when you are ready.';
      if (crest) {
        crest.textContent = '†';
        crest.hidden = false;
      }
      if (confetti) confetti.innerHTML = '';
    }

    if (subtitle && typeof Game !== 'undefined' && Game.cheatsUsed?.()) {
      subtitle.textContent += ' · Cheats used - run not recorded';
    }

    const ach = gs.achievements || { unlocked: 0, total: 316 };
    const fb = gs.feedback || {};
    stats.innerHTML = `
      <div class="result-stat-card"><span>Waves held</span><strong>${Math.max(0, gs.wave - 1)}</strong></div>
      <div class="result-stat-card"><span>Kills</span><strong>${gs.kills ?? 0}</strong></div>
      <div class="result-stat-card"><span>Best streak</span><strong>${fb.bestStreak || 0}</strong></div>
      <div class="result-stat-card"><span>Clean waves</span><strong>${fb.cleanSweeps || 0}</strong></div>
      <div class="result-stat-card wide"><span>Achievements</span><strong>${ach.unlocked} / ${ach.total}</strong></div>
    `;

    renderPostGameHighlights(gs);
  }

  function renderPostGameHighlights(gs) {
    const el = document.getElementById('result-highlights');
    if (!el) return;
    const highlights = Game.getSessionHighlights?.() || [];
    if (!highlights.length) {
      el.innerHTML = '<p class="result-highlights-empty">No recorded highlights this run.</p>';
      el.closest('details')?.setAttribute('hidden', '');
      return;
    }
    el.closest('details')?.removeAttribute('hidden');
    el.innerHTML = `
      <ul class="result-highlights-list">${highlights
        .slice(-12)
        .reverse()
        .map((h) => `<li><span class="hl-wave">W${h.wave}</span> ${escapeHtml(h.text)}</li>`)
        .join('')}</ul>
    `;
  }

  function onGameUpdate(gs) {
    updateUnitPanel(gs);
    updateHallRoll(gs);
    keepCardClear();
    updateHintBar(gs);
    updatePauseMenu(gs);
    updateTutorial(gs);
    drawMinimap();
  }

  function onPauseChanged(paused) {
    if (!paused) {
      pauseOpen = false;
      document.getElementById('pause-screen')?.classList.remove('active');
    }
    announce(paused ? 'Game paused' : 'Game resumed');
  }

  function init() {
    loadTutorialProgress();
    bindPauseMenu();
    bindMinimap();
    bindTutorial();
    document.getElementById('message-log-filters')?.addEventListener('click', (e) => {
      const b = e.target.closest?.('[data-filter]');
      if (b) setLogFilter(b.dataset.filter);
    });
    document.getElementById('message-log-close')?.addEventListener('click', () => {
      document.getElementById('message-log-panel')?.classList.remove('open');
    });
  }

  return {
    init,
    onGameUpdate,
    onPauseChanged,
    onMessage,
    setLogFilter,
    getMessageLog: () => messageLog,
    updatePauseMenu,
    openPauseMenu,
    closePauseMenu,
    suppressPauseForOverlay,
    renderVictoryScreen,
    drawMinimap,
    resetTutorial,
    dismissTutorial,
    clearTutorialHighlights,
    resolveTutorialStep,
    TUTORIAL_STEPS,
    toggleMessageLog,
    getHitboxBonus: () => Settings?.getHitboxBonus?.() || 0,
  };
})();

// Published for GameServices.registerFromGlobals(): a top-level `const` in a
// classic script is not a property of globalThis, so it must be exported explicitly.
globalThis.UX = UX;
