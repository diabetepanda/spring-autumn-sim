/**
 * tests/test_fixtures_boundary.js
 * v0.4 敏感度測試專用「單因邊界世界」構造（純手工固定資料，不經亂數）。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function clone(obj) {
    return Game.Serialize.deepClone(obj);
  }

  function refreshPub(world) {
    return globalScope.GameTestFixtures.rebuildPublic(world);
  }

  function makeMiniWorld(name, opt) {
    var nodes = [
      { id: 'NA', name: '郇都', owner: 'CA', type: '都', x: 300, y: 350, defense: opt.defA || 1.0 },
      { id: 'NC', name: '邠都', owner: 'CC', type: '都', x: 500, y: 350, defense: opt.defC || 1.0 }
    ];
    var edges = [
      { id: 'E_AC', from: 'NA', to: 'NC', distance: opt.distAC || 1.5, terrain: opt.terAC || '平原', ford: Boolean(opt.fordAC) }
    ];
    var countries = {
      CA: {
        id: 'CA', name: '郇', rulerName: '公孫桓', tier: opt.tierA || 1,
        troops: opt.troopsA || 10000, population: 2000,
        foodStock: 20000, foodYield: 30000,
        expansionist: Boolean(opt.expA), expansionTargetId: opt.expTargetA || null,
        internalRisks: [{ severity: 3, clueTag: 'risk_regent', summary: '卿大夫專權' }],
        secretTokens: ['__BND_A__']
      },
      CC: {
        id: 'CC', name: '邠', rulerName: '百里平', tier: opt.tierC || 4,
        troops: opt.troopsC || 3800, population: opt.popC || 700,
        foodStock: opt.foodStockC !== undefined ? opt.foodStockC : 7000,
        foodYield: opt.foodYieldC !== undefined ? opt.foodYieldC : 10500,
        expansionist: false, expansionTargetId: null,
        internalRisks: opt.risksC || [],
        secretTokens: ['__BND_C__']
      }
    };
    var relations = { CA: {}, CC: {} };
    var feuds = { CA: [], CC: [] };

    if (opt.aHostileC !== false) {
      relations.CA.CC = { hostile: true };
    }
    if (opt.cHostileA) {
      relations.CC.CA = { hostile: true };
    }

    var foes = opt.foesOfA || [];
    var i;
    for (i = 0; i < foes.length; i += 1) {
      var fid = 'CF' + i;
      nodes.push({ id: 'N' + fid, name: 'F' + i + '都', owner: fid, type: '都', x: 150, y: 200 + i * 70, defense: 1.0 });
      edges.push({ id: 'E_' + fid, from: 'N' + fid, to: 'NA', distance: 1.5, terrain: '平原', ford: false });
      countries[fid] = {
        id: fid, name: ['鄀', '鄨', '郻', '鄹'][i] || ('邦' + i), rulerName: '司馬' + i, tier: 2,
        troops: foes[i], population: 1500, foodStock: 15000, foodYield: 22500,
        expansionist: false, expansionTargetId: null, internalRisks: [], secretTokens: ['__F' + i + '__']
      };
      relations[fid] = { CA: { hostile: true } };
      relations.CA[fid] = {};
      feuds[fid] = [];
    }

    if (opt.allyTroops) {
      nodes.push({ id: 'NAL', name: '鄶都', owner: 'CAL', type: '都', x: 650, y: 350, defense: 1.0 });
      edges.push({ id: 'E_AL', from: 'NAL', to: 'NC', distance: opt.distAlly || 1.5, terrain: '平原', ford: false });
      countries.CAL = {
        id: 'CAL', name: '鄶', rulerName: '叔孫宜', tier: 3,
        troops: opt.allyTroops, population: 1000, foodStock: 10000, foodYield: 15000,
        expansionist: false, expansionTargetId: null, internalRisks: [], secretTokens: ['__AL__']
      };
      relations.CAL = {};
      feuds.CAL = [];
      if (opt.allyType === 'potential') {
        relations.CAL.CC = { marriage: true };
        relations.CC.CAL = { marriage: true };
      } else {
        relations.CAL.CC = { alliance: true, effective: true };
        relations.CC.CAL = { alliance: true, effective: true };
      }
    }

    var world = {
      meta: { inputSeed: name, actualSeed: name, attempt: 0, generatorVersion: '1.0.0' },
      map: { width: 1000, height: 700, nodes: nodes, edges: edges },
      truth: { countries: countries, minorStates: {}, relations: relations, feuds: feuds, expansionist: {} },
      public: null
    };
    world._worldName = name;
    return refreshPub(world);
  }

  function getBoundaryWorlds() {
    var baseFn = globalScope.GameTestFixtures.buildCleanBaseWorld;
    var list = [];

    // C4 寬鬆（MONTHS_PER_YEAR=1）
    var bndC4Bad = baseFn();
    bndC4Bad._worldName = 'BND_C4_MID_LOW';
    bndC4Bad.truth.countries.C05.foodYield = bndC4Bad.truth.countries.C05.population * 5;
    refreshPub(bndC4Bad);
    list.push(bndC4Bad);

    // C3 邊界：START_MONTH=2 失敗 / START_MONTH=9 通過 / HARVEST_MONTH=3 通過 / WINTER_MONTHS=[3] 通過 / FOOD_PER_CAPITA=0.0001 通過
    var bndC3PassEdge = baseFn();
    bndC3PassEdge._worldName = 'BND_C3_START2_EDGE';
    bndC3PassEdge.truth.countries.C05.foodStock = Math.round(bndC3PassEdge.truth.countries.C05.population * 6.8);
    refreshPub(bndC3PassEdge);
    list.push(bndC3PassEdge);

    var bndC3Fail = baseFn();
    bndC3Fail._worldName = 'BND_C3_LOW_STOCK_FAIL';
    bndC3Fail.truth.countries.C05.foodStock = Math.round(bndC3Fail.truth.countries.C05.population * 5.0);
    bndC3Fail.truth.countries.C05.foodYield = bndC3Fail.truth.countries.C05.population * 12;
    refreshPub(bndC3Fail);
    list.push(bndC3Fail);

    var bndWinterLenient = baseFn();
    bndWinterLenient._worldName = 'BND_WINTER_LENIENT';
    bndWinterLenient.truth.countries.C13.foodStock = Math.round(bndWinterLenient.truth.countries.C13.population * 2.0);
    refreshPub(bndWinterLenient);
    list.push(bndWinterLenient);

    var bndWinterStrict = baseFn();
    bndWinterStrict._worldName = 'BND_WINTER_STRICT';
    bndWinterStrict.truth.countries.C05.foodStock = Math.round(bndWinterStrict.truth.countries.C05.population * 8.0);
    bndWinterStrict.truth.countries.C05.foodYield = Math.round(bndWinterStrict.truth.countries.C05.population * 4.0);
    refreshPub(bndWinterStrict);
    list.push(bndWinterStrict);

    // MIN_COMMIT_RATE 雙邊
    list.push(makeMiniWorld('BND_MIN_COMMIT_PASS', { troopsA: 10000, foesOfA: [9000, 9000, 9000], troopsC: 1450 }));
    list.push(makeMiniWorld('BND_MIN_COMMIT_FAIL', { troopsA: 10000, foesOfA: [9000, 9000, 9000], troopsC: 1350 }));

    // RESERVE_RATE 雙邊
    list.push(makeMiniWorld('BND_RESERVE_PASS', { troopsA: 10000, foesOfA: [10000], troopsC: 2900 }));
    list.push(makeMiniWorld('BND_RESERVE_FAIL', { troopsA: 10000, foesOfA: [10000], troopsC: 2600 }));

    // ALLY_CONTRIB_RATE 寬鬆
    list.push(makeMiniWorld('BND_ALLY_CONTRIB_FAIL', { troopsA: 10000, foesOfA: [], troopsC: 3500, allyTroops: 2000, allyType: 'true' }));

    // POTENTIAL_ALLY_RATE 雙邊
    list.push(makeMiniWorld('BND_POTENTIAL_PASS', { troopsA: 10000, foesOfA: [], troopsC: 3800, allyTroops: 2000, allyType: 'potential' }));
    list.push(makeMiniWorld('BND_POTENTIAL_FAIL', { troopsA: 10000, foesOfA: [], troopsC: 3600, allyTroops: 2000, allyType: 'potential' }));

    // TERRAIN_DEFENSE_BONUS 雙邊（關隘 distance=1.0 -> T=2.5 <= 3.0, Fort=1.0）
    list.push(makeMiniWorld('BND_TERRAIN_DEF_PASS', { troopsA: 10000, foesOfA: [], troopsC: 2700, distAC: 1.0, terAC: '關隘' }));
    list.push(makeMiniWorld('BND_TERRAIN_DEF_FAIL', { troopsA: 10000, foesOfA: [], troopsC: 2400, distAC: 1.0, terAC: '關隘' }));

    // ALLY_REACH_MONTHS 寬鬆
    list.push(makeMiniWorld('BND_ALLY_REACH_FAIL', { troopsA: 10000, foesOfA: [], troopsC: 3500, allyTroops: 4000, distAlly: 6, allyType: 'true' }));

    // THREAT_WARN_RATIO 寬鬆
    var bndWarnBad = baseFn();
    bndWarnBad._worldName = 'BND_THREAT_WARN_BAD';
    bndWarnBad.truth.countries.C15.troops = 1400;
    bndWarnBad.truth.countries.C15.internalRisks = [{ severity: 3, clueTag: 'risk_regent', summary: '內憂' }];
    bndWarnBad.truth.countries.C15.foodYield = Math.round(bndWarnBad.truth.countries.C15.population * 12 * 0.95);
    refreshPub(bndWarnBad);
    list.push(bndWarnBad);

    // POP_ADV_RATIO 雙邊
    var bndPopPass = baseFn();
    bndPopPass._worldName = 'BND_POP_ADV_ONLY_PASS';
    bndPopPass.truth.minorStates.M05.protectorId = 'C02';
    bndPopPass.truth.minorStates.M05.protectorSincere = true;
    bndPopPass.truth.countries.C05.population = 1650;
    bndPopPass.truth.countries.C05.foodStock = Math.round(1650 * 9);
    bndPopPass.truth.countries.C05.foodYield = Math.round(1650 * 12 * 1.05);
    bndPopPass.truth.countries.C06.foodYield = Math.round(bndPopPass.truth.countries.C06.population * 12 * 1.30);
    bndPopPass.truth.relations.C05.C06 = {};
    bndPopPass.truth.relations.C06.C05 = {};
    refreshPub(bndPopPass);
    list.push(bndPopPass);

    var bndPopFail = clone(bndPopPass);
    bndPopFail._worldName = 'BND_POP_ADV_FAIL_C6';
    bndPopFail.truth.countries.C05.population = 1050;
    bndPopFail.truth.countries.C05.foodStock = Math.round(1050 * 9);
    bndPopFail.truth.countries.C05.foodYield = Math.round(1050 * 12 * 1.05);
    refreshPub(bndPopFail);
    list.push(bndPopFail);

    // MINOR_TIER_MIN 嚴格（C05 僅靠 T5 國 C14 取得 P3/A4）
    var bndMinorTierPass = baseFn();
    bndMinorTierPass._worldName = 'BND_MINOR_TIER_PASS';
    bndMinorTierPass.truth.minorStates.M05.protectorId = 'C02';
    bndMinorTierPass.truth.minorStates.M05.protectorSincere = true;
    bndMinorTierPass.truth.countries.C05.troops = 5200;
    bndMinorTierPass.truth.countries.C05.foodYield = Math.round(bndMinorTierPass.truth.countries.C05.population * 12 * 1.08);
    bndMinorTierPass.truth.countries.C06.foodYield = Math.round(bndMinorTierPass.truth.countries.C06.population * 12 * 1.30);
    bndMinorTierPass.truth.relations.C05.C06 = {};
    bndMinorTierPass.truth.relations.C06.C05 = {};
    refreshPub(bndMinorTierPass);
    list.push(bndMinorTierPass);

    // TROOP_ADV_RATIO 雙邊（C09 與 C10 敵對，C09=4500 > 2400*1.2=2880 -> 唯一優勢 A7）
    var bndTroopPass = baseFn();
    bndTroopPass._worldName = 'BND_TROOP_ADV_ONLY_PASS';
    bndTroopPass.truth.minorStates.M06.protectorId = 'C01';
    bndTroopPass.truth.minorStates.M06.protectorSincere = true;
    bndTroopPass.truth.countries.C09.troops = 4500;
    bndTroopPass.truth.countries.C09.foodYield = Math.round(bndTroopPass.truth.countries.C09.population * 12 * 1.05);
    bndTroopPass.truth.relations.C04.C09 = {};
    bndTroopPass.truth.relations.C09.C04 = {};
    bndTroopPass.truth.relations.C04.C06 = { alliance: true, effective: true };
    bndTroopPass.truth.relations.C06.C04 = { alliance: true, effective: true };
    bndTroopPass.truth.relations.C10.C09 = { hostile: true };
    bndTroopPass.truth.relations.C01.C09 = {};
    bndTroopPass.truth.relations.C09.C01 = {};
    bndTroopPass.truth.feuds.C01 = [];
    bndTroopPass.truth.feuds.C09 = [];
    bndTroopPass.map.edges.forEach(function (e) {
      if ((e.from === 'NC09' && e.to === 'NC10') || (e.from === 'NC10' && e.to === 'NC09')) {
        e.terrain = '平原';
      }
    });
    refreshPub(bndTroopPass);
    list.push(bndTroopPass);

    var bndTroopFail = clone(bndTroopPass);
    bndTroopFail._worldName = 'BND_TROOP_ADV_FAIL_C6';
    bndTroopFail.truth.countries.C09.troops = 2600;
    refreshPub(bndTroopFail);
    list.push(bndTroopFail);

    // FOOD_TIGHT_MAX 雙邊
    var bndFoodTightC7 = baseFn();
    bndFoodTightC7._worldName = 'BND_FOOD_TIGHT_C7_ONLY';
    bndFoodTightC7.truth.feuds.C05 = [];
    bndFoodTightC7.truth.feuds.C10 = [];
    bndFoodTightC7.truth.relations.C05.C10 = {};
    bndFoodTightC7.truth.countries.C05.foodYield = Math.round(bndFoodTightC7.truth.countries.C05.population * 12 * 0.96);
    refreshPub(bndFoodTightC7);
    list.push(bndFoodTightC7);

    var bndFoodTightC8 = baseFn();
    bndFoodTightC8._worldName = 'BND_FOOD_TIGHT_C8_FAIL';
    bndFoodTightC8.truth.countries.C09.foodYield = Math.round(bndFoodTightC8.truth.countries.C09.population * 12 * 0.96);
    bndFoodTightC8.truth.countries.C09.internalRisks = [{ severity: 3, clueTag: 'risk_regent', summary: '內憂' }];
    bndFoodTightC8.truth.relations.C04.C09 = {};
    bndFoodTightC8.truth.relations.C09.C04 = {};
    refreshPub(bndFoodTightC8);
    list.push(bndFoodTightC8);

    // 世界層級邊界（W0, W4, W7, W8）與夾縫 C5/C8
    var bndTooMany = baseFn();
    bndTooMany._worldName = 'BND_26_COUNTRIES_W0';
    for (var idx = 17; idx <= 26; idx += 1) {
      var id = 'C' + idx;
      bndTooMany.map.nodes.push({ id: 'N' + id, name: '城' + idx, owner: id, type: '都', x: 850, y: 100 + idx * 15, defense: 1.1 });
      bndTooMany.map.edges.push({ id: 'EX' + idx, from: 'NC06', to: 'N' + id, distance: 1.5, terrain: '平原', ford: false });
      bndTooMany.truth.countries[id] = {
        id: id, name: '邦' + idx, rulerName: '王' + idx, tier: 3, troops: 4200, population: 1000,
        foodStock: 9000, foodYield: 12000, expansionist: false, expansionTargetId: null, internalRisks: [], secretTokens: []
      };
      bndTooMany.truth.relations[id] = {};
      bndTooMany.truth.feuds[id] = [];
    }
    refreshPub(bndTooMany);
    list.push(bndTooMany);

    var bndWedgeLow = baseFn();
    bndWedgeLow._worldName = 'BND_2_WEDGES_W4';
    bndWedgeLow.truth.countries.C14.tier = 3;
    bndWedgeLow.map.edges.push({ id: 'EWL_1', from: 'NC04', to: 'NC13', distance: 1.5, terrain: '平原', ford: false });
    refreshPub(bndWedgeLow);
    list.push(bndWedgeLow);

    var bndWedge5 = baseFn();
    bndWedge5._worldName = 'BND_5_WEDGES_W4';
    bndWedge5.map.edges.push({ id: 'EW5_1', from: 'NC01', to: 'NC10', distance: 1.5, terrain: '平原', ford: false });
    bndWedge5.map.edges.push({ id: 'EW5_2', from: 'NC02', to: 'NC10', distance: 1.5, terrain: '平原', ford: false });
    bndWedge5.map.edges.push({ id: 'EW5_3', from: 'NC01', to: 'NC11', distance: 1.5, terrain: '平原', ford: false });
    bndWedge5.map.edges.push({ id: 'EW5_4', from: 'NC02', to: 'NC11', distance: 1.5, terrain: '平原', ford: false });
    refreshPub(bndWedge5);
    list.push(bndWedge5);

    var bndAvgEnemy = baseFn();
    bndAvgEnemy._worldName = 'BND_AVG_ENEMIES_W7';
    var mIds = Object.keys(bndAvgEnemy.truth.countries);
    var a;
    var b;
    for (a = 0; a < mIds.length; a += 1) {
      for (b = 0; b < mIds.length; b += 1) {
        if (a !== b) {
          bndAvgEnemy.truth.relations[mIds[a]][mIds[b]] = { hostile: true };
        }
      }
    }
    refreshPub(bndAvgEnemy);
    list.push(bndAvgEnemy);

    var bndExpHigh = baseFn();
    bndExpHigh._worldName = 'BND_EXP_8_W8';
    for (a = 0; a < 8; a += 1) {
      bndExpHigh.truth.countries[mIds[a]].expansionist = true;
    }
    refreshPub(bndExpHigh);
    list.push(bndExpHigh);

    var bndExpLow = baseFn();
    bndExpLow._worldName = 'BND_EXP_1_W8';
    bndExpLow.truth.countries.C02.expansionist = false;
    bndExpLow.truth.countries.C02.expansionTargetId = null;
    bndExpLow.truth.expansionist = { C01: ['C09'] };
    refreshPub(bndExpLow);
    list.push(bndExpLow);

    var bndWedgeC5C8 = baseFn();
    bndWedgeC5C8._worldName = 'BND_WEDGE_C5_C8_FAIL';
    bndWedgeC5C8.truth.relations.C01.C02 = {};
    bndWedgeC5C8.truth.relations.C02.C01 = {};
    bndWedgeC5C8.truth.feuds.C01 = [];
    bndWedgeC5C8.truth.feuds.C02 = [];
    bndWedgeC5C8.truth.relations.C14.C04 = { suzerain: true };
    bndWedgeC5C8.truth.relations.C04.C14 = { vassal: true, annexAmbition: true };
    bndWedgeC5C8.truth.countries.C14.internalRisks = [{ severity: 3, clueTag: 'risk_regent', summary: '權臣' }];
    bndWedgeC5C8.truth.countries.C14.foodYield = Math.round(bndWedgeC5C8.truth.countries.C14.population * 12 * 0.95);
    refreshPub(bndWedgeC5C8);
    list.push(bndWedgeC5C8);

    // P4_HOLD, P5_DETER, RISK_SEVERE, FORD_PENALTY
    var bndP4Weak = clone(globalScope.GameTestFixtures.getGoodWorlds()[2].world);
    bndP4Weak._worldName = 'BND_P4_HOLD_FAIL';
    bndP4Weak.truth.countries.C10.troops = 500;
    refreshPub(bndP4Weak);
    list.push(bndP4Weak);

    var bndP5Ratio = clone(globalScope.GameTestFixtures.getGoodWorlds()[1].world);
    bndP5Ratio._worldName = 'BND_P5_DETER_FAIL';
    bndP5Ratio.truth.countries.C01.troops = 14000;
    bndP5Ratio.truth.countries.C02.troops = 7000;
    bndP5Ratio.truth.relations.C14.C05 = {};
    bndP5Ratio.truth.relations.C05.C14 = {};
    refreshPub(bndP5Ratio);
    list.push(bndP5Ratio);

    var bndRiskLenient = baseFn();
    bndRiskLenient._worldName = 'BND_RISK_SEV2_C7';
    bndRiskLenient.truth.countries.C01.internalRisks = [{ severity: 2, clueTag: 'risk_regent', summary: '權臣漸大' }];
    bndRiskLenient.truth.feuds.C01 = [];
    bndRiskLenient.truth.feuds.C02 = [];
    bndRiskLenient.truth.feuds.C03 = [];
    bndRiskLenient.truth.feuds.C04 = [];
    bndRiskLenient.truth.feuds.C09 = [];
    Object.keys(bndRiskLenient.truth.relations).forEach(function (k1) {
      if (bndRiskLenient.truth.relations[k1].C01) {
        bndRiskLenient.truth.relations[k1].C01.feud = false;
      }
      if (bndRiskLenient.truth.relations.C01[k1]) {
        bndRiskLenient.truth.relations.C01[k1].feud = false;
      }
    });
    refreshPub(bndRiskLenient);
    list.push(bndRiskLenient);

    var bndFordBad = baseFn();
    bndFordBad._worldName = 'BND_FORD_ISOLATED_C9';
    bndFordBad.map.edges.forEach(function (e) {
      if (e.from === 'NC13' || e.to === 'NC13') {
        e.terrain = '河川';
        e.ford = true;
        e.distance = 1.75;
      }
    });
    refreshPub(bndFordBad);
    list.push(bndFordBad);

    return list;
  }

  globalScope.GameTestBoundaryFixtures = {
    getBoundaryWorlds: getBoundaryWorlds
  };
})(window);
