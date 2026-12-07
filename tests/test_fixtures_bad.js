/**
 * tests/test_fixtures_bad.js
 * 手工固定 13 個壞世界（B1~B13）與 B13 誤將自身算進預留的錯誤算法計算函式。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function buildB13World() {
    var nodes = [
      { id: 'NA', name: '郇都', owner: 'CA', type: '都', x: 300, y: 350, defense: 1 },
      { id: 'NC', name: '邠都', owner: 'CC', type: '都', x: 500, y: 350, defense: 1 }
    ];
    var edges = [
      { id: 'E1', from: 'NA', to: 'NC', distance: 1.5, terrain: '平原', ford: false }
    ];
    var truthCountries = {
      CA: {
        id: 'CA',
        name: '郇',
        rulerName: '公孫桓',
        tier: 1,
        troops: 10000,
        population: 2000,
        foodStock: 20000,
        foodYield: 30000,
        expansionist: true,
        expansionTargetId: 'CC',
        internalRisks: [{ severity: 3, clueTag: 'risk_regent', summary: '卿大夫專權' }],
        secretTokens: ['__B13_A__']
      },
      CC: {
        id: 'CC',
        name: '邠',
        rulerName: '百里平',
        tier: 4,
        troops: 3800,
        population: 700,
        foodStock: 7000,
        foodYield: 10500,
        expansionist: false,
        expansionTargetId: null,
        internalRisks: [],
        secretTokens: ['__B13_C__']
      }
    };
    var world = {
      meta: { inputSeed: 'B13', actualSeed: 'B13', attempt: 0, generatorVersion: '1.0.0' },
      map: { width: 1000, height: 700, nodes: nodes, edges: edges },
      truth: {
        countries: truthCountries,
        minorStates: {},
        relations: {
          CA: { CC: { hostile: true, feud: true } },
          CC: { CA: { hostile: true, feud: true } }
        },
        feuds: { CA: ['CC'], CC: ['CA'] },
        expansionist: { CA: ['CC'] }
      },
      public: null
    };
    var seeds = [{ id: 'CA', color: '#8B3A3A' }, { id: 'CC', color: '#2F5D62' }];
    world.public = Game.StateProfile.buildPublicWorld(world, seeds, Game.RNG.createRng('B13_P'), Game.Balance.DEFAULT_CONST);
    return world;
  }

  function getBadWorlds() {
    var baseFn = globalScope.GameTestFixtures.buildCleanBaseWorld;
    var rebuildPublic = globalScope.GameTestFixtures.rebuildPublic;
    var list = [];

    var b1 = baseFn();
    b1.truth.countries.C05.foodStock = 0;
    b1.truth.countries.C05.foodYield = 100;
    rebuildPublic(b1);
    list.push({ id: 'B1', name: 'B1 斷糧', world: b1, expect: { mode: 'all', ids: ['C3', 'C4'] } });

    var b2 = baseFn();
    b2.map.edges.push({ id: 'EB2_1', from: 'NC01', to: 'NC13', distance: 1.5, terrain: '平原', ford: false });
    b2.map.edges.push({ id: 'EB2_2', from: 'NC02', to: 'NC13', distance: 1.5, terrain: '平原', ford: false });
    b2.map.edges.push({ id: 'EB2_3', from: 'NC03', to: 'NC13', distance: 1.5, terrain: '平原', ford: false });
    b2.truth.relations.C09.C13 = {};
    b2.truth.relations.C13.C09 = {};
    b2.truth.relations.C01.C13 = { hostile: true };
    b2.truth.relations.C02.C13 = { hostile: true };
    b2.truth.relations.C03.C13 = { hostile: true };
    b2.truth.relations.C01.C02 = {};
    b2.truth.relations.C02.C01 = {};
    b2.truth.relations.C02.C03 = {};
    b2.truth.relations.C03.C02 = {};
    b2.truth.relations.C01.C03 = {};
    b2.truth.relations.C03.C01 = {};
    b2.truth.feuds.C01 = [];
    b2.truth.feuds.C02 = [];
    b2.truth.feuds.C03 = [];
    b2.truth.countries.C13.troops = 900;
    rebuildPublic(b2);
    list.push({ id: 'B2', name: 'B2 四面楚歌', world: b2, expect: { mode: 'all', ids: ['C2', 'C5'] } });

    var b3 = baseFn();
    b3.truth.countries.C01.troops = 18000;
    b3.truth.countries.C09.troops = 1800;
    b3.truth.relations.C02.C01 = {};
    b3.truth.relations.C03.C01 = {};
    b3.truth.relations.C04.C01 = {};
    b3.truth.feuds.C02 = [];
    b3.truth.feuds.C03 = [];
    b3.truth.feuds.C04 = [];
    b3.truth.relations.C09.C04 = {};
    b3.truth.relations.C04.C09 = {};
    b3.truth.relations.C01.C09 = { hostile: true };
    rebuildPublic(b3);
    list.push({ id: 'B3', name: 'B3 單一巨獸', world: b3, expect: { mode: 'all', ids: ['C1'] } });

    var b4 = baseFn();
    b4.truth.countries.C01.internalRisks = [];
    b4.truth.countries.C01.foodYield = Math.round(b4.truth.countries.C01.population * 12 * 1.6);
    b4.truth.relations.C02.C01 = {};
    b4.truth.relations.C03.C01 = {};
    b4.truth.relations.C04.C01 = {};
    b4.truth.relations.C09.C01 = {};
    b4.truth.feuds.C01 = [];
    b4.truth.feuds.C02 = [];
    b4.truth.feuds.C03 = [];
    b4.truth.feuds.C04 = [];
    b4.truth.feuds.C09 = [];
    b4.truth.relations.C01.C06 = { alliance: true, effective: true };
    b4.truth.relations.C06.C01 = { alliance: true, effective: true, friendly: true };
    b4.map.edges = b4.map.edges.filter(function (e) {
      return e.from !== 'NC01' && e.to !== 'NC01';
    });
    b4.map.edges.push({ id: 'EB4_1', from: 'NC01', to: 'NC06', distance: 1.5, terrain: '關隘', ford: false });
    b4.map.edges.push({ id: 'EB4_2', from: 'NC01', to: 'NM01', distance: 1.5, terrain: '平原', ford: false });
    rebuildPublic(b4);
    list.push({ id: 'B4', name: 'B4 純好牌', world: b4, expect: { mode: 'any', ids: ['C7', 'C8'] } });

    var b5 = baseFn();
    b5.map.edges.forEach(function (e) {
      if (e.from === 'NC13' || e.to === 'NC13') {
        e.distance = 12;
      }
    });
    rebuildPublic(b5);
    list.push({ id: 'B5', name: 'B5 孤島', world: b5, expect: { mode: 'all', ids: ['C9'] } });

    var b6 = baseFn();
    b6.truth.relations.C09.C13 = { alliance: true, effective: false };
    b6.truth.relations.C13.C09 = { alliance: true, effective: false };
    b6.truth.relations.C08.C13 = {};
    b6.truth.relations.C13.C08 = {};
    b6.map.edges = b6.map.edges.filter(function (e) {
      return e.from !== 'NC13' && e.to !== 'NC13';
    });
    b6.map.edges.push({ id: 'EB6_1', from: 'NC13', to: 'NC09', distance: 1.5, terrain: '平原', ford: false });
    b6.map.edges.push({ id: 'EB6_2', from: 'NC13', to: 'NM06', distance: 1.5, terrain: '平原', ford: false });
    b6.truth.minorStates.M06.protectorId = 'C01';
    b6.truth.minorStates.M06.protectorSincere = true;
    b6.truth.relations.C09.C13.hostile = false;
    rebuildPublic(b6);
    list.push({ id: 'B6', name: 'B6 假盟約', world: b6, expect: { mode: 'all', ids: ['C5'] } });

    var b7 = baseFn();
    b7.truth.countries.C01.troops = 50000;
    rebuildPublic(b7);
    list.push({ id: 'B7', name: 'B7 開局霸主', world: b7, expect: { mode: 'all', ids: ['W5'] } });

    var b8 = baseFn();
    Object.keys(b8.truth.relations).forEach(function (k1) {
      Object.keys(b8.truth.relations[k1]).forEach(function (k2) {
        b8.truth.relations[k1][k2].hostile = false;
        b8.truth.relations[k1][k2].feud = false;
      });
    });
    Object.keys(b8.truth.feuds).forEach(function (k) {
      b8.truth.feuds[k] = [];
    });
    rebuildPublic(b8);
    list.push({ id: 'B8', name: 'B8 太平盛世', world: b8, expect: { mode: 'all', ids: ['W6'] } });

    var b9 = baseFn();
    b9.public.countries.C01.clueTags = b9.public.countries.C01.clueTags.filter(function (tag) {
      return tag !== 'risk_regent';
    });
    list.push({ id: 'B9', name: 'B9 隱形殺機', world: b9, expect: { mode: 'all', ids: ['V1'] } });

    var b10 = baseFn();
    b10.public.countries.C05.relations.push({
      targetId: 'C09',
      targetName: '邿',
      type: 'alliance',
      label: '與邿國訂有盟約'
    });
    list.push({ id: 'B10', name: 'B10 公開說謊', world: b10, expect: { mode: 'all', ids: ['V2'] } });

    var b11 = baseFn();
    var keepIds = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09', 'C14'];
    Object.keys(b11.truth.countries).forEach(function (id) {
      if (keepIds.indexOf(id) === -1) {
        delete b11.truth.countries[id];
        delete b11.public.countries[id];
      }
    });
    b11.map.nodes = b11.map.nodes.filter(function (n) {
      return keepIds.indexOf(n.owner) !== -1 || n.owner.indexOf('M') === 0;
    });
    b11.map.edges = b11.map.edges.filter(function (e) {
      var hasFrom = b11.map.nodes.some(function (n) { return n.id === e.from; });
      var hasTo = b11.map.nodes.some(function (n) { return n.id === e.to; });
      return hasFrom && hasTo;
    });
    list.push({ id: 'B11', name: 'B11 國家太少', world: b11, expect: { mode: 'all', ids: ['W0'] } });

    var b12 = baseFn();
    b12.public.countries.C05.ambitionLevel = 'SECRET_99';
    list.push({ id: 'B12', name: 'B12 真相外洩', world: b12, expect: { mode: 'all', ids: ['V3'] } });

    list.push({ id: 'B13', name: 'B13 自己算自己（邊界構造）', world: buildB13World(), expect: { mode: 'all', ids: ['C1'] } });

    return list;
  }

  function computeB13WrongC1(b13World, C) {
    var ca = b13World.truth.countries.CA;
    var cc = b13World.truth.countries.CC;
    var wrongCommit = Math.max(ca.troops * C.MIN_COMMIT_RATE, ca.troops - C.RESERVE_RATE * cc.troops);
    var defC = cc.troops * 1 * (1 + C.TERRAIN_DEFENSE_BONUS * 0);
    return wrongCommit / defC;
  }

  globalScope.GameTestFixtures = globalScope.GameTestFixtures || {};
  globalScope.GameTestFixtures.getBadWorlds = getBadWorlds;
  globalScope.GameTestFixtures.computeB13WrongC1 = computeB13WrongC1;
})(window);
