/**
 * logic/session_4app.js
 * 4A++ Game.Session 公開便利門面（掛載上朝等新介面，使 logic/session.js 維持 389 行零改動）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  Game.Session.getAudienceView = function () {
    var mv = Game.Session.getMemorialsView ? Game.Session.getMemorialsView() : null;
    return mv && mv.audience ? mv.audience : null;
  };

  Game.Session.openAudience = function () {
    return Game.Session.executeCourtCommand({ type: 'AUDIENCE_OPEN' });
  };

  Game.Session.previewAudienceItem = function (itemId, decision) {
    return Game.Session.previewMemorialOption(itemId, decision);
  };

  Game.Session.decideAudienceItem = function (itemId, decision) {
    return Game.Session.executeCourtCommand({ type: 'AUDIENCE_DECIDE', itemId: itemId, decision: decision });
  };

  Game.Session.closeAudience = function () {
    return Game.Session.executeCourtCommand({ type: 'AUDIENCE_CLOSE' });
  };

  Game.Session.getCourtColumnsView = function () {
    var g = Game.Session.getCourtGraphView ? Game.Session.getCourtGraphView() : null;
    return g && g.columnsView ? g.columnsView : null;
  };

  Game.Session.getDiplomacyColumnsView = function () {
    var g = Game.Session.getDiplomacyGraphView ? Game.Session.getDiplomacyGraphView() : null;
    return g && g.columnsView ? g.columnsView : null;
  };

  Game.Session.getDiplomacyCardsView = function () {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    return ops && ops.diplomacyCards ? ops.diplomacyCards : null;
  };

  Game.Session.getAssaultAdvice = function (targetNodeId, dispatchCount, generalMinisterId, routeIndex) {
    return Game.Session.previewCommand('assault_advice', {
      targetNodeId: targetNodeId,
      dispatchCount: dispatchCount,
      generalMinisterId: generalMinisterId,
      routeIndex: routeIndex || 0
    });
  };

  Game.Session.getNodeAssaultPopup = function (nodeId) {
    return Game.Session.previewCommand('assault_popup', { nodeId: nodeId });
  };

  Game.Session.estimateAssault = function (params) {
    return Game.Session.previewCommand('assault_estimate', params || {});
  };

  Game.Session.getCoalitionView = function () {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    return ops && ops.coalitionView ? ops.coalitionView : null;
  };

  Game.Session.estimateCoalitionInvite = function (inviteeId, targetId, hasAssignedCity) {
    return Game.Session.previewCommand('coalition_invite', {
      inviteeId: inviteeId, targetId: targetId, hasAssignedCity: Boolean(hasAssignedCity)
    });
  };
})(window.Game);
