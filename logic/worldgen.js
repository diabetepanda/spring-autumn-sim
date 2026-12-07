/**
 * logic/worldgen.js
 * 世界生成主流程與決定性重生迴圈（PLAYABILITY_CHECK.md 第 9 節）。
 * 嚴禁使用系統內建非決定性亂數或時間來源；不得呼叫 AI（D-002）。
 * 修改 worldgen / mapgen / naming / stateprofile 任何邏輯時，必須手動遞增 GENERATOR_VERSION。
 */
(function (Game) {
  'use strict';

  // 若更改任何影響世界生成結果之程式碼，必須手動遞增此版號
  var GENERATOR_VERSION = '1.0.0';

  var TIER_TROOPS_RANGE = {
    1: [10800, 13200],
    2: [6800, 8600],
    3: [3900, 5400],
    4: [2200, 3200],
    5: [1400, 2000]
  };

  var TIER_POP_RANGE = {
    1: [2400, 3100],
    2: [1550, 2100],
    3: [950, 1400],
    4: [520, 820],
    5: [300, 480]
  };

  var PERSONALITY_POOL = ['雄猜好戰', '老成持重', '深沉多謀', '剛愎自用', '仁厚守禮', '陰鷙善斷'];

  /**
   * 依國力級別生成基礎軍力、人口與首年糧食（確保結構可活，同時保留豐裕與吃緊差異）
   */
  function buildCountryStats(rng, spec, C) {
    var tRange = TIER_TROOPS_RANGE[spec.tier];
    var pRange = TIER_POP_RANGE[spec.tier];
    var troops = rng.int(tRange[0], tRange[1]);
    var population = rng.int(pRange[0], pRange[1]);

    // 決定糧食型態：強國以溫飽／餘糧為主，中小國依情境分佈（夾縫小邦避免疊加多餘 A1 優勢）
    var foodRoll = rng.next();
    var annualRatio;
    if (spec.tier <= C.STRONG_TIER_MAX) {
      if (foodRoll < 0.55) {
        annualRatio = rng.float(C.FOOD_SURPLUS_MIN + 0.04, 1.50);
      } else {
        annualRatio = rng.float(C.FOOD_TIGHT_MAX + 0.04, C.FOOD_SURPLUS_MIN - 0.04);
      }
    } else if (spec.plannedWedge) {
      if (foodRoll < 0.45) {
        annualRatio = rng.float(C.ANNUAL_FOOD_MIN + 0.03, C.FOOD_TIGHT_MAX - 0.03);
      } else {
        annualRatio = rng.float(C.FOOD_TIGHT_MAX + 0.03, C.FOOD_SURPLUS_MIN - 0.04);
      }
    } else {
      if (foodRoll < 0.45) {
        annualRatio = rng.float(C.FOOD_SURPLUS_MIN + 0.04, 1.50);
      } else if (foodRoll < 0.72) {
        annualRatio = rng.float(C.FOOD_TIGHT_MAX + 0.03, C.FOOD_SURPLUS_MIN - 0.04);
      } else {
        annualRatio = rng.float(C.ANNUAL_FOOD_MIN + 0.03, C.FOOD_TIGHT_MAX - 0.03);
      }
    }

    var annualConsume = population * C.FOOD_PER_CAPITA * C.MONTHS_PER_YEAR;
    var foodYield = Math.round(annualConsume * annualRatio);

    // 開局三月到九月收成共經歷 6 個耗糧月，起始存糧配置為 7.2 ~ 10.5 個月口糧
    var startMonths = rng.float(7.2, 10.5);
    var foodStock = Math.round(population * C.FOOD_PER_CAPITA * startMonths);

    return {
      id: spec.id,
      name: spec.name,
      rulerName: spec.rulerName,
      tier: spec.tier,
      troops: troops,
      population: population,
      foodStock: foodStock,
      foodYield: foodYield,
      personality: rng.pick(PERSONALITY_POOL),
      expansionist: false,
      expansionTargetId: null,
      internalRisks: [],
      secretTokens: [
        '__TRUTH_AMB_' + spec.id + '_' + rng.seedHex.slice(0, 4) + '__'
      ]
    };
  }

  function buildMinorStates(rng, minorSeeds) {
    var minors = {};
    var i;
    for (i = 0; i < minorSeeds.length; i += 1) {
      var ms = minorSeeds[i];
      minors[ms.id] = {
        id: ms.id,
        name: ms.name,
        rulerName: ms.rulerName,
        isMinor: true,
        troops: rng.int(1050, 1550),
        population: rng.int(180, 320),
        anchorCountryId: ms.anchorCountryId,
        capitalNodeId: ms.capitalNodeId,
        protectorId: null,
        protectorSincere: false,
        vassal: false,
        loyal: true
      };
    }
    return minors;
  }

  /**
   * 依指定的實際種子產生單次候選世界（不做重生迴圈）
   */
  function generateCandidateWorld(actualSeed, inputSeed, attempt, CONST) {
    if (!CONST || typeof CONST !== 'object') {
      throw new Error('generateCandidateWorld 必須傳入 CONST 常數表');
    }
    var rootRng = Game.RNG.createRng(actualSeed);
    var naming = Game.Naming.createNamingContext(rootRng.fork('naming'));
    var mapData = Game.MapGen.generateMap(rootRng.fork('map'), naming, CONST);

    var statsRng = rootRng.fork('stats');
    var truthCountries = {};
    var i;
    for (i = 0; i < mapData.majorCountrySeeds.length; i += 1) {
      var spec = mapData.majorCountrySeeds[i];
      truthCountries[spec.id] = buildCountryStats(statsRng, spec, CONST);
    }
    var minorStates = buildMinorStates(statsRng, mapData.minorStateSeeds);

    var dip = Game.WorldGen._diplomacy.generateDiplomacy(
      rootRng.fork('diplomacy'),
      mapData,
      truthCountries,
      minorStates,
      CONST
    );

    var truth = {
      countries: truthCountries,
      minorStates: minorStates,
      relations: dip.relations,
      feuds: dip.feuds,
      expansionist: dip.expansionist
    };

    var mapClean = {
      width: mapData.width,
      height: mapData.height,
      nodes: mapData.nodes,
      edges: mapData.edges
    };

    var worldWithoutPublic = {
      meta: {
        inputSeed: String(inputSeed),
        actualSeed: String(actualSeed),
        attempt: attempt,
        generatorVersion: GENERATOR_VERSION
      },
      map: mapClean,
      truth: truth,
      public: null
    };

    // 依公開檔案生成器建立與 truth 隔離的 public 資料
    var publicData = Game.StateProfile.buildPublicWorld(
      worldWithoutPublic,
      mapData.majorCountrySeeds,
      rootRng.fork('profile'),
      CONST
    );

    worldWithoutPublic.public = publicData;
    return worldWithoutPublic;
  }

  /**
   * 產生通過可玩性檢查的世界，失敗則依 actualSeed = hashSeed(inputSeed + ':' + attempt) 重生
   * @param {string|number} inputSeed
   * @param {Object} CONST
   * @returns {Object} { ok, world, checkResult, attemptHistory, error }
   */
  function generatePlayableWorld(inputSeed, CONST) {
    if (!CONST || typeof CONST !== 'object') {
      return {
        ok: false,
        world: null,
        checkResult: null,
        attemptHistory: [],
        error: '必須傳入 CONST 常數表，不可省略。'
      };
    }

    var seedText = String(inputSeed === undefined || inputSeed === null ? '' : inputSeed).trim();
    if (seedText.length === 0) {
      seedText = 'SPRING_AUTUMN_DEFAULT';
    }

    var maxAttempts = CONST.MAX_REGEN_ATTEMPTS;
    var attemptHistory = [];
    var attempt;

    for (attempt = 0; attempt <= maxAttempts; attempt += 1) {
      var actualSeed = Game.RNG.hashSeed(seedText + ':' + String(attempt));
      var candidate = generateCandidateWorld(actualSeed, seedText, attempt, CONST);
      var checkResult = Game.Balance.check(candidate, CONST);

      attemptHistory.push({
        attempt: attempt,
        actualSeed: actualSeed,
        pass: checkResult.pass,
        failedIds: checkResult.failedIds.slice()
      });

      if (checkResult.constError) {
        return {
          ok: false,
          world: null,
          checkResult: checkResult,
          attemptHistory: attemptHistory,
          error: checkResult.constError
        };
      }

      if (checkResult.pass) {
        return {
          ok: true,
          world: candidate,
          checkResult: checkResult,
          attemptHistory: attemptHistory,
          error: null
        };
      }
    }

    return {
      ok: false,
      world: null,
      checkResult: null,
      attemptHistory: attemptHistory,
      error: '已達最大重生次數上限（' + maxAttempts + ' 次），仍無法生成通過可玩性檢查的世界。'
    };
  }

  Game.WorldGen.GENERATOR_VERSION = GENERATOR_VERSION;
  Game.WorldGen.generateCandidateWorld = generateCandidateWorld;
  Game.WorldGen.generatePlayableWorld = generatePlayableWorld;
})(window.Game);
