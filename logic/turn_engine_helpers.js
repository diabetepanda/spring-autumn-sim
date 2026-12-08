/**
 * logic/turn_engine_helpers.js
 * 從 turn_engine.js 拆出：結構共享複製與 4A 歷史修剪輔助，確保單檔 ≤ 400 行。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function cloneStateForStep(prevState, forceDeep) {
    if (forceDeep) { return Game.Serialize.deepClone(prevState); }
    var out = {};
    var ks = Object.keys(prevState);
    var i;
    for (i = 0; i < ks.length; i += 1) {
      var k = ks[i];
      if (k === 'truthEvents') {
        out.truthEvents = prevState.truthEvents.slice();
      } else if (k === 'perception') {
        out.perception = {
          intel: prevState.perception.intel.slice(),
          knownRelations: Game.Serialize.deepClone(prevState.perception.knownRelations),
          countrySnapshots: Game.Serialize.deepClone(prevState.perception.countrySnapshots),
          perceivedNodeOwners: Game.Serialize.deepClone(prevState.perception.perceivedNodeOwners || {}),
          perceivedNodeTypes: Game.Serialize.deepClone(prevState.perception.perceivedNodeTypes || {}),
          courtRelations: Game.Serialize.deepClone(prevState.perception.courtRelations || {}),
          diplomacyEdges: Game.Serialize.deepClone(prevState.perception.diplomacyEdges || {}),
          nodeIntel: Game.Serialize.deepClone(prevState.perception.nodeIntel || {}),
          enemyScoutReports: Game.Serialize.deepClone(prevState.perception.enemyScoutReports || []),
          playerMoraleEst: prevState.perception.playerMoraleEst
        };
      } else {
        out[k] = Game.Serialize.deepClone(prevState[k]);
      }
    }
    return out;
  }

  function pruneWarHistory(state, settledAbsMonth, W) {
    if (!state.war) { return; }
    var cutoff = settledAbsMonth - W.WAR_RECORD_KEEP_MONTHS;
    if (cutoff <= 0) { return; }
    state.war.wars = state.war.wars.filter(function (w) { return w.active || (w.endAbsMonth || 0) >= cutoff; });
    state.war.truces = state.war.truces.filter(function (tr) { return tr.active || tr.expireAbsMonth >= cutoff; });
    state.war.proposals = state.war.proposals.filter(function (p) { return p.status === 'pending'; });
    state.war.directiveHistory = state.war.directiveHistory.filter(function (h) { return h.absMonth >= cutoff; });
    if (state.pendingTriggers.length > 250 && state.war.triggerCursor > 150) {
      var drop = state.war.triggerCursor - 100;
      state.pendingTriggers = state.pendingTriggers.slice(drop);
      state.war.triggerCursor -= drop;
    }
  }

  Game.Turn._engineHelpers = {
    cloneStateForStep: cloneStateForStep,
    pruneWarHistory: pruneWarHistory
  };
})(window.Game);
