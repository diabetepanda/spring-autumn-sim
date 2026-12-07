/**
 * logic/turn_intel_text.js
 * 從 turn_intel.js 拆出之結構化事件敘事模板（D-023），含第二、三與第四階段 A 事件文字。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function renderIntelSummary(pub, T) {
    var ET = T.EVENT_TYPES;
    var when = '第 ' + pub.year + ' 年 ' + pub.month + ' 月';
    var cname = pub.countryName + '國';
    var secName = (pub.secondaryCountryName || pub.secondaryCountryId || '') + '國';
    var place = pub.nodeName ? ('（' + pub.nodeName + '一帶）') : '';
    var lvl = pub.levelLabel || '輕微';

    if (pub.eventType === ET.HARVEST_BUMPER) { return when + '，' + cname + '秋收大熟（程度：' + lvl + '），倉廩大為充盈。'; }
    if (pub.eventType === ET.HARVEST_POOR) { return when + '，' + cname + '秋收歉薄（程度：' + lvl + '），歲入遠遜常年。'; }
    if (pub.eventType === ET.FLOOD) { return when + '，' + cname + place + '河水暴漲成患（程度：' + lvl + '），田疇倉儲受損。'; }
    if (pub.eventType === ET.DROUGHT) { return when + '，' + cname + '赤地苦旱（程度：' + lvl + '），農桑深受其害。'; }
    if (pub.eventType === ET.PLAGUE) { return when + '，' + cname + '境內疫癘流行（程度：' + lvl + '），民間頗多折損。'; }
    if (pub.eventType === ET.FAMINE) { return when + '，' + cname + '存糧告急、爆發糧荒（程度：' + lvl + '），人心浮動。'; }
    if (pub.eventType === ET.ALLIANCE_EXPIRED) { return when + '，' + cname + '與' + secName + '之既有盟約期滿失效。'; }
    if (pub.eventType === ET.RULER_DEATH) { return when + '，' + cname + '國君辭世，新君嗣位。'; }
    if (pub.eventType === ET.REBELLION) {
      var rName = pub.rebelName || '權臣';
      if (pub.secondaryCountryName) {
        return when + '，' + cname + '臣屬' + rName + '據封邑叛變自立，號稱' + pub.secondaryCountryName + '國。';
      }
      return when + '，' + cname + '朝堂生變，' + rName + '發動政變逼宮專權。';
    }
    if (pub.eventType === ET.WAR_DECLARED) {
      return when + '，' + cname + (pub.wasBetrayal ? '背盟' : '') + '向' + secName + '宣戰，兵戈大起。';
    }
    if (pub.eventType === ET.BATTLE_RESULT) {
      var fateTxt = pub.generalFate === 'dead' ? '，敗方主將陣亡' : (pub.generalFate === 'captured' ? '，敗方主將被俘' : '');
      return when + '，' + (pub.winnerName || pub.countryName) + '軍於' + (pub.nodeName || '境上') + '擊破' + (pub.loserName || pub.secondaryCountryName || '') + '軍（程度：' + lvl + '）' + fateTxt + '。';
    }
    if (pub.eventType === ET.CITY_CAPTURED) {
      var relTxt = pub.relocatedCapitalName ? ('，' + (pub.defenderName || '') + '國遷都' + pub.relocatedCapitalName) : '';
      return when + '，' + (pub.attackerName || pub.countryName) + '軍攻克' + (pub.defenderName || '') + '之' + (pub.nodeName || '城邑') + (pub.wasCapital ? '（原國都）' : '') + relTxt + '。';
    }
    if (pub.eventType === ET.PEACE_SIGNED) { return when + '，' + cname + '與' + secName + '議和簽訂停戰和約。'; }
    if (pub.eventType === ET.ALLIANCE_FORMED) { return when + '，' + cname + '與' + secName + '新締盟約。'; }
    if (pub.eventType === ET.COUNTRY_ELIMINATED) {
      return when + '，' + cname + '盡失城邑，為' + (pub.conquerorName || pub.secondaryCountryName || '') + '國所滅。';
    }
    return when + '，' + cname + '傳來異動消息（程度：' + lvl + '）。';
  }

  Game.Turn._intelText = { renderIntelSummary: renderIntelSummary };
})(window.Game);
