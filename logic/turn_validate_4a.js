/**
 * logic/turn_validate_4a.js
 * 從 turn_validate.js 拆出：4A 動態國力、軍隊、戰爭、城池經濟與 4A 真相專屬鍵零外洩驗證。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function validateWarState(state, world, B, T, errors) {
    if (!state.war || typeof state.war !== 'object') { return; }
    var W = Game.War && Game.War.DEFAULT_CONST ? Game.War.DEFAULT_CONST : null;
    var cids = Object.keys(state.countries || {});
    var i;
    for (i = 0; i < cids.length; i += 1) {
      var cid = cids[i];
      var cd = state.countries[cid];
      if (!cd) { continue; }
      if (typeof cd.treasury === 'number' && cd.treasury < 0) { errors.push('國家 ' + cid + ' 府庫為負'); }
      if (typeof cd.morale === 'number' && (cd.morale < 0 || cd.morale > 100)) { errors.push('國家 ' + cid + ' 士氣超出 0~100'); }
      if (typeof cd.publicOrder === 'number' && (cd.publicOrder < 0 || cd.publicOrder > 100)) { errors.push('國家 ' + cid + ' 民心超出 0~100'); }
      if (typeof cd.credit === 'number' && (cd.credit < 0 || cd.credit > 100)) { errors.push('國家 ' + cid + ' 信用超出 0~100'); }
      if (cd.eliminated) {
        var hasNodes = Object.keys(state.nodeOwners || {}).some(function (nid) { return state.nodeOwners[nid] === cid; });
        if (hasNodes) { errors.push('已滅國家 ' + cid + ' 仍殘留節點'); }
      }
    }
    var armies = state.war.armies || [];
    for (i = 0; i < armies.length; i += 1) {
      var a = armies[i];
      if (!a || !a.id || a.troops <= 0 || !state.countries[a.ownerCountryId] || state.countries[a.ownerCountryId].eliminated) {
        errors.push('軍隊 #' + i + ' 狀態無效或所屬國已滅');
      }
    }
    if (W && state.perception && Game.Turn._validate.scanCourtKeys(state.perception, W.WAR_TRUTH_ONLY_KEYS)) {
      errors.push('玩家認知物件含 4A 真相專屬鍵');
    }
    if (Game.Exp4ap && Game.Exp4ap._session && Game.Exp4ap._session.validate4apState) {
      Game.Exp4ap._session.validate4apState(state, world, errors);
    }
  }

  Game.Turn._validate4a = { validateWarState: validateWarState };
})(window.Game);
