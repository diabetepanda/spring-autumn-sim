/**
 * tests/test_phase4app_ui_map.js
 * 4A++ 自動化測試 47 與 48（第 3 輪續加測試 49）：
 * - 測試 47（D-039）：朝廷陣營分欄與外交五欄（只讀 perception、每張大臣卡恩怨 ≤2 條、他國未抵達事件為「不詳」、抵達後才顯、零真相外洩）
 * - 測試 48（D-040）：外交頁國家資訊卡（鄰國→盟友→敵國排序＋遠方／不詳收合、最近變化原因 ≤24 字、粗略國力僅依認知城數、對鄰國盟友無情報標「不詳」、玩家外交命令即時更新原因、零真相外洩）
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function withMemDriver(fn) {
    var prev = Game.Storage.getDriver();
    var store = {};
    var driver = {
      save: function (k, v) { store[k] = v; },
      load: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      exists: function (k) { return Object.prototype.hasOwnProperty.call(store, k); },
      remove: function (k) { delete store[k]; }
    };
    Game.Storage.setDriver(driver);
    try { return fn(store); } finally { Game.Storage.setDriver(prev); }
  }

  function hasAnyTruthLeak(obj) {
    var CT = Game.Court.DEFAULT_CONST;
    var W = Game.War.DEFAULT_CONST;
    var EC = Game.Exp4ap.DEFAULT_CONST;
    var l1 = Game.Balance._public.scanObjectForTruthLeaks(obj, []);
    var l2 = Game.Turn._validate.scanCourtKeys(obj, CT.COURT_TRUTH_ONLY_KEYS);
    var l3 = Game.Turn._validate.scanCourtKeys(obj, W.WAR_TRUTH_ONLY_KEYS);
    var l4 = Game.Turn._validate.scanCourtKeys(obj, EC.MEMORIAL_TRUTH_ONLY_KEYS);
    var raw = JSON.stringify(obj);
    var forbidden = ['奸臣', '間諜', '細作', '外忠內奸', '真人才', '騙子'];
    var hasForb = forbidden.some(function (w) { return raw.indexOf(w) !== -1; });
    return l1 || l2 || l3 || l4 || hasForb;
  }

  function runTest47RelationsColumns() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var EC2 = Game.Exp4app.DEFAULT_CONST;

    var sessionRes = withMemDriver(function () {
      Game.Session.generateWorld('REL_COLS_47');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      Game.Session.openAudience();
      var av = Game.Session.getAudienceView();
      if (av && av.items && av.items.length > 0) {
        Game.Session.decideAudienceItem(av.items[0].id, 'approve');
      }
      Game.Session.closeAudience();

      var cc = Game.Session.getCourtColumnsView();
      var dc = Game.Session.getDiplomacyColumnsView();
      var totalMembers = 0;
      var maxTiesOk = true;
      (cc.columns || []).forEach(function (col) {
        col.members.forEach(function (m) {
          totalMembers += 1;
          if ((m.majorTies || []).length > EC2.COURT_COL_MAX_TIES) { maxTiesOk = false; }
        });
      });
      var courtOk = Boolean(cc && cc.columns.length >= 1 && totalMembers === cc.totalActive && maxTiesOk);
      var fiveColsOk = Boolean(dc && dc.columns.length === 5 &&
        dc.columns[0].id === 'allied' && dc.columns[1].id === 'friendly' &&
        dc.columns[2].id === 'neutral_unknown' && dc.columns[3].id === 'wary' && dc.columns[4].id === 'hostile_war');
      var isoOk = !hasAnyTruthLeak(cc) && !hasAnyTruthLeak(dc);
      return { courtOk: courtOk, fiveColsOk: fiveColsOk, isoOk: isoOk };
    });

    // 驗證他國之間未抵達事件於外交五欄標「不詳」，抵達後才顯示交戰
    var world = Game.WorldGen.generatePlayableWorld('REL_COLS_DELAY_47', B).world;
    var pid = Object.keys(world.truth.countries).sort()[0];
    var st = Game.Turn.initDynamicState(world, pid, B, T);
    var cache = Game.Turn._calendar.buildPlayerTravelCache(world, pid, B);
    var majors = Object.keys(world.truth.countries).sort().filter(function (x) { return x !== pid; });
    var pairA = null;
    var pairB = null;
    var delayM = 0;
    var i, j;
    for (i = 0; i < majors.length && !pairA; i += 1) {
      var dA = Game.Turn._calendar.computeIntelDelayMonths(pid, majors[i], null, null, cache, T);
      if (dA < 2) { continue; }
      for (j = i + 1; j < majors.length; j += 1) {
        if (!st.perception.diplomacyEdges[Game.Exp4ap._rel.pairKey(majors[i], majors[j])]) {
          pairA = majors[i]; pairB = majors[j]; delayM = dA; break;
        }
      }
    }
    var delayOk = true;
    if (pairA && pairB) {
      st = Game.Turn.stepOneMonth(world, st, pid, B, T, {
        travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true,
        injectEvents: [{ type: T.EVENT_TYPES.WAR_DECLARED, countryId: pairA, secondaryCountryId: pairB, severity: 2, cause: ['測試宣戰'] }]
      }).nextState;
      var beforeCols = Game.Exp4app._relCols.buildDiplomacyColumnsView(world, st, pid, EC2);
      var findCountry = function (view, cid) {
        var found = null;
        view.columns.forEach(function (col) {
          col.countries.forEach(function (c) { if (c.id === cid) { found = c; } });
        });
        return found;
      };
      var cBefore = findCountry(beforeCols, pairA);
      var hiddenBefore = Boolean(cBefore && !cBefore.knownOthers.some(function (ko) { return ko.targetId === pairB; }));
      var k;
      for (k = 1; k <= delayM; k += 1) {
        st = Game.Turn.stepOneMonth(world, st, pid, B, T, { travelCache: cache, suppressRandomEvents: true, suppressFamineCheck: true }).nextState;
      }
      var afterCols = Game.Exp4app._relCols.buildDiplomacyColumnsView(world, st, pid, EC2);
      var cAfter = findCountry(afterCols, pairA);
      var shownAfter = Boolean(cAfter && cAfter.knownOthers.some(function (ko) { return ko.targetId === pairB && ko.status === 'war'; }));
      delayOk = hiddenBefore && shownAfter;
    }

    return {
      pass: sessionRes.courtOk && sessionRes.fiveColsOk && sessionRes.isoOk && delayOk,
      courtOk: sessionRes.courtOk, fiveColsOk: sessionRes.fiveColsOk, isoOk: sessionRes.isoOk, delayOk: delayOk
    };
  }

  function runTest48DiplomacyCards() {
    var EC2 = Game.Exp4app.DEFAULT_CONST;
    return withMemDriver(function () {
      Game.Session.generateWorld('DIP_CARDS_48');
      var pid = Game.Session.getPublicCountryList()[0].id;
      Game.Session.confirmSelectCountry(pid);
      var dc = Game.Session.getDiplomacyCardsView();
      if (!dc) { return { pass: false }; }

      // 1. 排序檢查：primary 中 groupOrder 非遞減（0 鄰國 → 1 盟友 → 2 敵國），collapsed 全為 3（遠方／不詳）
      var orderOk = true;
      var i;
      for (i = 1; i < dc.primary.length; i += 1) {
        if (dc.primary[i].groupOrder < dc.primary[i - 1].groupOrder) { orderOk = false; }
      }
      var collapsedOk = dc.collapsed.every(function (c) { return c.groupOrder === 3 && !c.isBordering && !c.allied && !c.atWar; });

      // 2. 欄位完整性、原因 ≤ 24 字、粗略國力僅強／中／弱、零真相鍵
      var allCards = dc.primary.concat(dc.collapsed);
      var fieldsOk = allCards.every(function (c) {
        return c.recentReason.length <= EC2.DIPLOMACY_REASON_MAX_CHARS &&
          ['強', '中', '弱'].indexOf(c.powerGrade) !== -1 &&
          typeof c.isBordering === 'boolean' &&
          Array.isArray(c.attitudesToRelevant) &&
          c.attitudesToRelevant.every(function (a) { return typeof a.statusLabel === 'string' && a.statusLabel.length > 0; });
      });
      var isoOk = !hasAnyTruthLeak(dc);

      // 3. 玩家宣戰後立即更新關係與原因
      var target = allCards.filter(function (c) { return c.declareWar && c.declareWar.ok; })[0];
      var warSyncOk = true;
      if (target) {
        var res = Game.Session.executeStateCommand({ type: 'DECLARE_WAR', targetCountryId: target.countryId });
        var dc2 = Game.Session.getDiplomacyCardsView();
        var updated = dc2.primary.concat(dc2.collapsed).filter(function (c) { return c.countryId === target.countryId; })[0];
        warSyncOk = res.ok && Boolean(updated && updated.atWar && updated.relationStatus === 'war' && updated.recentReason.indexOf('宣戰') !== -1);
      }

      return {
        pass: orderOk && collapsedOk && fieldsOk && isoOk && warSyncOk,
        orderOk: orderOk, collapsedOk: collapsedOk, fieldsOk: fieldsOk, isoOk: isoOk, warSyncOk: warSyncOk,
        primaryCount: dc.primary.length, collapsedCount: dc.collapsed.length
      };
    });
  }

  function runTest49MapPlatesAndMarch() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var EC2 = Game.Exp4app.DEFAULT_CONST;
    var seeds = ['MAP_PLATE_49_A', 'MAP_PLATE_49_B', 'MAP_PLATE_49_C'];
    var totalSamples = 0;
    var coveredSamples = 0;
    var onePlatePerCityOk = true;
    var minorSolidOk = true;
    var fogOk = true;
    var marchSvgOk = true;
    var isoOk = true;

    seeds.forEach(function (seed) {
      var w = Game.WorldGen.generatePlayableWorld(seed, B).world;
      var pid = Object.keys(w.truth.countries).sort()[0];
      var st = Game.Turn.initDynamicState(w, pid, B, T);
      var pMap = Game.Court._mapView.buildPerceivedMapView(w, st, pid);
      if (hasAnyTruthLeak(pMap)) { isoOk = false; }
      var scene = Game.MapGeom.buildMapScene(pMap, { seed: w.meta.actualSeed });
      if (!scene.plates || scene.plates.length !== pMap.nodes.length) { onePlatePerCityOk = false; }

      var i;
      for (i = 0; i < scene.plates.length; i += 1) {
        var pl = scene.plates[i];
        if (!pl.poly || pl.poly.length < 3 || !Game.MapGeom.pointInPolygon(pl.x, pl.y, pl.poly, 1e-3)) {
          onePlatePerCityOk = false;
        }
        if (!pl.isMajor && pl.intelKnown && (!pl.fillColor || pl.fillColor === '#B8B0A0')) {
          minorSolidOk = false;
        }
        if (!pl.intelKnown && (pl.fillColor !== EC2.MAP_FOG_FILL || pl.nodeName !== '不詳')) {
          fogOk = false;
        }
      }

      // 網格取樣驗證地圖外框 [0, width]×[0, height] 100% 覆蓋、無空白
      var gx, gy;
      var cols = 40;
      var rows = 28;
      for (gx = 0; gx <= cols; gx += 1) {
        var px = (scene.width * gx) / cols;
        for (gy = 0; gy <= rows; gy += 1) {
          var py = (scene.height * gy) / rows;
          totalSamples += 1;
          var hit = false;
          for (i = 0; i < scene.plates.length; i += 1) {
            if (Game.MapGeom.pointInPolygon(px, py, scene.plates[i].poly, 1e-2)) { hit = true; break; }
          }
          if (hit) { coveredSamples += 1; }
        }
      }

      // 驗證行軍高亮與路線預覽 SVG 輸出
      var foreignNode = pMap.nodes.filter(function (n) { return n.owner !== pid && n.intelKnown; })[0];
      var capId = Game.War._util.capitalOf(st, pid);
      if (foreignNode && capId && Game.UI && Game.UI.buildMapSvgString) {
        var rts = Game.War._routes.routeOptions(w, capId, foreignNode.id, st.month, B, T, Game.War.DEFAULT_CONST);
        var path = rts[0] ? rts[0].path : [capId, foreignNode.id];
        var built = Game.UI.buildMapSvgString(pMap, {
          seed: w.meta.actualSeed, playerCountryId: pid,
          marchTargetNodeId: foreignNode.id, marchRouteNodeIds: path
        });
        if (built.svgString.indexOf('id="map-march-preview"') === -1) { marchSvgOk = false; }
      }
    });

    var coveragePct = totalSamples > 0 ? Number(((coveredSamples / totalSamples) * 100).toFixed(2)) : 0;
    var fullCoverOk = totalSamples > 0 && coveredSamples === totalSamples;
    return {
      pass: fullCoverOk && onePlatePerCityOk && minorSolidOk && fogOk && marchSvgOk && isoOk,
      coveragePct: coveragePct,
      coveredSamples: coveredSamples,
      totalSamples: totalSamples,
      onePlatePerCityOk: onePlatePerCityOk,
      minorSolidOk: minorSolidOk,
      fogOk: fogOk,
      marchSvgOk: marchSvgOk,
      isoOk: isoOk
    };
  }

  globalScope.GameTestPhase4appUiMap = {
    runTest47RelationsColumns: runTest47RelationsColumns,
    runTest48DiplomacyCards: runTest48DiplomacyCards,
    runTest49MapPlatesAndMarch: runTest49MapPlatesAndMarch
  };
})(window);
