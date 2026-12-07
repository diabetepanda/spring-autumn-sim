/**
 * logic/stateprofile.js
 * 公開背景檔案生成器（純種子與模板，絕不呼叫 AI，D-002）。
 * 職責：
 * - 將隱藏真相轉換為描述性公開背景（不給精確人口、兵力、糧食數字，不標示難度）
 * - 不可說謊，只能沒說全（V2）
 * - 確保致命威脅 D1、D4、D6 在公開檔案留有對應線索 clueTags（V1）
 * - 產出全新物件與陣列，與 truth 完全斷開參考（V3）
 */
(function (Game) {
  'use strict';

  var TIER_TITLE_MAP = {
    1: '上國大邦',
    2: '一方雄鎮',
    3: '中州諸侯',
    4: '偏安小邦',
    5: '彈丸微國'
  };

  function compareIds(a, b) {
    if (a < b) {
      return -1;
    }
    if (a > b) {
      return 1;
    }
    return 0;
  }

  function describeFoodStatus(annualRatio, C) {
    if (annualRatio >= C.FOOD_SURPLUS_MIN) {
      return '境內沃野平疇，倉廩豐實而歲有餘糧';
    }
    if (annualRatio < C.FOOD_TIGHT_MAX) {
      return '田疇薄收而戶口繁耗，歲糧常顯吃緊';
    }
    return '農桑足敷歲計，倉儲尚稱安穩';
  }

  function describePopulationScale(tier) {
    if (tier === 1) {
      return '戶口蕃庶、甲兵雲集，為列國所矚目';
    }
    if (tier === 2) {
      return '城邑眾多、士庶殷實，足以一方稱雄';
    }
    if (tier === 3) {
      return '國中編戶尚足自守，乘勢亦可圖進';
    }
    if (tier === 4) {
      return '地狹民稀，然宗廟社稷猶能自立';
    }
    return '僅守數里之地，生聚有限而常懷戒慎';
  }

  function describeGeography(fort, reachableCount, tier, isWedge, C) {
    var parts = [];
    if (fort >= C.FORTRESS_MIN) {
      parts.push('四境多山嶺關隘，地勢險要易守');
    } else {
      parts.push('道路平曠四達，利於往來亦難憑險固守');
    }
    if (isWedge) {
      parts.push('國居強鄰交界之衝，諸侯兵鋒近在咫尺');
    } else if (reachableCount >= C.CROWDED_MIN) {
      parts.push('地處四戰之衝，數月可通諸邦');
    } else if (tier >= C.WEAK_TIER_MIN) {
      parts.push('僻處外圍一隅，尚有迴旋餘地');
    }
    return parts.join('；') + '。';
  }

  function buildPublicRelations(cid, truth, truthCountries, majorIds) {
    var M = Game.Balance._metrics;
    var list = [];
    var i;

    for (i = 0; i < majorIds.length; i += 1) {
      var oid = majorIds[i];
      if (oid === cid) {
        continue;
      }
      var target = truthCountries[oid];
      var rel = M.getRelation(truth, cid, oid);
      var rev = M.getRelation(truth, oid, cid);

      if ((rel && rel.alliance === true) || (rev && rev.alliance === true)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'alliance',
          label: '與' + target.name + '國訂有盟約'
        });
      }
      if ((rel && rel.suzerain === true) || (rev && rev.vassal === true)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'suzerain',
          label: '名義奉' + target.name + '國為宗主'
        });
      }
      if ((rel && rel.vassal === true) || (rev && rev.suzerain === true)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'vassal',
          label: target.name + '國向本邦稱藩納貢'
        });
      }
      if ((rel && rel.marriage === true) || (rev && rev.marriage === true)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'marriage',
          label: '與' + target.name + '國世代聯姻'
        });
      }
      if ((rel && rel.hostage === true) || (rev && rev.hostage === true)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'hostage',
          label: '與' + target.name + '國互有質子居留'
        });
      }
      if (M.hasFeudDirected(truth, cid, oid) || M.hasFeudDirected(truth, oid, cid)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'feud',
          label: '與' + target.name + '國素有世仇宿怨'
        });
      } else if (M.isHostileOrFeud(truth, cid, oid) || M.isHostileOrFeud(truth, oid, cid)) {
        list.push({
          targetId: oid,
          targetName: target.name,
          type: 'hostile',
          label: '與' + target.name + '國邊釁頻仍、彼此戒備'
        });
      }
    }

    return list;
  }

  function buildOneLiner(rng, countryName, tier, isWedge, hasStrongThreat, hasAlliance, hasSevereRisk, fort, C) {
    if (isWedge) {
      return rng.pick([
        countryName + '國夾處大國縫隙，朝夕周旋於強鄰虎視之間。',
        '兩強相扼於外，' + countryName + '國唯有審勢合縱方能圖存。'
      ]);
    }
    if (tier <= C.STRONG_TIER_MAX && hasSevereRisk) {
      return rng.pick([
        countryName + '國甲兵雖盛，然公室暗流已起，外圖霸業亦須先安內庭。',
        '外具上國之威而內藏權臣之憂，' + countryName + '國正值內外多事之秋。'
      ]);
    }
    if (hasStrongThreat && fort >= C.FORTRESS_MIN) {
      return '強敵壓境而不敢輕進，' + countryName + '國憑山川關隘屹立至今。';
    }
    if (hasStrongThreat) {
      return '強鄰窺伺於外，' + countryName + '國須善用外交折衝以解近憂。';
    }
    if (hasAlliance) {
      return countryName + '國與鄰邦結盟相倚，靜觀天下大勢之變。';
    }
    return countryName + '國偏居一方、蓄勢待時，正欲於諸侯紛爭中求取生路。';
  }

  /**
   * 依世界真相與地圖建立與 truth 完全隔離的公開資料結構
   */
  function buildPublicWorld(world, majorSeeds, rng, C) {
    var M = Game.Balance._metrics;
    var truth = world.truth;
    var truthCountries = truth.countries;
    var minorStates = truth.minorStates || {};
    var majorIds = Object.keys(truthCountries).sort(compareIds);
    var travel = M.buildTravelMatrix(world, C);

    var seedById = {};
    var i;
    for (i = 0; i < majorSeeds.length; i += 1) {
      seedById[majorSeeds[i].id] = majorSeeds[i];
    }

    var enemiesMap = {};
    for (i = 0; i < majorIds.length; i += 1) {
      enemiesMap[majorIds[i]] = M.getEnemies(majorIds, truth, travel, majorIds[i], C);
    }

    var publicCountries = {};

    for (i = 0; i < majorIds.length; i += 1) {
      var cid = majorIds[i];
      var tc = truthCountries[cid];
      var seedInfo = seedById[cid] || {};
      var enemies = enemiesMap[cid];
      var allySets = M.getAllySets(majorIds, truth, travel, enemiesMap, cid, C);
      var fort = M.getFort(travel, enemies, cid);
      var capDef = M.getCapitalDefense(travel, cid);
      var def = M.getDefense(tc, capDef, fort, C);
      var allySup = M.getAllySupport(truthCountries, enemiesMap, allySets.trueAllies, allySets.potential, cid, C);
      var totalDef = def + allySup;

      var maxCommit = 0;
      var j;
      for (j = 0; j < enemies.length; j += 1) {
        var cVal = M.getCommitTroops(truthCountries, enemiesMap, enemies[j], cid, C);
        if (cVal > maxCommit) {
          maxCommit = cVal;
        }
      }
      var cOneVal = enemies.length === 0 ? 0 : (totalDef > 0 ? maxCommit / totalDef : Infinity);

      var allIds = majorIds.concat(Object.keys(minorStates).sort(compareIds));
      var reachableCount = M.getReachableIds(allIds, travel, cid, C).length;
      var strongNeighbors = M.getStrongNeighborCount(majorIds, truthCountries, travel, enemies, cid, C);
      var isWedge = tc.tier >= C.WEAK_TIER_MIN && strongNeighbors >= C.WEDGE_STRONG_NEIGHBORS_MIN;

      var annualRatio = (tc.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR) > 0
        ? tc.foodYield / (tc.population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR)
        : 0;

      var pubRels = buildPublicRelations(cid, truth, truthCountries, majorIds);

      // 整理表面線索標籤（確保 V1：D1、D4、D6 皆有對應線索）
      var clueTags = [];
      var threatNotes = [];
      var hasStrongThreat = cOneVal >= C.THREAT_WARN_RATIO;
      if (hasStrongThreat) {
        clueTags.push('threat_strong_enemy');
        threatNotes.push('近鄰強國兵鋒可及本境，邊防壓力甚重。');
      }

      for (j = 0; j < pubRels.length; j += 1) {
        if (pubRels[j].type === 'feud' || pubRels[j].type === 'hostile') {
          threatNotes.push(pubRels[j].label + '。');
        }
      }
      if (threatNotes.length === 0) {
        threatNotes.push('四境暫無顯著大敵兵臨，仍須防鄰邦伺機生變。');
      }

      var suzerainNotes = [];
      var vassalNotes = [];
      var hasAmbitionSuzerain = false;
      for (j = 0; j < majorIds.length; j += 1) {
        var oid = majorIds[j];
        if (oid === cid) {
          continue;
        }
        var relCO = M.getRelation(truth, cid, oid);
        var relOC = M.getRelation(truth, oid, cid);
        if ((relCO && relCO.suzerain === true) || (relOC && relOC.vassal === true)) {
          suzerainNotes.push('名義臣屬於' + truthCountries[oid].name + '國。');
          var hasAnnex = Boolean(
            (relOC && relOC.annexAmbition === true) ||
            (truthCountries[oid].expansionist && truthCountries[oid].expansionTargetId === cid)
          );
          if (hasAnnex) {
            hasAmbitionSuzerain = true;
          }
        }
        if ((relCO && relCO.vassal === true) || (relOC && relOC.suzerain === true)) {
          vassalNotes.push(truthCountries[oid].name + '國奉本邦為宗主。');
        }
      }
      if (hasAmbitionSuzerain) {
        clueTags.push('suzerain_ambition');
        suzerainNotes.push('宗主徵調頻繁，國中多疑其有兼併之意。');
      }

      var concernNotes = [];
      var risks = Array.isArray(tc.internalRisks) ? tc.internalRisks : [];
      for (j = 0; j < risks.length; j += 1) {
        if (risks[j] && risks[j].clueTag) {
          clueTags.push(String(risks[j].clueTag));
          concernNotes.push(String(risks[j].summary || '朝野隱有異動之兆。'));
        }
      }
      if (concernNotes.length === 0) {
        concernNotes.push('朝綱尚稱平穩，未見顯著內亂之徵。');
      }

      var politicalParts = [];
      if (suzerainNotes.length > 0) {
        politicalParts.push(suzerainNotes.join(''));
      }
      if (vassalNotes.length > 0) {
        politicalParts.push(vassalNotes.join(''));
      }
      if (politicalParts.length === 0) {
        politicalParts.push('獨立諸侯，不隸他邦。');
      }

      var allianceCount = 0;
      for (j = 0; j < pubRels.length; j += 1) {
        if (pubRels[j].type === 'alliance') {
          allianceCount += 1;
        }
      }

      var hasSevereRisk = risks.some(function (r) {
        return r && r.severity >= C.RISK_SEVERE;
      });

      var oneLiner = buildOneLiner(
        rng,
        tc.name,
        tc.tier,
        isWedge,
        hasStrongThreat,
        allianceCount > 0,
        hasSevereRisk,
        fort,
        C
      );

      publicCountries[cid] = {
        id: String(tc.id),
        name: String(tc.name),
        rulerName: String(tc.rulerName),
        tier: Number(tc.tier),
        tierTitle: TIER_TITLE_MAP[tc.tier] || '諸侯邦國',
        color: String(seedInfo.color || '#666666'),
        oneLiner: oneLiner,
        basicSummary: describePopulationScale(tc.tier) + '；' + describeFoodStatus(annualRatio, C) + '。' +
          describeGeography(fort, reachableCount, tc.tier, isWedge, C),
        politicalStatus: politicalParts.join(' '),
        relations: pubRels,
        threats: threatNotes,
        internalConcerns: concernNotes,
        clueTags: clueTags
      };
    }

    // 建構公開地圖視圖（不包含任何兵力、糧食等真相欄位）
    var ownerNames = {};
    for (i = 0; i < majorIds.length; i += 1) {
      ownerNames[majorIds[i]] = truthCountries[majorIds[i]].name;
    }
    var minorIds = Object.keys(minorStates).sort(compareIds);
    for (i = 0; i < minorIds.length; i += 1) {
      ownerNames[minorIds[i]] = minorStates[minorIds[i]].name;
    }

    var mapNodes = world.map.nodes.map(function (n) {
      var isMajor = Boolean(publicCountries[n.owner]);
      return {
        id: String(n.id),
        name: String(n.name),
        owner: String(n.owner),
        ownerName: String(ownerNames[n.owner] || ''),
        isMajor: isMajor,
        type: String(n.type),
        x: Number(n.x),
        y: Number(n.y),
        color: isMajor ? publicCountries[n.owner].color : '#B8B0A0'
      };
    });

    var mapEdges = world.map.edges.map(function (e) {
      return {
        id: String(e.id),
        from: String(e.from),
        to: String(e.to),
        terrain: String(e.terrain),
        ford: Boolean(e.ford),
        distance: Number(e.distance)
      };
    });

    return {
      countries: publicCountries,
      mapView: {
        width: Number(world.map.width),
        height: Number(world.map.height),
        nodes: mapNodes,
        edges: mapEdges
      }
    };
  }

  Game.StateProfile.buildPublicWorld = buildPublicWorld;
})(window.Game);
