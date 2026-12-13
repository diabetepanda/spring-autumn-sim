/**
 * logic/namespace.js
 * 建立單一全域命名空間 window.Game 與各子模組物件。
 * 全專案不使用 ES modules，以便使用者直接以 file:// 雙擊 index.html 開啟。
 */
(function (globalScope) {
  'use strict';

  var Game = globalScope.Game || {};

  Game.RNG = Game.RNG || {};
  Game.Serialize = Game.Serialize || {};
  Game.Storage = Game.Storage || {};
  Game.Naming = Game.Naming || {};
  Game.MapGen = Game.MapGen || {};
  Game.Balance = Game.Balance || {};
  Game.StateProfile = Game.StateProfile || {};
  Game.WorldGen = Game.WorldGen || {};
  Game.Turn = Game.Turn || {};
  Game.Court = Game.Court || {};
  Game.War = Game.War || {};
  Game.Diplomacy = Game.Diplomacy || {};
  Game.Directive = Game.Directive || {};
  Game.Exp4ap = Game.Exp4ap || {};
  Game.Exp4app = Game.Exp4app || {};
  Game.Exp4b15c = Game.Exp4b15c || {};
  Game.Coalition = Game.Coalition || {};
  Game.Pressure = Game.Pressure || {};
  Game.Negotiation = Game.Negotiation || {};
  Game.Summit = Game.Summit || {};
  Game.CourtDebate = Game.CourtDebate || {};
  Game.MapPlates = Game.MapPlates || {};
  Game.AIClient = Game.AIClient || {};
  Game.Session = Game.Session || {};
  Game.UI = Game.UI || {};

  globalScope.Game = Game;
})(window);
