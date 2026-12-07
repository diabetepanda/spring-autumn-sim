/**
 * logic/memorial_templates_a.js
 * D-037 奏章模板庫前半（純資料：軍事 MIL、財政 FIN、人事 PER，共 12 種）。
 * 標題 ≤ 24 字、摘要 ≤ 60 字、選項名 ≤ 8 字（裁定 9）。
 * 延遲與隱藏真相變體皆預先寫入規則，不接 AI、不碰 DOM。
 */
(function (Game) {
  'use strict';

  var TEMPLATES_A = [
    // ==================== 軍事類（MIL，4 種） ====================
    {
      id: 'M01', category: 'MIL', isCrisis: true,
      title: '邊將請增兵備邊',
      summary: '{P}奏稱邊防兵薄，請募卒增援；{O}以府庫宜節用為由反對。',
      proposerRole: 'military', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '准奏增兵',
          imm: { treasury: -90, troops: 480, publicOrder: -4 },
          att: { pL: 6, pG: -6, oL: -3, oG: 5, tie: -8 },
          delayed: { months: 3, spec: { morale: 5 }, label: '新募邊卒整訓成軍，士氣大振' },
          delayedPublicHint: '約 3 月後新卒成軍，可振作軍中士氣。',
          risks: ['府庫支出較重，且募兵略損民心。']
        },
        {
          id: 'reject', label: '駁回所請',
          imm: {},
          att: { pL: -5, pG: 6, oL: 4, oG: -3, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['上奏武將恐心生怨望。']
        },
        {
          id: 'compromise', label: '折衷小募',
          imm: { treasury: -45, troops: 240, publicOrder: -2 },
          att: { pL: 2, pG: -2, oL: 1, oG: 2, tie: -4 },
          delayed: { months: 3, spec: { morale: 3 }, label: '小批新卒成軍，士氣回升' },
          delayedPublicHint: '約 3 月後新卒成軍，士氣微升。',
          risks: ['雙方皆有微詞，但財力負擔較輕。']
        }
      ],
      onExpire: { morale: -2, label: '增兵奏章逾期未批，邊軍士氣微降' }
    },
    {
      id: 'M02', category: 'MIL', isCrisis: false,
      title: '請急修邊關城垣',
      summary: '{P}奏稱關隘年久失修，請撥款築防；{O}憂工程耗財過鉅。',
      proposerRole: 'military', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '准撥全款',
          imm: { treasury: -80 },
          att: { pL: 5, pG: -4, oL: -2, oG: 4, tie: -6 },
          delayed: { months: 3, spec: { borderDefense: 0.12 }, label: '邊關城垣修繕完工，守備大增' },
          delayedPublicHint: '約 3 月後邊邑城防完工加固。',
          risks: ['動用較多府庫銀兩。']
        },
        {
          id: 'reject', label: '暫緩修築',
          imm: {},
          att: { pL: -4, pG: 5, oL: 3, oG: -2, tie: -4 },
          delayed: null, delayedPublicHint: null,
          risks: ['邊防維持現狀，武將不滿。']
        },
        {
          id: 'compromise', label: '折衷略修',
          imm: { treasury: -40 },
          att: { pL: 2, pG: -1, oL: 1, oG: 1, tie: -2 },
          delayed: { months: 3, spec: { borderDefense: 0.06 }, label: '邊關簡易修繕完工' },
          delayedPublicHint: '約 3 月後完成簡易加固。',
          risks: ['城防增幅有限。']
        }
      ],
      onExpire: { publicOrder: -1, label: '修城奏章逾期未批，邊民略感不安' }
    },
    {
      id: 'M03', category: 'MIL', isCrisis: true,
      title: '武將請整軍耀武',
      summary: '{P}請開倉犒師、閱兵振威；{O}以糧儲非易勸君審慎。',
      proposerRole: 'military', opponentRole: 'elder',
      options: [
        {
          id: 'approve', label: '准予閱兵',
          imm: { foodStock: -450, treasury: -40, morale: 8 },
          att: { pL: 5, pG: -5, oL: -2, oG: 4, tie: -6 },
          delayed: { months: 2, spec: { morale: 3 }, label: '三軍操練見效，軍威日盛' },
          delayedPublicHint: '約 2 月後操練見效，士氣續升。',
          risks: ['耗損存糧與府庫。']
        },
        {
          id: 'reject', label: '駁回所請',
          imm: {},
          att: { pL: -5, pG: 6, oL: 4, oG: -3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['軍中將士略有怨言。']
        },
        {
          id: 'compromise', label: '簡儀小閱',
          imm: { foodStock: -200, morale: 4 },
          att: { pL: 2, pG: -2, oL: 1, oG: 0, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['小耗存糧，士氣溫和提升。']
        }
      ],
      onExpire: { morale: -2, label: '整軍奏章逾期，軍中士氣稍懈' }
    },
    {
      id: 'M04', category: 'MIL', isCrisis: false,
      title: '文臣請裁冗兵節餉',
      summary: '{P}奏稱平時養兵耗餉過甚，請裁汰老弱；{O}力言不可自毀長城。',
      proposerRole: 'civil', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '准裁冗兵',
          imm: { troopsPct: -0.10, treasury: 30, morale: -5 },
          att: { pL: 5, pG: -4, oL: -6, oG: 7, tie: -8 },
          delayed: null, delayedPublicHint: null,
          risks: ['常備兵減員，掌兵武將強烈不滿。']
        },
        {
          id: 'reject', label: '維持兵額',
          imm: {},
          att: { pL: -4, pG: 5, oL: 5, oG: -4, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['軍費負擔持續，文臣失意。']
        },
        {
          id: 'compromise', label: '略汰半數',
          imm: { troopsPct: -0.05, morale: -2 },
          att: { pL: 2, pG: -1, oL: -1, oG: 2, tie: -4 },
          delayed: null, delayedPublicHint: null,
          risks: ['節省幅度有限，武將微有不滿。']
        }
      ],
      onExpire: { treasury: -15, label: '裁兵奏章逾期未批，冗餉續耗府庫' }
    },

    // ==================== 財政類（FIN，4 種） ====================
    {
      id: 'F01', category: 'FIN', isCrisis: true,
      title: '司徒請加徵關市商稅',
      summary: '{P}奏稱府庫日絀，請暫徵商市之稅；{O}憂與民爭利招怨。',
      proposerRole: 'civil', opponentRole: 'loyal',
      options: [
        {
          id: 'approve', label: '准徵商稅',
          imm: { treasury: 90, publicOrder: -6 },
          att: { pL: 4, pG: -3, oL: -4, oG: 5, tie: -6 },
          delayed: { months: 4, spec: { treasury: -25 }, label: '商旅避稅減少，關市稅收略降' },
          delayedPublicHint: '約 4 月後可能影響商旅往來。',
          risks: ['民心下降，忠臣頗有異議。']
        },
        {
          id: 'reject', label: '駁回加稅',
          imm: {},
          att: { pL: -3, pG: 4, oL: 5, oG: -4, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['府庫吃緊未解。']
        },
        {
          id: 'compromise', label: '折衷輕徵',
          imm: { treasury: 45, publicOrder: -2 },
          att: { pL: 2, pG: -1, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['收入減半，民心微降。']
        }
      ],
      onExpire: { treasury: -10, label: '商稅奏章逾期未議，度支續緊' }
    },
    {
      id: 'F02', category: 'FIN', isCrisis: false,
      title: '請減免邊邑歲賦安民',
      summary: '{P}奏稱百姓疲困，請減賦息民；{O}憂府庫收入驟減。',
      proposerRole: 'loyal', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '准免歲賦',
          imm: { treasury: -55, publicOrder: 8 },
          att: { pL: 5, pG: -5, oL: -2, oG: 4, tie: -6 },
          delayed: { months: 4, spec: { harvestBonus: 0.04 }, label: '輕賦安民見效，農作漸豐' },
          delayedPublicHint: '約 4 月後農桑回暖，有助秋收。',
          risks: ['短期府庫減少。']
        },
        {
          id: 'reject', label: '照舊徵收',
          imm: { publicOrder: -3 },
          att: { pL: -5, pG: 5, oL: 3, oG: -2, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['百姓失望，民心下滑。']
        },
        {
          id: 'compromise', label: '折衷減半',
          imm: { treasury: -25, publicOrder: 4 },
          att: { pL: 2, pG: -2, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['安民效果較溫和。']
        }
      ],
      onExpire: { publicOrder: -2, label: '減賦奏章逾期未批，民間頗有怨聲' }
    },
    {
      id: 'F03', category: 'FIN', isCrisis: false, schemerCapable: true,
      title: '請清查倉廩核對帳目',
      summary: '{P}自請督辦清查倉廩以杜弊端；{O}稱驚擾地方不宜輕動。',
      proposerRole: 'schemer_or_loyal', opponentRole: 'any_other',
      options: [
        {
          id: 'approve', label: '准其督辦',
          imm: {},
          att: { pL: 4, pG: -4, oL: -3, oG: 4, tie: -6 },
          delayed: { months: 2, spec: { foodStock: 500, treasury: 35 }, label: '倉廩核帳完畢，追回隱匿糧款' },
          secretDelayedSpec: { months: 2, spec: { treasury: -45, publicOrder: -3 }, label: '清查反致府庫虧空、民怨暗生' },
          delayedPublicHint: '清查需 2 月，實際成效視督辦者而定。',
          risks: ['清查耗時 2 月，成效繫於督辦大臣操守。']
        },
        {
          id: 'reject', label: '駁回清查',
          imm: {},
          att: { pL: -4, pG: 5, oL: 4, oG: -3, tie: -4 },
          delayed: null, delayedPublicHint: null,
          risks: ['倉儲積弊未除，上奏者失意。']
        },
        {
          id: 'compromise', label: '二人共查',
          imm: {},
          att: { pL: 1, pG: 0, oL: 1, oG: 1, tie: -6 },
          delayed: { months: 2, spec: { foodStock: 220 }, label: '二臣互相牽制查帳，追回部分餘糧' },
          secretDelayedSpec: { months: 2, spec: { foodStock: 220 }, label: '二臣互相牽制查帳，追回部分餘糧' },
          delayedPublicHint: '二人共查需 2 月，可互相牽制。',
          risks: ['二臣共事恐增嫌隙。']
        }
      ],
      onExpire: { foodStock: -120, label: '核帳奏章逾期，倉廩略有耗損' }
    },
    {
      id: 'F04', category: 'FIN', isCrisis: false,
      title: '司空請興修溝洫勸農',
      summary: '{P}請趁農時興修水利以利秋收；{O}憂佔用軍需銀兩。',
      proposerRole: 'civil', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '准興水利',
          imm: { treasury: -60, harvestBonus: 0.08, publicOrder: 3 },
          att: { pL: 5, pG: -4, oL: -1, oG: 3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['耗費府庫，待秋收方見實利。']
        },
        {
          id: 'reject', label: '駁回所請',
          imm: {},
          att: { pL: -4, pG: 4, oL: 3, oG: -2, tie: -4 },
          delayed: null, delayedPublicHint: null,
          risks: ['錯失農時水利之利。']
        },
        {
          id: 'compromise', label: '擇要小修',
          imm: { treasury: -30, harvestBonus: 0.04 },
          att: { pL: 2, pG: -1, oL: 0, oG: 0, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['收成增益減半。']
        }
      ],
      onExpire: { label: '水利奏章逾期，本季未動工' }
    },

    // ==================== 人事類（PER，4 種） ====================
    {
      id: 'P01', category: 'PER', isCrisis: false, schemerCapable: true,
      title: '重臣自請加封閒邑',
      summary: '{P}以勤勞王事自請加封閒邑；{O}諫稱封地過廣非公室之福。',
      proposerRole: 'ambitious', opponentRole: 'loyal',
      options: [
        {
          id: 'approve', label: '准賜封邑',
          imm: { grantFiefToProposer: true },
          att: { pL: 6, pG: -8, pA: 8, oL: -4, oG: 5, tie: -8 },
          delayed: null, delayedPublicHint: null,
          risks: ['擴大該臣封地，可能助長其勢力與異動風險。']
        },
        {
          id: 'reject', label: '婉拒封地',
          imm: {},
          att: { pL: -6, pG: 8, oL: 5, oG: -3, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['上奏重臣怨望顯著上升。']
        },
        {
          id: 'compromise', label: '改賜金帛',
          imm: { treasury: -45 },
          att: { pL: 2, pG: -3, oL: 2, oG: -1, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['須支用府庫，以財代地。']
        }
      ],
      onExpire: { label: '請封奏章逾期留中，上奏者微有怨言' }
    },
    {
      id: 'P02', category: 'PER', isCrisis: false,
      title: '世族請薦族人分掌兵馬',
      summary: '{P}舉薦門下子弟分領禁旅；{O}恐世族兵權日重而反對。',
      proposerRole: 'clan', opponentRole: 'other_faction',
      options: [
        {
          id: 'approve', label: '准增兵權',
          imm: { proposerTroopDelta: 8 },
          att: { pL: 5, pG: -5, pA: 4, oL: -3, oG: 5, tie: -7 },
          delayed: null, delayedPublicHint: null,
          risks: ['該臣帳面兵權上升，須防尾大不掉。']
        },
        {
          id: 'reject', label: '駁回所薦',
          imm: {},
          att: { pL: -5, pG: 6, oL: 4, oG: -3, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['世族派心生不滿。']
        },
        {
          id: 'compromise', label: '賜虛銜賞',
          imm: { treasury: -30 },
          att: { pL: 1, pG: -1, oL: 1, oG: 0, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['小耗府庫，不增兵權。']
        }
      ],
      onExpire: { label: '舉薦奏章逾期未批，朝議無果' }
    },
    {
      id: 'P03', category: 'PER', isCrisis: true,
      title: '朝臣請裁抑重臣兵權',
      summary: '{P}密奏{O}兵權過重宜早裁抑；{O}聞訊極力辯白。',
      proposerRole: 'rival_of_heavy', opponentRole: 'heavy_troops',
      options: [
        {
          id: 'approve', label: '准收兵權',
          imm: { opponentTroopDelta: -10 },
          att: { pL: 5, pG: -4, oL: -7, oG: 10, tie: -10 },
          delayed: null, delayedPublicHint: null,
          risks: ['被削權重臣怨望大增，須防朝堂生變。']
        },
        {
          id: 'reject', label: '斥為離間',
          imm: {},
          att: { pL: -4, pG: 5, oL: 4, oG: -3, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['重臣兵權不變，進諫者寒心。']
        },
        {
          id: 'compromise', label: '減半厚賞',
          imm: { opponentTroopDelta: -5, treasury: -40 },
          att: { pL: 2, pG: -1, oL: -1, oG: 3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['溫和收權並以府庫安撫。']
        }
      ],
      onExpire: { label: '裁權奏章逾期，朝中權勢照舊' }
    },
    {
      id: 'P04', category: 'PER', isCrisis: false,
      title: '將領請犒賞軍士',
      summary: '{P}奏稱將士戍邊辛勞，請頒犒賞；{O}以度支緊張反對。',
      proposerRole: 'military', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '准予厚賞',
          imm: { treasury: -55, morale: 9 },
          att: { pL: 6, pG: -5, oL: -2, oG: 4, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['府庫支出較多。']
        },
        {
          id: 'reject', label: '駁回犒賞',
          imm: { morale: -4 },
          att: { pL: -5, pG: 6, oL: 3, oG: -2, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['軍心略降，將領不悅。']
        },
        {
          id: 'compromise', label: '折衷薄賞',
          imm: { treasury: -25, morale: 4 },
          att: { pL: 2, pG: -2, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['支出減半，士氣微升。']
        }
      ],
      onExpire: { morale: -2, label: '犒賞奏章逾期未批，軍士略有怨言' }
    }
  ];

  Game.Exp4ap._templatesA = TEMPLATES_A;
})(window.Game);
