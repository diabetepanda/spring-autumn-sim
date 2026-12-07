/**
 * logic/memorial_templates_b.js
 * D-037 奏章模板庫後半（純資料：外交 DIP、災荒 DIS、派系 FAC，共 12 種）。
 * 標題 ≤ 24 字、摘要 ≤ 60 字、選項名 ≤ 8 字（裁定 9）。
 * 凡取決於隱藏真相之結果（細作／奸臣／誣告），預覽與回執文字與一般版完全一致（裁定 8）。
 */
(function (Game) {
  'use strict';

  var TEMPLATES_B = [
    // ==================== 外交類（DIP，4 種） ====================
    {
      id: 'D01', category: 'DIP', isCrisis: false, schemerCapable: true,
      title: '鄰邦使者叩關請盟',
      summary: '{P}力主與{C}國締盟以固外援；{O}疑其居心叵測而反對。',
      proposerRole: 'diplomat_or_spy', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '遣使締盟',
          imm: { treasury: -35 },
          att: { pL: 5, pG: -4, oL: -3, oG: 4, tie: -6 },
          delayed: { months: 2, spec: { formAllianceTarget: true }, label: '使者覆命，與鄰國外交折衝見果' },
          secretDelayedSpec: { months: 2, spec: { credit: -4, markWaryTarget: true }, label: '使者覆命，對方態度曖昧未成實盟' },
          delayedPublicHint: '使者往返約需 2 月，成盟與否視對方誠意而定。',
          risks: ['須備聘禮，且鄰國虛實難測。']
        },
        {
          id: 'reject', label: '婉拒來使',
          imm: {},
          att: { pL: -4, pG: 5, oL: 4, oG: -3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['錯失外援機會，主盟者失意。']
        },
        {
          id: 'compromise', label: '厚待觀望',
          imm: { treasury: -20, markFriendlyTarget: true },
          att: { pL: 1, pG: -1, oL: 1, oG: 0, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['小耗聘禮，與該國轉趨親善但不即締盟。']
        }
      ],
      onExpire: { credit: -2, label: '請盟奏章逾期未覆，外交威望微損' }
    },
    {
      id: 'D02', category: 'DIP', isCrisis: true, schemerCapable: true,
      title: '請遣使厚幣緩解敵邦',
      summary: '{P}請贈幣以緩{C}國敵意；{O}斥為示弱徒長敵焰。',
      proposerRole: 'elder_or_spy', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '准贈厚幣',
          imm: { treasury: -65 },
          att: { pL: 4, pG: -4, oL: -4, oG: 5, tie: -7 },
          delayed: { months: 2, spec: { credit: 4, markWaryTarget: true }, label: '使節緩敵奏效，邊境氣氛暫緩' },
          secretDelayedSpec: { months: 2, spec: { morale: -4 }, label: '厚幣未獲善報，軍中反生怨氣' },
          delayedPublicHint: '使節赴敵約需 2 月，成效視對方動向而定。',
          risks: ['府庫支出甚鉅，主戰派強烈反對。']
        },
        {
          id: 'reject', label: '嚴詞駁回',
          imm: { morale: 3 },
          att: { pL: -4, pG: 4, oL: 5, oG: -4, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['軍心振奮，但敵意未減。']
        },
        {
          id: 'compromise', label: '薄禮探情',
          imm: { treasury: -25 },
          att: { pL: 2, pG: -1, oL: 0, oG: 1, tie: -2 },
          delayed: { months: 2, spec: { revealTargetSnapshot: true }, label: '使節歸報鄰國近況' },
          secretDelayedSpec: { months: 2, spec: { revealTargetSnapshot: true }, label: '使節歸報鄰國近況' },
          delayedPublicHint: '約 2 月後使節帶回該國近況。',
          risks: ['僅探虛實，無力化解敵意。']
        }
      ],
      onExpire: { label: '緩敵奏章逾期未批，邊境照舊對峙' }
    },
    {
      id: 'D03', category: 'DIP', isCrisis: false,
      title: '邊境商旅摩擦請定奪',
      summary: '{P}奏報與{C}國邊境起商旅爭執，請示強硬或禮讓；{O}持異見。',
      proposerRole: 'military', opponentRole: 'elder',
      options: [
        {
          id: 'approve', label: '強硬索賠',
          imm: { morale: 4, markWaryTarget: true },
          att: { pL: 4, pG: -3, oL: -2, oG: 3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['可能加劇與該國猜忌。']
        },
        {
          id: 'reject', label: '禮讓息事',
          imm: { treasury: -20, credit: 3, morale: -3 },
          att: { pL: -4, pG: 5, oL: 4, oG: -3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['軍中略感屈辱，但保全外交信義。']
        },
        {
          id: 'compromise', label: '按律共審',
          imm: { treasury: -10, credit: 1 },
          att: { pL: 1, pG: 0, oL: 1, oG: 0, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['兩派皆可接受，支出輕微。']
        }
      ],
      onExpire: { publicOrder: -2, label: '邊境摩擦逾期未決，邊民略有驚擾' }
    },
    {
      id: 'D04', category: 'DIP', isCrisis: false,
      title: '鄰邦新勢力遣使求認',
      summary: '{P}請承認新立之{C}國以牽制強鄰；{O}憂惹怒其原宗主。',
      proposerRole: 'ambitious', opponentRole: 'elder',
      options: [
        {
          id: 'approve', label: '正式承認',
          imm: { recognizeRebelTarget: true },
          att: { pL: 5, pG: -4, oL: -4, oG: 5, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['將與該新國之原宗主交惡。']
        },
        {
          id: 'reject', label: '拒不承認',
          imm: {},
          att: { pL: -4, pG: 4, oL: 4, oG: -3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['錯失拉攏新勢力先機。']
        },
        {
          id: 'compromise', label: '暗通音問',
          imm: { treasury: -20, markFriendlyTarget: true },
          att: { pL: 2, pG: -1, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['不公開表態，小耗府庫維繫往來。']
        }
      ],
      onExpire: { label: '新國求認奏章逾期，使者空手而返' }
    },

    // ==================== 災荒類（DIS，4 種） ====================
    {
      id: 'S01', category: 'DIS', isCrisis: true,
      title: '地方告急請開倉賑濟',
      summary: '{P}奏報民有飢色，請急開倉賑災；{O}憂軍糧存量吃緊。',
      proposerRole: 'loyal', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '開倉賑災',
          imm: { foodMonths: -0.35, publicOrder: 10 },
          att: { pL: 6, pG: -5, oL: -2, oG: 4, tie: -5 },
          delayed: { months: 3, spec: { popPct: 0.004 }, label: '賑災見效，流民漸歸鄉里' },
          delayedPublicHint: '約 3 月後流民返鄉，有利戶口穩定。',
          risks: ['直接消耗存糧，須留意下月口糧。']
        },
        {
          id: 'reject', label: '留糧備戰',
          imm: { publicOrder: -7 },
          att: { pL: -5, pG: 6, oL: 3, oG: -2, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['民心顯著下降。']
        },
        {
          id: 'compromise', label: '購糧賑濟',
          imm: { treasury: -45, publicOrder: 6 },
          att: { pL: 3, pG: -2, oL: 1, oG: 0, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['動用府庫保住倉糧。']
        }
      ],
      onExpire: { publicOrder: -4, label: '賑災奏章逾期未批，民間怨聲漸起' }
    },
    {
      id: 'S02', category: 'DIS', isCrisis: true,
      title: '郡邑現疫請設棚施藥',
      summary: '{P}奏稱邊邑時疫初起，請撥款施藥；{O}以府庫拮据勸減規模。',
      proposerRole: 'loyal', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '全額施藥',
          imm: { treasury: -55, publicOrder: 6 },
          att: { pL: 5, pG: -4, oL: -2, oG: 3, tie: -4 },
          delayed: { months: 2, spec: { publicOrder: 3 }, label: '施藥見效，疫勢順利平息' },
          delayedPublicHint: '約 2 月後可望平息疫勢、穩定民心。',
          risks: ['府庫開銷較高。']
        },
        {
          id: 'reject', label: '聽其自息',
          imm: { publicOrder: -5 },
          att: { pL: -4, pG: 5, oL: 2, oG: -1, tie: -4 },
          delayed: { months: 2, spec: { publicOrder: -3 }, label: '疫勢蔓延，民心續損' },
          delayedPublicHint: '若放任不理，約 2 月後民怨恐再增。',
          risks: ['民心重挫。']
        },
        {
          id: 'compromise', label: '封鎖重邑',
          imm: { treasury: -25, publicOrder: 2 },
          att: { pL: 1, pG: -1, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['花費折半，效果有限。']
        }
      ],
      onExpire: { publicOrder: -3, label: '防疫奏章逾期，民間頗生恐慌' }
    },
    {
      id: 'S03', category: 'DIS', isCrisis: false,
      title: '災後請緩徵秋賦一季',
      summary: '{P}奏請緩徵災邑秋賦以紓民困；{O}憂國用無以為繼。',
      proposerRole: 'elder', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '准予緩徵',
          imm: { publicOrder: 8 },
          att: { pL: 5, pG: -4, oL: -2, oG: 4, tie: -5 },
          delayed: { months: 2, spec: { treasury: -40 }, label: '緩徵秋賦入帳減少，然民心安穩' },
          delayedPublicHint: '約 2 月後國庫入帳將略少於常歲。',
          risks: ['影響後續稅收。']
        },
        {
          id: 'reject', label: '嚴令催徵',
          imm: { treasury: 20, publicOrder: -6 },
          att: { pL: -4, pG: 5, oL: 4, oG: -3, tie: -5 },
          delayed: null, delayedPublicHint: null,
          risks: ['民心下降，老臣不滿。']
        },
        {
          id: 'compromise', label: '僅緩重邑',
          imm: { treasury: -20, publicOrder: 4 },
          att: { pL: 2, pG: -1, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['小減收入，適度安民。']
        }
      ],
      onExpire: { publicOrder: -2, label: '緩賦奏章逾期，有司仍按舊例催科' }
    },
    {
      id: 'S04', category: 'DIS', isCrisis: true,
      title: '豪強囤糧請官府平糶',
      summary: '{P}劾世族豪強囤積居奇，請官府平糶；{O}為世族極力辯護。',
      proposerRole: 'loyal', opponentRole: 'clan',
      options: [
        {
          id: 'approve', label: '嚴令平糶',
          imm: { foodStock: 350, publicOrder: 7 },
          att: { pL: 5, pG: -5, oL: -4, oG: 6, tie: -8 },
          delayed: null, delayedPublicHint: null,
          risks: ['世族大臣怨望明顯上升。']
        },
        {
          id: 'reject', label: '維持市價',
          imm: { publicOrder: -4 },
          att: { pL: -4, pG: 5, oL: 4, oG: -3, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['百姓買糧維艱，民心下滑。']
        },
        {
          id: 'compromise', label: '市價官糴',
          imm: { treasury: -35, foodStock: 220, publicOrder: 3 },
          att: { pL: 2, pG: -1, oL: 0, oG: 1, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['由府庫補貼購糧，緩解對立。']
        }
      ],
      onExpire: { publicOrder: -3, label: '平糶奏章逾期，市井糧價續漲' }
    },

    // ==================== 派系類（FAC，4 種） ====================
    {
      id: 'C01', category: 'FAC', isCrisis: true, schemerCapable: true,
      title: '朝臣彈劾政敵請貶斥',
      summary: '{P}上疏彈劾{O}結黨營私、請求貶罰；{O}上表自陳無罪。',
      proposerRole: 'rival_pair_a', opponentRole: 'rival_pair_b',
      options: [
        {
          id: 'approve', label: '准予貶罰',
          imm: { opponentTroopDelta: -5 },
          att: { pL: 6, pG: -5, oL: -8, oG: 12, tie: -12 },
          delayed: { months: 3, spec: { morale: 2 }, label: '朝堂整肅見效，政令一時暢通' },
          secretDelayedSpec: { months: 3, spec: { publicOrder: -3 }, label: '朝野私議前案有冤，人心微動' },
          delayedPublicHint: '貶罰後約 3 月見朝野反應，是非尚待驗證。',
          risks: ['被劾大臣怨望大增，派系徹底決裂。']
        },
        {
          id: 'reject', label: '留中不發',
          imm: {},
          att: { pL: -5, pG: 6, oL: 5, oG: -4, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['彈劾者失意，朝爭仍暗流湧動。']
        },
        {
          id: 'compromise', label: '暗訪查核',
          imm: { startInvestigation: true },
          att: { pL: 1, pG: 2, oL: 0, oG: 2, tie: -4 },
          delayed: null, delayedPublicHint: '已轉交暗訪調查，約 3 月後回報。',
          risks: ['暫不貶罰，靜候調查回報。']
        }
      ],
      onExpire: { label: '彈劾奏章逾期未議，兩臣私下怨隙更深' }
    },
    {
      id: 'C02', category: 'FAC', isCrisis: false,
      title: '宗室與外姓爭朝會席次',
      summary: '{P}請依古禮尊宗室席次；{O}請論功勞不分宗姓。',
      proposerRole: 'royal', opponentRole: 'non_royal',
      options: [
        {
          id: 'approve', label: '尊尚宗室',
          imm: {},
          att: { pL: 4, pG: -4, oL: -3, oG: 4, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['外姓重臣略有不平。']
        },
        {
          id: 'reject', label: '論功排次',
          imm: {},
          att: { pL: -3, pG: 4, oL: 4, oG: -4, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['宗室大臣不悅。']
        },
        {
          id: 'compromise', label: '依爵折衷',
          imm: { credit: 1 },
          att: { pL: 0, pG: 1, oL: 0, oG: 1, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['兩派皆微有不滿，但保全禮制體面。']
        }
      ],
      onExpire: { label: '禮制席次奏章逾期，朝儀照舊' }
    },
    {
      id: 'C03', category: 'FAC', isCrisis: false, schemerCapable: true,
      title: '重臣請兼攝要務',
      summary: '{P}請兼領要務以統籌政令；{O}諫稱事權宜分不可獨專。',
      proposerRole: 'schemer_or_ambitious', opponentRole: 'loyal',
      options: [
        {
          id: 'approve', label: '准其兼攝',
          imm: { proposerTroopDelta: 6 },
          att: { pL: 5, pG: -6, pA: 6, oL: -4, oG: 5, tie: -8 },
          delayed: { months: 3, spec: { treasury: 30 }, label: '政令統一見效，府庫略有盈餘' },
          secretDelayedSpec: { months: 3, spec: { treasury: -40 }, label: '兼攝要務期間帳目不清，府庫反虧' },
          delayedPublicHint: '兼攝約 3 月後見政務成效，視其操守而定。',
          risks: ['該臣權柄上升，反對派不滿。']
        },
        {
          id: 'reject', label: '駁回所請',
          imm: {},
          att: { pL: -5, pG: 7, oL: 5, oG: -4, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['上奏重臣頗懷怨望。']
        },
        {
          id: 'compromise', label: '二臣共理',
          imm: {},
          att: { pL: 0, pG: 2, oL: 2, oG: -1, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['互相牽制，但兩臣嫌隙加重。']
        }
      ],
      onExpire: { label: '兼攝奏章逾期未批，事權維持現狀' }
    },
    {
      id: 'C04', category: 'FAC', isCrisis: true, schemerCapable: true,
      title: '密奏某臣私通外邦',
      summary: '{P}密奏{O}疑與他國使節暗通；{O}泣訴遭人構陷。',
      proposerRole: 'accuser', opponentRole: 'suspect',
      options: [
        {
          id: 'approve', label: '收權查辦',
          imm: { opponentTroopDelta: -8 },
          att: { pL: 5, pG: -4, oL: -8, oG: 12, tie: -10 },
          delayed: { months: 2, spec: { clearForeignTie: true, morale: 3 }, label: '查辦落實，清除暗通外邦之患' },
          secretDelayedSpec: { months: 2, spec: { publicOrder: -3, opponentClanGriev: 6 }, label: '查無實據，朝中宗族頗感寒心' },
          delayedPublicHint: '收權查辦需 2 月方能水落石出。',
          risks: ['若查無實據恐寒忠臣之心；若屬實可除大患。']
        },
        {
          id: 'reject', label: '斥為流言',
          imm: {},
          att: { pL: -5, pG: 6, oL: 4, oG: -3, tie: -6 },
          delayed: null, delayedPublicHint: null,
          risks: ['舉報者失意，若確有私通則留後患。']
        },
        {
          id: 'compromise', label: '命人暗訪',
          imm: { startInvestigation: true },
          att: { pL: 1, pG: 1, oL: 0, oG: 1, tie: -3 },
          delayed: null, delayedPublicHint: '已不驚動對方、啟動 3 月暗訪調查。',
          risks: ['暫不收權，需待 3 月暗訪回報。']
        }
      ],
      onExpire: { label: '私通密奏逾期未理，朝堂暗生猜忌' }
    }
  ];

  Game.Exp4ap._templatesB = TEMPLATES_B;
})(window.Game);
