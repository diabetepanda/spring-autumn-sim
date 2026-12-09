/**
 * logic/diplomacy_peace.js
 * 4B-1.5 C-1 / C-2（D-057、D-058）：
 * - 修復 AI 對玩家求和自動擲骰停戰 bug：對象為玩家時建立 state.war.proposals（kind:'PEACE'）待回應提議並設冷卻；
 *   AI 之間求和維持原本即時擲骰與機率完全不變。
 * - 雙向附條件和談：單純停戰（WHITE_PEACE）、割讓一城（CEDE_CITY）、賠款（INDEMNITY）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function Ec() { return Game.War._economy; }
  function C15() { return Game.Exp4b15c.DEFAULT_CONST; }

  function ensurePeaceState(state) {
    if (!state || !state.war) { return; }
    if (!state.war.peaceProposalCooldowns || typeof state.war.peaceProposalCooldowns !== 'object') {
      state.war.peaceProposalCooldowns = {};
    }
  }

  function nodeNameOf(world, nodeId) {
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) {
      if (nodes[i].id === nodeId) { return nodes[i].name; }
    }
    return nodeId || '';
  }

  /** 列出指定國家可割讓之非國都城邑（至少需保有 2 城才可割城） */
  function listCedeableNodes(world, state, payerCid, receiverCid) {
    var u = U();
    var owned = u.ownedNodes(state, payerCid);
    if (owned.length < 2) { return []; }
    var nonCap = owned.filter(function (nid) { return state.nodeTypes[nid] !== '都'; });
    if (nonCap.length === 0) { return []; }
    var recvOwned = receiverCid ? u.ownedNodes(state, receiverCid) : [];
    var B = Game.Balance.DEFAULT_CONST;
    nonCap.sort(function (a, b) {
      var da = recvOwned.length > 0 ? Game.War._routes.minBaseDistance(world, a, recvOwned, B) : 0;
      var db = recvOwned.length > 0 ? Game.War._routes.minBaseDistance(world, b, recvOwned, B) : 0;
      if (Math.abs(da - db) > 1e-6) { return da - db; }
      return u.compareIds(a, b);
    });
    return nonCap;
  }

  function computeIndemnityAmount(state, payerCid, requested) {
    var c15 = C15();
    var cd = state.countries[payerCid];
    if (!cd) { return 0; }
    var tre = Math.max(0, Math.round(cd.treasury || 0));
    if (typeof requested === 'number' && requested > 0) {
      return Math.min(tre, Math.round(requested));
    }
    var raw = Math.round(tre * c15.PEACE_INDEMNITY_TREASURY_RATIO);
    var bounded = U().clamp(raw, c15.PEACE_INDEMNITY_MIN, c15.PEACE_INDEMNITY_MAX);
    return Math.min(tre, bounded);
  }

  function normalizeTerms(world, state, fromCid, toCid, cmd) {
    var c15 = C15();
    var termType = (cmd && c15.PEACE_TERMS.indexOf(cmd.termType) !== -1) ? cmd.termType : 'WHITE_PEACE';
    var direction = (cmd && cmd.direction === 'demand') ? 'demand' : 'offer';
    if (termType === 'WHITE_PEACE') {
      return { ok: true, termType: 'WHITE_PEACE', direction: 'none', cedeNodeId: null, cedeNodeName: null, indemnityAmount: 0, summary: '單純停戰' };
    }
    var payerCid = direction === 'demand' ? toCid : fromCid;
    var receiverCid = direction === 'demand' ? fromCid : toCid;
    if (termType === 'CEDE_CITY') {
      var list = listCedeableNodes(world, state, payerCid, receiverCid);
      var nid = (cmd && cmd.cedeNodeId && list.indexOf(cmd.cedeNodeId) !== -1) ? cmd.cedeNodeId : (list[0] || null);
      if (!nid) {
        return {
          ok: false, code: 'NO_CEDE_CITY',
          message: (direction === 'demand' ? '對方' : '本國') + '無可割讓之非國都城邑（至少須保留國都）。'
        };
      }
      var nName = nodeNameOf(world, nid);
      var sumC = (direction === 'demand' ? '要求對方割讓' : '割讓') + '「' + nName + '」';
      return { ok: true, termType: 'CEDE_CITY', direction: direction, cedeNodeId: nid, cedeNodeName: nName, indemnityAmount: 0, summary: sumC };
    }
    // INDEMNITY
    var amt = computeIndemnityAmount(state, payerCid, cmd ? cmd.indemnityAmount : null);
    if (amt < 10) {
      return {
        ok: false, code: 'INSUFFICIENT_INDEMNITY',
        message: (direction === 'demand' ? '對方' : '本國') + '府庫空虛，無法以賠款議和。'
      };
    }
    var sumI = (direction === 'demand' ? '要求對方賠款 ' : '賠款 ') + amt + ' 金';
    return { ok: true, termType: 'INDEMNITY', direction: direction, cedeNodeId: null, cedeNodeName: null, indemnityAmount: amt, summary: sumI };
  }

  /** 依條件輕重調整接受率（單純停戰與原本 computePeaceAcceptProb 完全一致） */
  function computeConditionalPeaceProb(world, state, fromCid, toCid, war, terms, W) {
    var base = Game.Diplomacy.computePeaceAcceptProb(world, state, fromCid, toCid, war, W);
    if (!terms || terms.termType === 'WHITE_PEACE') { return base; }
    var c15 = C15();
    var adj = 0;
    if (terms.termType === 'CEDE_CITY') {
      adj = terms.direction === 'demand' ? c15.PEACE_DEMAND_CEDE_ACCEPT_PENALTY : c15.PEACE_OFFER_CEDE_ACCEPT_BONUS;
    } else if (terms.termType === 'INDEMNITY') {
      adj = terms.direction === 'demand' ? c15.PEACE_DEMAND_INDEMNITY_ACCEPT_PENALTY : c15.PEACE_OFFER_INDEMNITY_ACCEPT_BONUS;
    }
    return U().clamp(base + adj, W.PEACE_ACCEPT_MIN, W.PEACE_ACCEPT_MAX);
  }

  /** AI 戰敗對玩家求和時，依實力比與城池／府庫決定附帶條件 */
  function buildAiPeaceCmdToPlayer(world, state, aiCid, playerCid) {
    var c15 = C15();
    var u = U();
    var aiCd = state.countries[aiCid];
    var pCd = state.countries[playerCid];
    var cmd = { type: 'PROPOSE_PEACE', targetCountryId: playerCid, termType: 'WHITE_PEACE', direction: 'offer' };
    if (!aiCd || !pCd) { return cmd; }
    var ratio = (aiCd.troops || 0) / Math.max(1, pCd.troops || 1);
    if (ratio < c15.PEACE_AI_DEFEAT_TROOP_RATIO) {
      var aiCities = u.ownedNodes(state, aiCid);
      var cedeable = listCedeableNodes(world, state, aiCid, playerCid);
      if (aiCities.length >= c15.PEACE_AI_DEFEAT_CITY_CEDE_MIN_CITIES && cedeable.length > 0) {
        cmd.termType = 'CEDE_CITY';
        cmd.cedeNodeId = cedeable[0];
        return cmd;
      }
      if ((aiCd.treasury || 0) >= c15.PEACE_INDEMNITY_MIN) {
        cmd.termType = 'INDEMNITY';
        return cmd;
      }
    }
    return cmd;
  }

  /** 執行和平條款：簽訂停戰、移轉割讓城池或賠款、敵境軍隊回師、發 PEACE_SIGNED 與 C-6 戰報 */
  function executePeaceSettlement(ctx, fromCid, toCid, war, terms, B, T, W) {
    var u = U();
    var ec = Ec();
    var state = ctx.state;
    var world = ctx.world;

    // 執行割城或賠款
    var appliedTermText = '單純停戰';
    if (terms && terms.termType === 'CEDE_CITY' && terms.cedeNodeId) {
      var payerC = terms.direction === 'demand' ? toCid : fromCid;
      var recvC = terms.direction === 'demand' ? fromCid : toCid;
      if (state.nodeOwners[terms.cedeNodeId] === payerC && state.nodeTypes[terms.cedeNodeId] !== '都' && u.ownedNodes(state, payerC).length >= 2) {
        state.nodeOwners[terms.cedeNodeId] = recvC;
        delete state.war.sieges[terms.cedeNodeId];
        var prevP = state.countries[payerC] ? state.countries[payerC].population : 0;
        var prevR = state.countries[recvC] ? state.countries[recvC].population : 0;
        ec.recomputeCountryFromNodes(state, payerC, T);
        ec.recomputeCountryFromNodes(state, recvC, T);
        if (state.countries[payerC]) {
          ec.recordLedger(state, payerC, ctx.playerCountryId, 'population', state.countries[payerC].population - prevP, '議和割讓城邑');
        }
        if (state.countries[recvC]) {
          ec.recordLedger(state, recvC, ctx.playerCountryId, 'population', state.countries[recvC].population - prevR, '議和受讓城邑');
        }
        if (state.perception && state.perception.perceivedNodeOwners && (payerC === ctx.playerCountryId || recvC === ctx.playerCountryId)) {
          state.perception.perceivedNodeOwners[terms.cedeNodeId] = recvC;
        }
        appliedTermText = u.nameOf(world, state, payerC) + '割讓「' + nodeNameOf(world, terms.cedeNodeId) + '」予' + u.nameOf(world, state, recvC);
      }
    } else if (terms && terms.termType === 'INDEMNITY' && terms.indemnityAmount > 0) {
      var payerI = terms.direction === 'demand' ? toCid : fromCid;
      var recvI = terms.direction === 'demand' ? fromCid : toCid;
      var pCd = state.countries[payerI];
      var rCd = state.countries[recvI];
      if (pCd && rCd) {
        var paid = Math.min(Math.max(0, Math.round(pCd.treasury || 0)), Math.round(terms.indemnityAmount));
        pCd.treasury = Math.max(0, Math.round(pCd.treasury - paid));
        rCd.treasury = Math.round(rCd.treasury + paid);
        ec.recordLedger(state, payerI, ctx.playerCountryId, 'treasury', -paid, '議和賠款支出');
        ec.recordLedger(state, recvI, ctx.playerCountryId, 'treasury', paid, '議和受領賠款');
        appliedTermText = u.nameOf(world, state, payerI) + '賠款 ' + paid + ' 金予' + u.nameOf(world, state, recvI);
      }
    }

    war.active = false;
    war.endAbsMonth = ctx.settledAbsMonth;
    var expAbs = ctx.settledAbsMonth + W.TRUCE_DURATION_MONTHS;
    state.war.truces.push({
      id: 'TR_' + state.war.nextSeq.prop, countryA: fromCid, countryB: toCid,
      startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: expAbs, active: true
    });
    state.war.nextSeq.prop += 1;

    // 取消雙方間殘留的待回應求和提議
    (state.war.proposals || []).forEach(function (pr) {
      if (pr.status === 'pending' && pr.kind === 'PEACE' &&
          ((pr.fromCountryId === fromCid && pr.toCountryId === toCid) || (pr.fromCountryId === toCid && pr.toCountryId === fromCid))) {
        pr.status = 'cancelled';
      }
    });

    // 雙方於對方境內之軍隊改為回師
    state.war.armies.forEach(function (a) {
      if ((a.ownerCountryId === fromCid && state.nodeOwners[a.nodeId] === toCid) ||
          (a.ownerCountryId === toCid && state.nodeOwners[a.nodeId] === fromCid)) {
        Game.War._armyRecall.setArmyReturning(world, state, a, ctx.settledMonth, B, T, W);
      }
    });

    var invP = fromCid === ctx.playerCountryId || toCid === ctx.playerCountryId;
    u.makeEvent(ctx, {
      type: T.EVENT_TYPES.PEACE_SIGNED,
      year: ctx.settledYear, month: ctx.settledMonth, absMonth: ctx.settledAbsMonth,
      countryId: fromCid, secondaryCountryId: toCid, severity: invP ? 2 : 1,
      cause: ['雙方議和停戰（' + appliedTermText + '）'],
      truthData: { warId: war.id, truceMonths: W.TRUCE_DURATION_MONTHS, termType: terms ? terms.termType : 'WHITE_PEACE' },
      extraPublicData: { peaceTermSummary: appliedTermText }
    });

    if (Game.Exp4b15c && Game.Exp4b15c._warLoot && Game.Exp4b15c._warLoot.finalizeWarSummary) {
      Game.Exp4b15c._warLoot.finalizeWarSummary(ctx, war, 'peace', appliedTermText);
    }

    return '已與' + u.nameOf(world, state, toCid) + '國簽訂和約（' + appliedTermText + '），停戰 ' + W.TRUCE_DURATION_MONTHS + ' 月。';
  }

  /** 評估 PROPOSE_PEACE（含 C-1 玩家待回應提議與 C-2 附條件和談） */
  function evalProposePeace(world, state, cid, cmd, B, T, W) {
    var u = U();
    var tid = cmd.targetCountryId;
    var war = tid ? u.activeWar(state, cid, tid) : null;
    if (!war) { return { ok: false, code: 'NOT_AT_WAR', message: '雙方並未交戰，無須求和。' }; }
    var terms = normalizeTerms(world, state, cid, tid, cmd);
    if (!terms.ok) { return { ok: false, code: terms.code, message: terms.message }; }
    var pProb = computeConditionalPeaceProb(world, state, cid, tid, war, terms, W);
    var previewTxt = '向' + u.nameOf(world, state, tid) + '國求和【' + terms.summary + '】（預估對方接受率約 ' +
      Math.round(pProb * 100) + '%；成約則停戰 ' + W.TRUCE_DURATION_MONTHS + ' 月）';

    return {
      ok: true, code: 'OK', acceptProb: pProb, terms: terms, preview: previewTxt,
      apply: function (ctx) {
        ensurePeaceState(ctx.state);
        // C-1 必修：當 AI 向玩家求和時，絕不自動擲骰停戰，改建 pending 提議交玩家決定
        if (tid === ctx.playerCountryId && cid !== ctx.playerCountryId) {
          var already = (ctx.state.war.proposals || []).some(function (p) {
            return p.status === 'pending' && p.kind === 'PEACE' && p.fromCountryId === cid && p.toCountryId === tid;
          });
          var cdUntil = ctx.state.war.peaceProposalCooldowns[cid] || 0;
          if (already || cdUntil > ctx.settledAbsMonth) {
            return u.nameOf(world, ctx.state, cid) + '國暫未再遣和使。';
          }
          var c15 = C15();
          var isFirstStop = !war.peaceProposalAlerted;
          war.peaceProposalAlerted = true;
          ctx.state.war.proposals.push({
            id: 'PR_' + ctx.state.war.nextSeq.prop,
            kind: 'PEACE',
            fromCountryId: cid,
            toCountryId: tid,
            warId: war.id,
            termType: terms.termType,
            direction: terms.direction,
            cedeNodeId: terms.cedeNodeId,
            cedeNodeName: terms.cedeNodeName,
            indemnityAmount: terms.indemnityAmount,
            termSummary: terms.summary,
            truceMonths: W.TRUCE_DURATION_MONTHS,
            createdAbsMonth: ctx.settledAbsMonth,
            expireAbsMonth: ctx.settledAbsMonth + c15.PEACE_PROPOSAL_EXPIRE_MONTHS,
            stopFastForward: isFirstStop,
            status: 'pending'
          });
          ctx.state.war.nextSeq.prop += 1;
          ctx.state.war.peaceProposalCooldowns[cid] = ctx.settledAbsMonth + c15.PEACE_AI_TO_PLAYER_COOLDOWN_MONTHS;
          return u.nameOf(world, ctx.state, cid) + '國遣使求和（' + terms.summary + '）。';
        }
        // AI 間或玩家主動向 AI 求和：維持既有擲骰流程
        var rng = ctx.rootRng.fork('peace:' + ctx.settledAbsMonth + ':' + cid + ':' + tid);
        if (!rng.bool(pProb)) {
          return u.nameOf(world, ctx.state, tid) + '國拒絕求和（' + terms.summary + '）。';
        }
        return executePeaceSettlement(ctx, cid, tid, war, terms, B, T, W);
      }
    };
  }

  /** 處理玩家回應 kind === 'PEACE' 之待回應提議 */
  function respondPeaceProposal(ctx, pr, cid, accept, B, T, W) {
    var u = U();
    var state = ctx.state;
    pr.status = accept ? 'accepted' : 'rejected';
    if (!accept) {
      return '已拒絕' + u.nameOf(ctx.world, state, pr.fromCountryId) + '國之求和提議（戰事持續）。';
    }
    var war = u.activeWar(state, pr.fromCountryId, cid);
    if (!war) {
      return '雙方已無交戰狀態，該和議作罷。';
    }
    var terms = {
      termType: pr.termType || 'WHITE_PEACE',
      direction: pr.direction || 'offer',
      cedeNodeId: pr.cedeNodeId || null,
      cedeNodeName: pr.cedeNodeName || null,
      indemnityAmount: pr.indemnityAmount || 0,
      summary: pr.termSummary || '單純停戰'
    };
    return executePeaceSettlement(ctx, pr.fromCountryId, cid, war, terms, B, T, W);
  }

  Game.Exp4b15c._peace = {
    ensurePeaceState: ensurePeaceState,
    listCedeableNodes: listCedeableNodes,
    computeIndemnityAmount: computeIndemnityAmount,
    normalizeTerms: normalizeTerms,
    computeConditionalPeaceProb: computeConditionalPeaceProb,
    buildAiPeaceCmdToPlayer: buildAiPeaceCmdToPlayer,
    executePeaceSettlement: executePeaceSettlement,
    evalProposePeace: evalProposePeace,
    respondPeaceProposal: respondPeaceProposal
  };
})(window.Game);
