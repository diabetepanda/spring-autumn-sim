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

  var _newGameDifficulty = 'standard';
  var _origConfirmSelectCountry = Game.Session.confirmSelectCountry;
  Game.Session.setNewGameDifficulty = function (diff) {
    var pc = Game.Pressure && Game.Pressure.DEFAULT_CONST ? Game.Pressure.DEFAULT_CONST : null;
    _newGameDifficulty = (pc && pc.DIFFICULTY_PROFILES[diff]) ? diff : 'standard';
    return _newGameDifficulty;
  };
  Game.Session.getNewGameDifficulty = function () { return _newGameDifficulty; };
  Game.Session.confirmSelectCountry = function (countryId, opts) {
    var d = (opts && opts.difficulty) ? opts.difficulty : _newGameDifficulty;
    if (Game.Pressure && Game.Pressure._engine) {
      Game.Pressure._engine.setInitDifficultyOnce(d);
    }
    return _origConfirmSelectCountry(countryId);
  };
  Game.Session.getPressureView = function () {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    return ops && ops.pressureView ? ops.pressureView : null;
  };
  Game.Session.getNegotiationView = function () {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    return ops && ops.negotiationView ? ops.negotiationView : null;
  };
  Game.Session.respondUltimatum = function (ultimatumId, accept) {
    return Game.Session.executeStateCommand({ type: 'RESPOND_ULTIMATUM', ultimatumId: ultimatumId, accept: Boolean(accept) });
  };
  Game.Session.startNegotiation = function (opts) {
    var cmd = Object.assign({ type: 'START_NEGOTIATION' }, opts || {});
    return Game.Session.executeStateCommand(cmd);
  };
  Game.Session.submitNegotiationAction = function (action) {
    return Game.Session.executeStateCommand({ type: 'NEGOTIATION_ACTION', action: action });
  };
  Game.Session.closeNegotiation = function () {
    return Game.Session.executeStateCommand({ type: 'CLOSE_NEGOTIATION' });
  };
  Game.Session.getSummitView = function () {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    return ops && ops.summitView ? ops.summitView : null;
  };
  Game.Session.respondSummitInvite = function (accept) {
    return Game.Session.executeStateCommand({ type: 'RESPOND_SUMMIT_INVITE', accept: Boolean(accept) });
  };
  Game.Session.submitSummitDarkDeal = function (action, targetCountryId) {
    return Game.Session.executeStateCommand({ type: 'SUMMIT_DARK_DEAL', action: action, targetCountryId: targetCountryId });
  };
  Game.Session.enterSummitSession = function () {
    return Game.Session.executeStateCommand({ type: 'ENTER_SUMMIT_SESSION' });
  };
  Game.Session.advanceSummitSession = function (opts) {
    return Game.Session.executeStateCommand(Object.assign({ type: 'SUMMIT_ADVANCE_SESSION' }, opts || {}));
  };
  Game.Session.closeSummit = function () {
    return Game.Session.executeStateCommand({ type: 'CLOSE_SUMMIT' });
  };
  Game.Session.hegemonCallArms = function (targetCountryId) {
    return Game.Session.executeStateCommand({ type: 'HEGEMON_CALL_ARMS', targetCountryId: targetCountryId });
  };
  Game.Session.breakSummitPact = function (pactId) {
    return Game.Session.executeStateCommand({ type: 'BREAK_SUMMIT_PACT', pactId: pactId });
  };
  Game.Session.getCourtDebateView = function () {
    var ops = Game.Session.getStateOpsView ? Game.Session.getStateOpsView() : null;
    return ops && ops.courtDebateView ? ops.courtDebateView : null;
  };
  Game.Session.decideCourtDebate = function (opts) {
    return Game.Session.executeStateCommand(Object.assign({ type: 'DECIDE_COURT_DEBATE' }, opts || {}));
  };
  Game.Session.conveneWarDebate = function (targetCountryId) {
    return Game.Session.executeStateCommand({ type: 'CONVENE_WAR_DEBATE', targetCountryId: targetCountryId });
  };
})(window.Game);
