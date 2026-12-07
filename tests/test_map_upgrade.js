/**
 * tests/test_map_upgrade.js
 * 測試 28（D-029 地圖升級全項驗證）：
 * 1. 每個節點都落在自己的分區格內；
 * 2. 同種子重畫兩次的 SVG 字串完全相同；
 * 3. worldHash 前後不變（記錄實際數值）；
 * 4. 地圖輸入資料零真相鍵；
 * 5. 200 種子各渲染一次不拋錯，記錄平均與最大耗時；
 * 6. 國名與國都名零重疊（以文字外框檢查）；
 * 7. 遠方國家叛變後、傳報抵達前，地圖看不到新國；抵達當月之後才看得到。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function checkMandatoryOverlap(labels) {
    var mand = labels.filter(function (l) {
      return l.visible && (l.kind === 'country' || l.kind === 'capital');
    });
    var overlaps = 0;
    var i;
    var j;
    for (i = 0; i < mand.length; i += 1) {
      for (j = i + 1; j < mand.length; j += 1) {
        if (Game.MapGeom.boxesOverlap(mand[i].bbox, mand[j].bbox, 0)) {
          overlaps += 1;
        }
      }
    }
    return { overlaps: overlaps, mandatoryCount: mand.length };
  }

  function hasAnyTruthKey(obj) {
    var baseLeak = Game.Balance._public.scanObjectForTruthLeaks(obj, []);
    var courtLeak = Game.Turn._validate.scanCourtKeys(obj, Game.Court.DEFAULT_CONST.COURT_TRUTH_ONLY_KEYS);
    var defLeak = Game.Turn._validate.scanCourtKeys(obj, ['defense']);
    return baseLeak || courtLeak || defLeak;
  }

  function testDistantRebellionPerception() {
    var B = Game.Balance.DEFAULT_CONST;
    var T = Game.Turn.DEFAULT_CONST;
    var CT = Game.Court.DEFAULT_CONST;
    var Cal = Game.Turn._calendar;

    var gen = Game.WorldGen.generatePlayableWorld('MAP_PERCEPT_SEED_01', B);
    if (!gen.ok || !gen.world) {
      return { pass: false, detail: '世界生成失敗' };
    }
    var world = gen.world;
    var majorIds = Object.keys(world.public.countries).sort();
    var playerCid = majorIds[0];
    var state = Game.Turn.initDynamicState(world, playerCid, B, T);
    var travelCache = Cal.buildPlayerTravelCache(world, playerCid, B);

    // 挑選一個與玩家距離 >= 2 個月情報延遲且擁有非國都節點的遠方國家
    var farCid = null;
    var farDelay = 0;
    var farFiefId = null;
    var i;
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      if (cid === playerCid) { continue; }
      var d = Cal.computeIntelDelayMonths(playerCid, cid, null, null, travelCache, T);
      var nonCaps = world.map.nodes.filter(function (n) { return n.owner === cid && n.type !== '都'; });
      if (d >= 2 && nonCaps.length > 0 && d > farDelay) {
        farDelay = d;
        farCid = cid;
        farFiefId = nonCaps[0].id;
      }
    }
    if (!farCid) {
      return { pass: false, detail: '找不到延遲 >= 2 月且具封地之遠方國家' };
    }

    var farCourt = state.court.countries[farCid];
    var rebelMin = farCourt.ministers.filter(function (m) { return m.status === 'active'; })[0];
    rebelMin.fiefNodeIds = [farFiefId];
    rebelMin.troopShare = 35;

    var curAbs = state.absMonth;
    var curYM = Cal.fromAbsMonth(curAbs, B);
    var splitRng = Game.RNG.createRng(world.meta.actualSeed).fork('test28_split');
    var splitRes = Game.Court._rebelSplit.executeSecessionSplit(
      state, world, farCid, rebelMin, curYM.year, curYM.month, curAbs, travelCache, splitRng, B, T, CT
    );
    if (!splitRes) {
      return { pass: false, detail: '遠方割據建國失敗' };
    }

    var newCid = splitRes.newCountryId;
    var newName = splitRes.newCountryName;
    var seqRef = { next: state.nextEventSeq };
    var ev = Game.Turn._events.createTruthEvent({
      type: T.EVENT_TYPES.REBELLION,
      year: curYM.year,
      month: curYM.month,
      absMonth: curAbs,
      countryId: farCid,
      secondaryCountryId: newCid,
      nodeId: splitRes.capitalNodeId,
      severity: 3,
      cause: ['測試構造遠方割據'],
      truthData: { rebelMode: 'secession', splitNodeIds: splitRes.splitNodeIds },
      extraPublicData: { rebelMode: 'secession', rebelName: rebelMin.name }
    }, world, state, playerCid, travelCache, seqRef, B, T);
    state.truthEvents.push(ev);
    state.nextEventSeq = seqRef.next;

    var delayMonths = ev.delayMonths;
    var arriveAbs = ev.arriveAbsMonth;

    // 1. 傳報抵達前（發生當月與延遲期間）：認知地圖不應看到新國，該節點仍顯示原宗主
    var beforeHiddenOk = delayMonths >= 2;
    var checkAbs;
    for (checkAbs = curAbs; checkAbs < arriveAbs; checkAbs += 1) {
      var ymPre = Cal.fromAbsMonth(checkAbs, B);
      Game.Turn._intel.deliverArrivingIntel(state, world, playerCid, ymPre.year, ymPre.month, checkAbs, B, T);
      var preMap = Game.Court._view.buildPerceivedMapView(world, state, playerCid);
      var hasNewPre = preMap.nodes.some(function (n) { return n.owner === newCid || n.ownerName === newName; });
      if (hasNewPre) { beforeHiddenOk = false; }
    }

    // 2. 傳報抵達當月：認知地圖應立即出現新國及其新色、新名與新國都
    var ymArr = Cal.fromAbsMonth(arriveAbs, B);
    Game.Turn._intel.deliverArrivingIntel(state, world, playerCid, ymArr.year, ymArr.month, arriveAbs, B, T);
    var postMap = Game.Court._view.buildPerceivedMapView(world, state, playerCid);
    var newNodesPost = postMap.nodes.filter(function (n) { return n.owner === newCid && n.ownerName === newName; });
    var afterVisibleOk = newNodesPost.length === splitRes.splitNodeIds.length &&
      newNodesPost.some(function (n) { return n.id === splitRes.capitalNodeId && n.type === '都'; });

    // 3. 驗證叛變新國可正確渲染且無真相鍵
    var postSvg = Game.UI.buildMapSvgString(postMap, {
      seed: world.meta.actualSeed,
      playerCountryId: playerCid,
      selectedCountryId: newCid
    });
    var renderNewOk = postSvg.svgString.indexOf(newName) !== -1 &&
      postSvg.svgString.indexOf('id="map-player-highlight"') !== -1 &&
      postSvg.svgString.indexOf('id="map-selected-highlight"') !== -1 &&
      !hasAnyTruthKey(postMap);

    return {
      pass: beforeHiddenOk && afterVisibleOk && renderNewOk,
      farCountryId: farCid,
      newCountryId: newCid,
      newCountryName: newName,
      delayMonths: delayMonths,
      beforeHiddenOk: beforeHiddenOk,
      afterVisibleOk: afterVisibleOk,
      renderNewOk: renderNewOk
    };
  }

  function runTest28MapUpgradeAsync(onProgress, onComplete) {
    var B = Game.Balance.DEFAULT_CONST;
    var totalSeeds = 200;

    // 1. 基準世界：worldHash 前後不變、SVG 雙重重畫一致、零真相鍵
    var baseSeed = 'CHUNQIU_001';
    var genBase = Game.WorldGen.generatePlayableWorld(baseSeed, B);
    var hashBefore = Game.Serialize.crc32(Game.Serialize.canonicalStringify(genBase.world));

    var baseMap = Game.Serialize.deepClone(genBase.world.public.mapView);
    var firstCid = Object.keys(genBase.world.public.countries).sort()[0];
    var zeroTruthKeysOk = !hasAnyTruthKey(baseMap);

    var svgA = Game.UI.buildMapSvgString(baseMap, { seed: genBase.world.meta.actualSeed, selectedCountryId: firstCid });
    var svgB = Game.UI.buildMapSvgString(baseMap, { seed: genBase.world.meta.actualSeed, selectedCountryId: firstCid });
    var svgDetOk = svgA.svgString.length > 500 && svgA.svgString === svgB.svgString;

    var genAfter = Game.WorldGen.generatePlayableWorld(baseSeed, B);
    var hashAfter = Game.Serialize.crc32(Game.Serialize.canonicalStringify(genAfter.world));
    var worldHashUnchanged = hashBefore === hashAfter;

    // 2. 遠方叛變認知延遲驗證
    var perceptionRes = testDistantRebellionPerception();

    // 3. 200 種子批量渲染、點落格檢驗、國名國都零重疊與耗時統計
    var idx = 0;
    var renderErrors = 0;
    var nodeOutsideCount = 0;
    var totalNodesChecked = 0;
    var overlapSeeds = 0;
    var totalOverlaps = 0;
    var totalMs = 0;
    var maxMs = 0;
    var batchSize = 20;

    function step() {
      var end = Math.min(totalSeeds, idx + batchSize);
      for (; idx < end; idx += 1) {
        var sName = 'MAP28_SEED_' + String(idx + 1);
        var res = Game.WorldGen.generatePlayableWorld(sName, B);
        if (!res.ok || !res.world) {
          renderErrors += 1;
          continue;
        }
        var mv = res.world.public.mapView;
        if (hasAnyTruthKey(mv)) {
          zeroTruthKeysOk = false;
        }
        try {
          var t0 = performance.now();
          var built = Game.UI.buildMapSvgString(mv, { seed: res.world.meta.actualSeed });
          var dt = performance.now() - t0;
          totalMs += dt;
          if (dt > maxMs) { maxMs = dt; }

          var k;
          for (k = 0; k < mv.nodes.length; k += 1) {
            var nd = mv.nodes[k];
            totalNodesChecked += 1;
            var poly = built.scene.cellByNodeId[nd.id];
            if (!Game.MapGeom.pointInPolygon(nd.x, nd.y, poly, 1e-4)) {
              nodeOutsideCount += 1;
            }
          }
          var ov = checkMandatoryOverlap(built.scene.labels);
          if (ov.overlaps > 0) {
            overlapSeeds += 1;
            totalOverlaps += ov.overlaps;
          }
        } catch (err) {
          renderErrors += 1;
        }
      }
      if (typeof onProgress === 'function') {
        onProgress(idx, totalSeeds);
      }
      if (idx < totalSeeds) {
        setTimeout(step, 0);
        return;
      }

      var avgMs = totalSeeds > 0 ? totalMs / totalSeeds : 0;
      var allNodesInCellOk = totalNodesChecked > 0 && nodeOutsideCount === 0;
      var zeroOverlapOk = totalOverlaps === 0 && overlapSeeds === 0;
      var batch200Ok = renderErrors === 0;
      var pass = allNodesInCellOk && svgDetOk && worldHashUnchanged && zeroTruthKeysOk &&
        batch200Ok && zeroOverlapOk && perceptionRes.pass;

      onComplete({
        pass: pass,
        allNodesInCellOk: allNodesInCellOk,
        totalNodesChecked: totalNodesChecked,
        nodeOutsideCount: nodeOutsideCount,
        svgDetOk: svgDetOk,
        worldHashUnchanged: worldHashUnchanged,
        worldHashBefore: hashBefore,
        worldHashAfter: hashAfter,
        zeroTruthKeysOk: zeroTruthKeysOk,
        batch200Ok: batch200Ok,
        renderErrors: renderErrors,
        avgMs: avgMs,
        maxMs: maxMs,
        zeroOverlapOk: zeroOverlapOk,
        overlapSeeds: overlapSeeds,
        totalOverlaps: totalOverlaps,
        perception: perceptionRes
      });
    }

    step();
  }

  globalScope.GameTestMapUpgrade = {
    runTest28MapUpgradeAsync: runTest28MapUpgradeAsync
  };
})(window);
