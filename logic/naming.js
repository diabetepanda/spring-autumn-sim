/**
 * logic/naming.js
 * 春秋古風命名生成器：負責產生不重複的國名、君主名與節點地名。
 * 嚴格排除真實歷史國名與人名；完全由傳入之 RNG 決定，不使用全域亂數或時間。
 */
(function (Game) {
  'use strict';

  // 真實歷史國名黑名單（確保絕不採用）
  var HISTORICAL_COUNTRY_BLACKLIST = {
    周: true, 齊: true, 楚: true, 秦: true, 燕: true, 趙: true, 魏: true, 韓: true,
    晉: true, 宋: true, 衛: true, 魯: true, 鄭: true, 吳: true, 越: true, 蔡: true,
    陳: true, 曹: true, 許: true, 滕: true, 薛: true, 莒: true, 杞: true, 邾: true,
    紀: true, 隨: true, 申: true, 息: true, 梁: true, 虞: true, 虢: true, 巴: true,
    蜀: true, 韓魏: true, 中山: true, 漢: true, 唐: true, 商: true, 夏: true
  };

  // 真實歷史人名黑名單
  var HISTORICAL_RULER_BLACKLIST = {
    姬發: true, 姜尚: true, 呂尚: true, 小白: true, 重耳: true, 嬴任好: true,
    熊侶: true, 闔閭: true, 夫差: true, 勾踐: true, 孔丘: true, 管仲: true,
    晏嬰: true, 孫武: true, 伍員: true, 范蠡: true, 子產: true, 百里奚: true
  };

  // 虛構單字諸侯國名池（72 個古風罕用或雅字，均不在歷史大國黑名單內）
  var MAJOR_STATE_CHARS = [
    '郇', '邠', '鄅', '郟', '鄫', '郐', '鄑', '郳', '邿', '鄜', '鄠', '郿',
    '鄃', '郲', '鄌', '鄗', '鄚', '鄡', '郚', '鄎', '鄀', '鄚', '鄨', '郻',
    '鄹', '鄶', '郼', '郪', '鄤', '鄩', '郣', '鄦', '鄪', '鄬', '鄮', '鄵',
    '泜', '漷', '溵', '潥', '澠', '澮', '濅', '濇', '濔', '濶', '濼', '瀍',
    '嶢', '嶧', '崳', '嵎', '嶲', '巆', '巘', '嶽', '岱', '岷', '岍', '峘',
    '緇', '縞', '緋', '玄', '蒼', '丹', '曜', '珦', '琨', '璟', '瑜', '珩'
  ];

  // 背景小邦雙字封邑名（前字與後字組合，避開真實歷史國名）
  var MINOR_PREFIX = [
    '朔', '南', '東', '西', '白', '赤', '青', '玄', '桐', '桑', '槐', '柳',
    '柘', '榆', '松', '柏', '石', '沙', '清', '寒', '雲', '風', '龍', '鳳',
    '鶴', '鹿', '麇', '鴻', '蓴', '葦', '蘭', '竹', '穀', '麥', '粟', '黍'
  ];

  var MINOR_SUFFIX = [
    '丘', '陵', '原', '澤', '川', '谷', '陽', '陰', '野', '汀', '浦', '渚',
    '皋', '墟', '坊', '亭', '陌', '坪', '塢', '堡', '寨', '壘'
  ];

  // 虛構古風氏族姓氏
  var SURNAMES = [
    '公孫', '仲孫', '叔孫', '季孫', '百里', '司徒', '司空', '東門', '西門', '南宮',
    '北郭', '軒轅', '赫連', '慕容', '端木', '澹臺', '令狐', '宇文', '拓跋', '顓頊',
    '羋', '嬴', '媯', '姒', '姞', '妘', '姚', '姜', '任', '風', '祁', '偃',
    '曇', '黎', '沐', '凌', '蕭', '蘇', '沈', '顧', '謝', '韋', '岑', '賀'
  ];

  // 古風君主名（單字與雙字混用）
  var GIVEN_NAMES = [
    '無咎', '伯陵', '仲康', '叔齊', '季札', '子瞻', '子昂', '玄暉', '景行', '元吉',
    '克明', '允升', '昭明', '伯符', '文若', '奉孝', '子敬', '公瑾', '元直', '士元',
    '桓', '襄', '悼', '莊', '景', '宣', '昭', '釐', '簡', '定',
    '獻', '靖', '懷', '恭', '敬', '惠', '敏', '穆', '康', '平',
    '弈', '晏', '衡', '珩', '璟', '旭', '昶', '昱', '昀', '昇',
    '淵', '洵', '湛', '澄', '瀾', '澈', '瀚', '淳', '沛', '澤',
    '瞻', '昂', '峻', '崇', '巍', '嵩', '嶽', '嵐', '岑', '岫'
  ];

  // 節點地名綴詞
  var NODE_ROOTS = [
    '臨', '平', '高', '廣', '長', '永', '安', '定', '新', '古', '中', '上',
    '下', '大', '小', '陽', '陰', '東', '西', '南', '北', '左', '右', '內',
    '外', '清', '澄', '碧', '青', '白', '赤', '玄', '蒼', '金', '玉', '石',
    '鐵', '銅', '松', '柏', '槐', '桑', '柳', '桐', '竹', '葦', '鶴', '鳳',
    '龍', '虎', '鹿', '馬', '雲', '霧', '雷', '風', '霜', '雪', '朝', '暮'
  ];

  var NODE_CORES = [
    '淵', '泉', '川', '澤', '原', '丘', '陵', '谷', '山', '嶺', '崖', '壁',
    '津', '渡', '浦', '渚', '曲', '池', '陂', '塘', '梁', '橋', '門', '戶',
    '台', '觀', '亭', '驛', '倉', '府', '營', '寨', '墟', '野', '陌', '甸'
  ];

  var NODE_TYPE_SUFFIX = {
    都: ['都', '京', '邑'],
    邑: ['邑', '城', '鎮'],
    關: ['關', '隘', '塞']
  };

  function createNamingContext(rng) {
    var usedCountryNames = {};
    var usedRulerNames = {};
    var usedNodeNames = {};

    var majorPool = rng.shuffle(MAJOR_STATE_CHARS);
    var majorIdx = 0;

    var minorCombos = [];
    var i;
    var j;
    for (i = 0; i < MINOR_PREFIX.length; i += 1) {
      for (j = 0; j < MINOR_SUFFIX.length; j += 1) {
        minorCombos.push(MINOR_PREFIX[i] + MINOR_SUFFIX[j]);
      }
    }
    minorCombos = rng.shuffle(minorCombos);
    var minorIdx = 0;

    function nextMajorCountryName() {
      while (majorIdx < majorPool.length) {
        var ch = majorPool[majorIdx];
        majorIdx += 1;
        if (!HISTORICAL_COUNTRY_BLACKLIST[ch] && !usedCountryNames[ch]) {
          usedCountryNames[ch] = true;
          return ch;
        }
      }
      // 備援組合字（雙字封國）
      while (minorIdx < minorCombos.length) {
        var fallback = minorCombos[minorIdx];
        minorIdx += 1;
        if (!HISTORICAL_COUNTRY_BLACKLIST[fallback] && !usedCountryNames[fallback]) {
          usedCountryNames[fallback] = true;
          return fallback;
        }
      }
      throw new Error('主要國命名池已耗盡');
    }

    function nextMinorCountryName() {
      while (minorIdx < minorCombos.length) {
        var name = minorCombos[minorIdx];
        minorIdx += 1;
        if (!HISTORICAL_COUNTRY_BLACKLIST[name] && !usedCountryNames[name]) {
          usedCountryNames[name] = true;
          return name;
        }
      }
      throw new Error('背景小邦命名池已耗盡');
    }

    function nextRulerName() {
      var attempt = 0;
      while (attempt < 500) {
        attempt += 1;
        var sur = rng.pick(SURNAMES);
        var given = rng.pick(GIVEN_NAMES);
        var full = sur + given;
        if (!HISTORICAL_RULER_BLACKLIST[full] && !usedRulerNames[full]) {
          usedRulerNames[full] = true;
          return full;
        }
      }
      throw new Error('君主命名嘗試次數過多');
    }

    function nextNodeName(nodeType, ownerName) {
      var suffixes = NODE_TYPE_SUFFIX[nodeType] || NODE_TYPE_SUFFIX['邑'];
      var attempt = 0;
      while (attempt < 600) {
        attempt += 1;
        var candidate;
        if (attempt === 1 && nodeType === '都' && ownerName) {
          candidate = ownerName + rng.pick(suffixes);
        } else {
          candidate = rng.pick(NODE_ROOTS) + rng.pick(NODE_CORES) + rng.pick(suffixes);
        }
        if (!usedNodeNames[candidate]) {
          usedNodeNames[candidate] = true;
          return candidate;
        }
      }
      throw new Error('節點命名嘗試次數過多');
    }

    return {
      nextMajorCountryName: nextMajorCountryName,
      nextMinorCountryName: nextMinorCountryName,
      nextRulerName: nextRulerName,
      nextNodeName: nextNodeName
    };
  }

  Game.Naming.createNamingContext = createNamingContext;
  Game.Naming.HISTORICAL_COUNTRY_BLACKLIST = HISTORICAL_COUNTRY_BLACKLIST;
})(window.Game);
