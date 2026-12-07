/**
 * logic/mapgen_layout.js
 * 地圖生成器之國力規格抽樣與地理空間配置。
 * 嚴禁使用系統內建非決定性亂數或時間來源。
 */
(function (Game) {
  'use strict';

  var MAP_WIDTH = 1000;
  var MAP_HEIGHT = 700;

  var COLOR_PALETTE = [
    '#8B3A3A', '#2F5D62', '#7A5C38', '#4A6B53', '#6E4C75',
    '#3B5978', '#9B5D38', '#4D6A3B', '#7B4B5A', '#3D6A73',
    '#8C6D3B', '#545E75', '#6E6B38', '#7D4258', '#3F6E58',
    '#84513B', '#486080', '#6B593B', '#5E4B75', '#3B6E68',
    '#8A4B43', '#49684E', '#745B49', '#455F70', '#69623D'
  ];

  function padId(prefix, num, width) {
    var s = String(num);
    while (s.length < width) {
      s = '0' + s;
    }
    return prefix + s;
  }

  function planCountrySpecs(rng, C) {
    var rangeMap = C.TIER_COUNT_RANGE;
    var counts = {
      1: rng.int(rangeMap[1][0], rangeMap[1][1]),
      2: rng.int(rangeMap[2][0], rangeMap[2][1]),
      3: rng.int(rangeMap[3][0], rangeMap[3][1]),
      4: rng.int(Math.max(rangeMap[4][0], 3), rangeMap[4][1]),
      5: rng.int(Math.max(rangeMap[5][0], 2), rangeMap[5][1])
    };

    var total = counts[1] + counts[2] + counts[3] + counts[4] + counts[5];
    while (total < C.MAJOR_COUNT_MIN) {
      if (counts[3] < rangeMap[3][1]) {
        counts[3] += 1;
      } else if (counts[4] < rangeMap[4][1]) {
        counts[4] += 1;
      } else if (counts[2] < rangeMap[2][1]) {
        counts[2] += 1;
      } else if (counts[5] < rangeMap[5][1]) {
        counts[5] += 1;
      } else {
        break;
      }
      total += 1;
    }
    while (total > C.MAJOR_COUNT_MAX) {
      if (counts[3] > rangeMap[3][0]) {
        counts[3] -= 1;
      } else if (counts[4] > rangeMap[4][0]) {
        counts[4] -= 1;
      } else if (counts[2] > rangeMap[2][0]) {
        counts[2] -= 1;
      } else if (counts[5] > rangeMap[5][0]) {
        counts[5] -= 1;
      } else {
        break;
      }
      total -= 1;
    }

    var wedgeTarget = rng.int(C.WEDGE_MIN, C.WEDGE_MAX);
    var weakTotal = counts[4] + counts[5];
    if (wedgeTarget > weakTotal) {
      wedgeTarget = weakTotal;
    }

    var specs = [];
    var t;
    var i;
    for (t = 1; t <= 5; t += 1) {
      for (i = 0; i < counts[t]; i += 1) {
        specs.push({ tier: t, plannedWedge: false });
      }
    }

    var weakIndices = [];
    for (i = 0; i < specs.length; i += 1) {
      if (specs[i].tier >= C.WEAK_TIER_MIN) {
        weakIndices.push(i);
      }
    }
    weakIndices = rng.shuffle(weakIndices);
    for (i = 0; i < wedgeTarget && i < weakIndices.length; i += 1) {
      specs[weakIndices[i]].plannedWedge = true;
    }

    return {
      specs: specs,
      counts: counts,
      wedgeTarget: wedgeTarget
    };
  }

  function layoutMajorCountries(rng, naming, C) {
    var plan = planCountrySpecs(rng, C);
    var specs = plan.specs;

    var strongList = [];
    var wedgeList = [];
    var midList = [];
    var outerWeakList = [];
    var i;

    for (i = 0; i < specs.length; i += 1) {
      var s = specs[i];
      if (s.tier <= C.STRONG_TIER_MAX) {
        strongList.push(s);
      } else if (s.plannedWedge) {
        wedgeList.push(s);
      } else if (s.tier === 3) {
        midList.push(s);
      } else {
        outerWeakList.push(s);
      }
    }

    var cx = MAP_WIDTH / 2;
    var cy = MAP_HEIGHT / 2;
    var strongBaseAngle = rng.float(0, Math.PI * 2);

    for (i = 0; i < strongList.length; i += 1) {
      var sa = strongBaseAngle + (Math.PI * 2 * i) / strongList.length + rng.float(-0.12, 0.12);
      var sr = rng.float(115, 175);
      strongList[i].x = Math.round(cx + Math.cos(sa) * sr * 1.15);
      strongList[i].y = Math.round(cy + Math.sin(sa) * sr * 0.85);
    }

    for (i = 0; i < wedgeList.length; i += 1) {
      var a = strongList[i % strongList.length];
      var b = strongList[(i + 1) % strongList.length];
      var mx = (a.x + b.x) / 2 + rng.float(-16, 16);
      var my = (a.y + b.y) / 2 + rng.float(-14, 14);
      wedgeList[i].x = Math.round(mx);
      wedgeList[i].y = Math.round(my);
      wedgeList[i].anchorStrongs = [a, b];
    }

    var midBaseAngle = strongBaseAngle + 0.35;
    for (i = 0; i < midList.length; i += 1) {
      var ma = midBaseAngle + (Math.PI * 2 * i) / Math.max(1, midList.length) + rng.float(-0.15, 0.15);
      var mr = rng.float(215, 265);
      midList[i].x = Math.round(cx + Math.cos(ma) * mr * 1.25);
      midList[i].y = Math.round(cy + Math.sin(ma) * mr * 0.92);
    }

    var weakBaseAngle = strongBaseAngle + 0.7;
    for (i = 0; i < outerWeakList.length; i += 1) {
      var wa = weakBaseAngle + (Math.PI * 2 * i) / Math.max(1, outerWeakList.length) + rng.float(-0.1, 0.1);
      var wr = rng.float(295, 340);
      outerWeakList[i].x = Math.round(Math.max(55, Math.min(MAP_WIDTH - 55, cx + Math.cos(wa) * wr * 1.32)));
      outerWeakList[i].y = Math.round(Math.max(45, Math.min(MAP_HEIGHT - 45, cy + Math.sin(wa) * wr * 0.96)));
    }

    var allOrdered = rng.shuffle(strongList.concat(wedgeList, midList, outerWeakList));
    var colors = rng.shuffle(COLOR_PALETTE);
    var majorCountries = [];

    for (i = 0; i < allOrdered.length; i += 1) {
      var item = allOrdered[i];
      item.id = padId('C', i + 1, 2);
      item.name = naming.nextMajorCountryName();
      item.rulerName = naming.nextRulerName();
      item.color = colors[i % colors.length];
      majorCountries.push(item);
    }

    return {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      majorCountries: majorCountries,
      plannedWedgeCount: plan.wedgeTarget
    };
  }

  Game.MapGen._layout = {
    padId: padId,
    layoutMajorCountries: layoutMajorCountries
  };
})(window.Game);
