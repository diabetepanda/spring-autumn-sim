/**
 * tests/test_fixtures_good.js
 * 手工固定基準世界與 3 個好世界對照組（G1 一般中等國、G2 靠 P5 存活夾縫小邦、G3 靠 P4 天險存活小國）。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function buildCleanBaseWorld() {
    // 16 個主要國：T1x1(C01), T2x3(C02..C04), T3x5(C05..C09), T4x4(C10..C13), T5x3(C14..C16)
    var tierSpecs = [
      { id: 'C01', name: '郇', ruler: '公孫桓', tier: 1, troops: 10000, pop: 2400, capDef: 1.2, x: 400, y: 300, foodMult: 1.32 },
      { id: 'C02', name: '邠', ruler: '百里襄', tier: 2, troops: 7600, pop: 1700, capDef: 1.15, x: 560, y: 300, foodMult: 1.30 },
      { id: 'C03', name: '鄅', ruler: '司徒莊', tier: 2, troops: 7200, pop: 1650, capDef: 1.15, x: 480, y: 440, foodMult: 1.30 },
      { id: 'C04', name: '郟', ruler: '南宮景', tier: 2, troops: 7000, pop: 1600, capDef: 1.15, x: 320, y: 420, foodMult: 1.30 },
      { id: 'C05', name: '鄫', ruler: '仲孫簡', tier: 3, troops: 4500, pop: 1100, capDef: 1.15, x: 480, y: 170, foodMult: 0.96 },
      { id: 'C06', name: '郐', ruler: '季孫定', tier: 3, troops: 4400, pop: 1050, capDef: 1.15, x: 650, y: 180, foodMult: 0.96 },
      { id: 'C07', name: '鄑', ruler: '端木獻', tier: 3, troops: 4300, pop: 1000, capDef: 1.15, x: 690, y: 350, foodMult: 0.96 },
      { id: 'C08', name: '郳', ruler: '令狐靖', tier: 3, troops: 4200, pop: 980, capDef: 1.15, x: 570, y: 540, foodMult: 0.96 },
      { id: 'C09', name: '邿', ruler: '宇文懷', tier: 3, troops: 4100, pop: 960, capDef: 1.15, x: 250, y: 240, foodMult: 0.96 },
      { id: 'C10', name: '鄜', ruler: '慕容恭', tier: 4, troops: 2400, pop: 580, capDef: 1.35, x: 350, y: 110, foodMult: 0.96 },
      { id: 'C11', name: '鄠', ruler: '軒轅敬', tier: 4, troops: 2400, pop: 560, capDef: 1.20, x: 760, y: 120, foodMult: 1.30 },
      { id: 'C12', name: '郿', ruler: '赫連惠', tier: 4, troops: 2300, pop: 550, capDef: 1.20, x: 790, y: 470, foodMult: 1.30 },
      { id: 'C13', name: '鄃', ruler: '拓跋敏', tier: 4, troops: 2300, pop: 540, capDef: 1.20, x: 160, y: 360, foodMult: 1.30 },
      // 3 個夾縫小邦（C14, C15, C16）
      { id: 'C14', name: '郲', ruler: '澹臺穆', tier: 5, troops: 1900, pop: 380, capDef: 1.30, x: 480, y: 280, foodMult: 1.30 },
      { id: 'C15', name: '鄌', ruler: '東門康', tier: 5, troops: 1900, pop: 380, capDef: 1.30, x: 530, y: 380, foodMult: 1.30 },
      { id: 'C16', name: '鄗', ruler: '西門平', tier: 5, troops: 1900, pop: 380, capDef: 1.30, x: 390, y: 440, foodMult: 1.30 }
    ];

    var nodes = [];
    var edges = [];
    var truthCountries = {};
    var i;

    for (i = 0; i < tierSpecs.length; i += 1) {
      var s = tierSpecs[i];
      nodes.push({
        id: 'N' + s.id,
        name: s.name + '都',
        owner: s.id,
        type: '都',
        x: s.x,
        y: s.y,
        defense: s.capDef
      });
      var foodYield = Math.round(s.pop * 12 * s.foodMult);
      var foodStock = Math.round(s.pop * 9);
      var risks = [];
      if (s.tier <= 2 || s.id === 'C14' || s.id === 'C15' || s.id === 'C16') {
        risks.push({ severity: 3, clueTag: 'risk_regent', summary: '卿大夫掌兵權日久，朝堂政令漸出私門' });
      }
      truthCountries[s.id] = {
        id: s.id,
        name: s.name,
        rulerName: s.ruler,
        tier: s.tier,
        troops: s.troops,
        population: s.pop,
        foodStock: foodStock,
        foodYield: foodYield,
        expansionist: s.id === 'C01' || s.id === 'C02',
        expansionTargetId: s.id === 'C01' ? 'C09' : (s.id === 'C02' ? 'C07' : null),
        internalRisks: risks,
        secretTokens: ['__SECRET_TOKEN_' + s.id + '__']
      };
    }

    // 7 個背景小邦（兵力 1300 左右，使 T1~T2 可併吞，T3~T5 不易直接滿足 >=2*D(m)）
    var minorSpecs = [
      { id: 'M01', name: '桐丘', ruler: '黎無咎', anchor: 'C01', troops: 1300, vassal: true, prot: 'C01', sincere: true, x: 350, y: 260 },
      { id: 'M02', name: '桑澤', ruler: '沐伯陵', anchor: 'C02', troops: 1300, vassal: true, prot: 'C02', sincere: true, x: 610, y: 270 },
      { id: 'M03', name: '柏谷', ruler: '凌仲康', anchor: 'C03', troops: 1300, vassal: true, prot: 'C03', sincere: true, x: 520, y: 490 },
      { id: 'M04', name: '柳津', ruler: '韋叔齊', anchor: 'C04', troops: 1300, vassal: true, prot: 'C04', sincere: true, x: 270, y: 450 },
      { id: 'M05', name: '槐陌', ruler: '賀子瞻', anchor: 'C06', troops: 1300, vassal: false, prot: null, sincere: false, x: 700, y: 220 },
      { id: 'M06', name: '松坪', ruler: '岑元吉', anchor: 'C13', troops: 1300, vassal: false, prot: null, sincere: false, x: 110, y: 360 },
      { id: 'M07', name: '竹浦', ruler: '謝克明', anchor: 'C12', troops: 1300, vassal: false, prot: null, sincere: false, x: 840, y: 480 }
    ];
    var minorStates = {};
    for (i = 0; i < minorSpecs.length; i += 1) {
      var ms = minorSpecs[i];
      nodes.push({
        id: 'N' + ms.id,
        name: ms.name + '邑',
        owner: ms.id,
        type: '邑',
        x: ms.x,
        y: ms.y,
        defense: 1.05
      });
      minorStates[ms.id] = {
        id: ms.id,
        name: ms.name,
        rulerName: ms.ruler,
        isMinor: true,
        troops: ms.troops,
        population: 220,
        anchorCountryId: ms.anchor,
        capitalNodeId: 'N' + ms.id,
        protectorId: ms.prot,
        protectorSincere: ms.sincere,
        vassal: ms.vassal,
        loyal: true
      };
      edges.push({ id: 'EM' + i, from: 'N' + ms.anchor, to: 'N' + ms.id, distance: 1.2, terrain: '平原', ford: false });
    }

    var eid = 1;
    function link(a, b, distance, terrain, ford) {
      edges.push({ id: 'EF' + (eid++), from: 'N' + a, to: 'N' + b, distance: distance, terrain: terrain, ford: Boolean(ford) });
    }

    link('C01', 'C02', 2.2, '平原', false);
    link('C02', 'C03', 2.2, '平原', false);
    link('C03', 'C04', 2.2, '平原', false);
    link('C04', 'C01', 2.2, '平原', false);

    // 夾縫 C14 夾在 C01 與 C02 之間，與 C05 聯姻（Potential -> P2），並因兩強互敵得 P5
    link('C01', 'C14', 1.4, '丘陵', false);
    link('C02', 'C14', 1.4, '丘陵', false);
    link('C14', 'C05', 1.8, '平原', false);

    // 夾縫 C15 夾在 C02 與 C03 之間
    link('C02', 'C15', 1.4, '丘陵', false);
    link('C03', 'C15', 1.4, '丘陵', false);
    link('C15', 'C07', 1.8, '平原', false);

    // 夾縫 C16 夾在 C03 與 C04 之間
    link('C03', 'C16', 1.4, '丘陵', false);
    link('C04', 'C16', 1.4, '丘陵', false);
    link('C16', 'C08', 1.8, '平原', false);

    link('C05', 'C01', 2.4, '平原', false);
    link('C05', 'C06', 1.6, '平原', false);
    link('C06', 'C02', 2.3, '平原', false);
    link('C06', 'C07', 1.8, '平原', false);
    link('C07', 'C03', 2.5, '平原', false);
    link('C07', 'C08', 1.8, '河川', true);
    link('C08', 'C04', 2.4, '平原', false);
    link('C09', 'C04', 2.2, '平原', false);
    link('C09', 'C01', 2.3, '平原', false);
    link('C09', 'C05', 1.9, '平原', false);

    link('C10', 'C05', 1.1, '關隘', false);
    link('C10', 'C09', 1.3, '山地', false);

    link('C11', 'C06', 1.6, '平原', false);
    link('C11', 'C07', 2.0, '丘陵', false);
    link('C12', 'C07', 1.6, '平原', false);
    link('C12', 'C08', 2.0, '丘陵', false);
    link('C13', 'C09', 1.6, '平原', false);
    link('C13', 'C08', 1.9, '丘陵', false);

    var relations = {};
    var feuds = {};
    for (i = 0; i < tierSpecs.length; i += 1) {
      relations[tierSpecs[i].id] = {};
      feuds[tierSpecs[i].id] = [];
    }

    function addHostile(a, b, feud) {
      relations[a][b] = relations[a][b] || {};
      relations[b][a] = relations[b][a] || {};
      relations[a][b].hostile = true;
      relations[b][a].hostile = true;
      if (feud) {
        relations[a][b].feud = true;
        relations[b][a].feud = true;
        feuds[a].push(b);
        feuds[b].push(a);
      }
    }

    function addAlliance(a, b, effective) {
      relations[a][b] = relations[a][b] || {};
      relations[b][a] = relations[b][a] || {};
      relations[a][b].alliance = true;
      relations[b][a].alliance = true;
      relations[a][b].effective = effective !== false;
      relations[b][a].effective = effective !== false;
    }

    function addMarriage(a, b) {
      relations[a][b] = relations[a][b] || {};
      relations[b][a] = relations[b][a] || {};
      relations[a][b].marriage = true;
      relations[b][a].marriage = true;
    }

    // 強國間互為世仇，形成牽制
    addHostile('C01', 'C02', true);
    addHostile('C02', 'C03', true);
    addHostile('C03', 'C04', true);
    addHostile('C04', 'C01', true);
    addHostile('C01', 'C03', false);
    addHostile('C02', 'C04', false);

    // 夾縫 C14 被 C01 與 C02 敵視 -> P5，並與 C05 聯姻（P2）
    addHostile('C01', 'C14', false);
    addHostile('C02', 'C14', false);
    addMarriage('C14', 'C05');

    // 夾縫 C15 被 C02, C03 敵視 -> P5，並與 C07 聯姻（P2）
    addHostile('C02', 'C15', false);
    addHostile('C03', 'C15', false);
    addMarriage('C15', 'C07');

    // 夾縫 C16 被 C03, C04 敵視 -> P5，並與 C08 聯姻（P2）
    addHostile('C03', 'C16', false);
    addHostile('C04', 'C16', false);
    addMarriage('C16', 'C08');

    // C10 靠 C05-C10 關隘天險（P4）對抗 C05 敵視
    relations['C05']['C10'] = { hostile: true, feud: true };
    feuds['C05'].push('C10');

    // 中等國與外圍小國關係：適度盟約與敵對，讓各國維持 >= 1 項劣勢且落入平衡帶
    addAlliance('C05', 'C06', true);
    addMarriage('C06', 'C11');
    addHostile('C07', 'C11', true);
    addMarriage('C07', 'C12');
    addHostile('C08', 'C12', true);
    addMarriage('C09', 'C13');
    addHostile('C08', 'C13', true);
    addHostile('C01', 'C09', true);
    addAlliance('C03', 'C08', true);
    addAlliance('C04', 'C09', true);
    addHostile('C06', 'C07', true);

    var world = {
      meta: { inputSeed: 'FIXTURE', actualSeed: 'FIXTURE', attempt: 0, generatorVersion: '1.0.0' },
      map: { width: 1000, height: 700, nodes: nodes, edges: edges },
      truth: {
        countries: truthCountries,
        minorStates: minorStates,
        relations: relations,
        feuds: feuds,
        expansionist: { C01: ['C09'], C02: ['C07'] }
      },
      public: null
    };

    var dummySeeds = tierSpecs.map(function (s, idx) {
      return { id: s.id, color: '#5566' + String(10 + idx) };
    });
    var rng = Game.RNG.createRng('FIXTURE_PROFILE');
    world.public = Game.StateProfile.buildPublicWorld(world, dummySeeds, rng, Game.Balance.DEFAULT_CONST);
    return world;
  }

  function rebuildPublic(world) {
    var ids = Object.keys(world.truth.countries).sort();
    var seeds = ids.map(function (id, idx) {
      return { id: id, color: '#5566' + String(10 + idx) };
    });
    var rng = Game.RNG.createRng('FIXTURE_REBUILD');
    world.public = Game.StateProfile.buildPublicWorld(world, seeds, rng, Game.Balance.DEFAULT_CONST);
    return world;
  }

  function getGoodWorlds() {
    var g1 = buildCleanBaseWorld();
    var g2 = buildCleanBaseWorld();
    var g3 = buildCleanBaseWorld();
    g3.truth.countries.C10.troops = 2600;
    g3.truth.relations.C09.C10 = { hostile: true };
    rebuildPublic(g3);

    return [
      { id: 'G1', name: 'G1 一般中等國世界（關注 C05）', world: g1, focusId: 'C05', requirePath: 'P1' },
      { id: 'G2', name: 'G2 靠 P5 存活的夾縫小邦（關注 C14）', world: g2, focusId: 'C14', requirePath: 'P5' },
      { id: 'G3', name: 'G3 靠 P4 天險存活的小國（關注 C10）', world: g3, focusId: 'C10', requirePath: 'P4' }
    ];
  }

  globalScope.GameTestFixtures = globalScope.GameTestFixtures || {};
  globalScope.GameTestFixtures.buildCleanBaseWorld = buildCleanBaseWorld;
  globalScope.GameTestFixtures.rebuildPublic = rebuildPublic;
  globalScope.GameTestFixtures.getGoodWorlds = getGoodWorlds;
})(window);
