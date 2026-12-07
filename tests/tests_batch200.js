/**
 * tests/tests_batch200.js
 * 200 個種子批量測試模組：支援瀏覽器分批非同步執行（避免單次阻塞過久）與統計彙整。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game;

  function median(sortedArr) {
    if (!sortedArr.length) {
      return 0;
    }
    var mid = Math.floor(sortedArr.length / 2);
    if (sortedArr.length % 2 === 0) {
      return (sortedArr[mid - 1] + sortedArr[mid]) / 2;
    }
    return sortedArr[mid];
  }

  function runBatch200Async(totalSeeds, onProgress, onComplete) {
    var C = Game.Balance.DEFAULT_CONST;
    var passCount = 0;
    var failCount = 0;
    var regenAttemptsList = [];
    var tierDist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    var failIdCounts = {};
    var numericBuckets = {};
    var mapChecks200 = [];
    var chunkSize = 20;
    var currentIndex = 0;

    function pushNum(id, val) {
      if (typeof val !== 'number' || !isFinite(val)) {
        return;
      }
      if (!numericBuckets[id]) {
        numericBuckets[id] = [];
      }
      numericBuckets[id].push(val);
    }

    function stepChunk() {
      var end = Math.min(totalSeeds, currentIndex + chunkSize);
      var i;
      for (i = currentIndex; i < end; i += 1) {
        var seed = 'BATCH_200_SEED_' + String(i + 1);
        var res = Game.WorldGen.generatePlayableWorld(seed, C);

        var h;
        for (h = 0; h < res.attemptHistory.length; h += 1) {
          var hist = res.attemptHistory[h];
          if (!hist.pass) {
            var fIdx;
            for (fIdx = 0; fIdx < hist.failedIds.length; fIdx += 1) {
              var fid = hist.failedIds[fIdx];
              failIdCounts[fid] = (failIdCounts[fid] || 0) + 1;
            }
          }
        }

        if (res.ok && res.world && res.checkResult) {
          passCount += 1;
          regenAttemptsList.push(res.world.meta.attempt);

          var w1Obj = res.checkResult.world.filter(function (x) { return x.id === 'W1'; })[0];
          var w2Obj = res.checkResult.world.filter(function (x) { return x.id === 'W2'; })[0];
          mapChecks200.push({
            seed: res.world.meta.inputSeed,
            w1Pass: Boolean(w1Obj && w1Obj.pass),
            w2Pass: Boolean(w2Obj && w2Obj.pass),
            territoryAndMinors: checkTerritoryAndMinors(res.world)
          });

          var cIds = Object.keys(res.world.truth.countries);
          var j;
          for (j = 0; j < cIds.length; j += 1) {
            var tc = res.world.truth.countries[cIds[j]];
            tierDist[tc.tier] = (tierDist[tc.tier] || 0) + 1;
            var cr = res.checkResult.countries[cIds[j]];
            var k;
            for (k = 0; k < cr.checks.length; k += 1) {
              if (typeof cr.checks[k].value === 'number') {
                pushNum(cr.checks[k].id, cr.checks[k].value);
              }
            }
          }
          var wChecks = res.checkResult.world;
          for (j = 0; j < wChecks.length; j += 1) {
            if (typeof wChecks[j].value === 'number') {
              pushNum(wChecks[j].id, wChecks[j].value);
            }
          }
        } else {
          failCount += 1;
        }
      }

      currentIndex = end;
      if (typeof onProgress === 'function') {
        onProgress(currentIndex, totalSeeds);
      }

      if (currentIndex < totalSeeds) {
        setTimeout(stepChunk, 0);
        return;
      }

      var sumAttempts = regenAttemptsList.reduce(function (acc, v) { return acc + v; }, 0);
      var avgAttempts = regenAttemptsList.length ? sumAttempts / regenAttemptsList.length : 0;
      var maxAttempts = regenAttemptsList.length ? Math.max.apply(null, regenAttemptsList) : 0;
      var avgExceeded = avgAttempts > C.REGEN_AVG_WARN;

      var failRank = Object.keys(failIdCounts).map(function (id) {
        return { id: id, count: failIdCounts[id] };
      }).sort(function (a, b) {
        if (b.count !== a.count) {
          return b.count - a.count;
        }
        return a.id < b.id ? -1 : 1;
      });

      var numericStats = Object.keys(numericBuckets).sort().map(function (id) {
        var arr = numericBuckets[id].slice().sort(function (a, b) { return a - b; });
        return { id: id, min: arr[0], median: median(arr), max: arr[arr.length - 1] };
      });

      onComplete({
        pass: failCount === 0 && !avgExceeded,
        totalSeeds: totalSeeds,
        passCount: passCount,
        failCount: failCount,
        avgAttempts: avgAttempts,
        maxAttempts: maxAttempts,
        avgExceeded: avgExceeded,
        tierDist: tierDist,
        failRank: failRank,
        numericStats: numericStats,
        mapChecks200: mapChecks200
      });
    }

    setTimeout(stepChunk, 0);
  }

  function checkTerritoryAndMinors(world) {
    var nodes = world.map.nodes;
    var edges = world.map.edges;
    var adj = {};
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      adj[nodes[i].id] = [];
    }
    for (i = 0; i < edges.length; i += 1) {
      var e = edges[i];
      if (adj[e.from] && adj[e.to]) {
        adj[e.from].push(e.to);
        adj[e.to].push(e.from);
      }
    }

    var majorIds = Object.keys(world.truth.countries);
    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var ownNodes = nodes.filter(function (n) { return n.owner === cid; });
      var ownSet = {};
      var j;
      for (j = 0; j < ownNodes.length; j += 1) {
        ownSet[ownNodes[j].id] = true;
      }
      var visited = {};
      var q = [ownNodes[0].id];
      visited[ownNodes[0].id] = true;
      var head = 0;
      var count = 0;
      while (head < q.length) {
        var cur = q[head++];
        count += 1;
        var nbrs = adj[cur] || [];
        for (j = 0; j < nbrs.length; j += 1) {
          if (ownSet[nbrs[j]] && !visited[nbrs[j]]) {
            visited[nbrs[j]] = true;
            q.push(nbrs[j]);
          }
        }
      }
      if (count !== ownNodes.length) {
        return { ok: false, reason: '主要國 ' + cid + ' 存在飛地（領地未自身連通）' };
      }
    }

    var minorIds = Object.keys(world.truth.minorStates);
    var nodeOwner = {};
    for (i = 0; i < nodes.length; i += 1) {
      nodeOwner[nodes[i].id] = nodes[i].owner;
    }
    for (i = 0; i < minorIds.length; i += 1) {
      var mid = minorIds[i];
      var mNodes = nodes.filter(function (n) { return n.owner === mid; });
      var touchesMajor = false;
      var k;
      for (k = 0; k < mNodes.length; k += 1) {
        var mNbrs = adj[mNodes[k].id] || [];
        var mIdx;
        for (mIdx = 0; mIdx < mNbrs.length; mIdx += 1) {
          if (world.truth.countries[nodeOwner[mNbrs[mIdx]]]) {
            touchesMajor = true;
            break;
          }
        }
      }
      if (!touchesMajor) {
        return { ok: false, reason: '背景小邦 ' + mid + ' 未與任何主要國直接相鄰' };
      }
    }

    return { ok: true, reason: '通過' };
  }

  globalScope.GameTestBatch200 = {
    runBatch200Async: runBatch200Async,
    checkTerritoryAndMinors: checkTerritoryAndMinors
  };
})(window);
