/**
 * logic/audience_templates.js
 * D-038 上朝擴充議題（6 則官職／派系議案，含 2 則奸臣變體，與緊急奏章完全分池）
 * 與公開表態理由詞庫（附議／反對／不語，每句 ≤24 字；忠臣與奸臣共用同一套詞庫）。
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  var AUDIENCE_TEMPLATES = [
    {
      id: 'A01', category: 'MIL', isCrisis: false,
      title: '大司馬請秋操整軍',
      summary: '{P}奏請撥款操演車徒以飭武備；{O}以度支宜節勸緩。',
      proposerRole: 'military', opponentRole: 'civil',
      options: [
        {
          id: 'approve', label: '准予操演',
          imm: { treasury: -35, morale: 5 },
          att: { pL: 4, pG: -4, oL: -1, oG: 2, tie: -4 },
          delayed: { months: 2, spec: { morale: 2 }, label: '軍伍操演見效，士卒紀律更整' },
          delayedPublicHint: '約 2 月後操演見效，有助穩固軍心。',
          risks: ['須支用少量府庫銀兩。']
        },
        {
          id: 'reject', label: '駁回所請',
          imm: {},
          att: { pL: -2, pG: 4, oL: 2, oG: -2, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['掌兵大臣略有失意。']
        }
      ],
      onExpire: { label: '整軍之議作罷' }
    },
    {
      id: 'A02', category: 'FIN', isCrisis: false, schemerCapable: true,
      title: '司徒請清丈田畝核稅',
      summary: '{P}請清丈境內田畝以實賦稅；{O}憂擾動鄉里民心。',
      proposerRole: 'civil', opponentRole: 'clan',
      options: [
        {
          id: 'approve', label: '准行清丈',
          imm: { treasury: -20, publicOrder: -2 },
          att: { pL: 4, pG: -4, oL: -2, oG: 3, tie: -5 },
          delayed: { months: 3, spec: { treasury: 65 }, label: '田畝核實完畢，府庫歲入增加' },
          secretDelayedSpec: { months: 3, spec: { treasury: -25, publicOrder: -3 }, label: '清丈流於徇私，反損府庫與民心' },
          delayedPublicHint: '清丈需 3 月，成效視主辦有司而定。',
          risks: ['短期耗費公帑且微損民心。']
        },
        {
          id: 'reject', label: '駁回清丈',
          imm: {},
          att: { pL: -2, pG: 4, oL: 2, oG: -2, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['舊籍照舊，度支未增。']
        }
      ],
      onExpire: { label: '清丈田畝之議作罷' }
    },
    {
      id: 'A03', category: 'PER', isCrisis: false, schemerCapable: true,
      title: '太宰請考課官吏陞黜',
      summary: '{P}請核考百官政績以明賞罰；{O}稱驟動人事恐生紛擾。',
      proposerRole: 'civil', opponentRole: 'elder',
      options: [
        {
          id: 'approve', label: '准行考課',
          imm: { treasury: -15 },
          att: { pL: 4, pG: -4, oL: -2, oG: 3, tie: -5 },
          delayed: { months: 2, spec: { publicOrder: 4, credit: 2 }, label: '官箴一新，政令推行更順' },
          secretDelayedSpec: { months: 2, spec: { publicOrder: -3, credit: -2 }, label: '考課偏私任親，朝野頗有微詞' },
          delayedPublicHint: '考課約 2 月見效，視主持者公私而定。',
          risks: ['人事調整可能引發派系磨擦。']
        },
        {
          id: 'reject', label: '駁回考課',
          imm: {},
          att: { pL: -2, pG: 4, oL: 2, oG: -2, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['官場照舊。']
        }
      ],
      onExpire: { label: '考課官吏之議作罷' }
    },
    {
      id: 'A04', category: 'DIP', isCrisis: false,
      title: '客卿請遣使通好鄰邦',
      summary: '{P}請備薄禮遣使聘問{C}國；{O}以禮幣耗財為由勸阻。',
      proposerRole: 'diplomat_or_spy', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '准遣聘使',
          imm: { treasury: -20, markFriendlyTarget: true, credit: 2 },
          att: { pL: 4, pG: -4, oL: -1, oG: 2, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['小耗府庫聘禮。']
        },
        {
          id: 'reject', label: '駁回遣使',
          imm: {},
          att: { pL: -2, pG: 4, oL: 2, oG: -2, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['外交關係維持現狀。']
        }
      ],
      onExpire: { label: '遣使通好之議作罷' }
    },
    {
      id: 'A05', category: 'DIS', isCrisis: false,
      title: '司空請修繕常平義倉',
      summary: '{P}請修繕各邑義倉以備荒年；{O}以工費所出非易反對。',
      proposerRole: 'civil', opponentRole: 'military',
      options: [
        {
          id: 'approve', label: '准修義倉',
          imm: { treasury: -25, publicOrder: 3 },
          att: { pL: 4, pG: -4, oL: -1, oG: 2, tie: -3 },
          delayed: { months: 3, spec: { foodStock: 260 }, label: '義倉修繕竣工，倉儲折損大減' },
          delayedPublicHint: '約 3 月後倉儲防損見效，可增存糧。',
          risks: ['須撥付修繕銀兩。']
        },
        {
          id: 'reject', label: '駁回修倉',
          imm: {},
          att: { pL: -2, pG: 4, oL: 2, oG: -2, tie: -2 },
          delayed: null, delayedPublicHint: null,
          risks: ['倉廩維持現狀。']
        }
      ],
      onExpire: { label: '修繕義倉之議作罷' }
    },
    {
      id: 'A06', category: 'FAC', isCrisis: false,
      title: '宗伯請修明朝儀禮制',
      summary: '{P}請整飭宗廟朝儀以尊君威；{O}謂繁文縟節無益實政。',
      proposerRole: 'royal', opponentRole: 'non_royal',
      options: [
        {
          id: 'approve', label: '准修禮制',
          imm: { treasury: -15, credit: 3 },
          att: { pL: 4, pG: -4, oL: -2, oG: 3, tie: -4 },
          delayed: null, delayedPublicHint: null,
          risks: ['小耗公帑，務實派略有異議。']
        },
        {
          id: 'reject', label: '駁回禮議',
          imm: {},
          att: { pL: -2, pG: 4, oL: 2, oG: -2, tie: -3 },
          delayed: null, delayedPublicHint: null,
          risks: ['宗室禮官微感失落。']
        }
      ],
      onExpire: { label: '修明朝儀之議作罷' }
    }
  ];

  // 純公開表態理由詞庫（每句 ≤24 字；忠臣與奸臣共用同一套詞庫，抽選絕不依奸臣身分）
  var STANCE_REASON_POOLS = {
    MIL: {
      support: [
        '武備不可一日弛，臣附議此策。',
        '鄰邦環伺，早作兵備方為上計。',
        '整軍經武乃立國之本，臣贊成。'
      ],
      oppose: [
        '府庫軍糧皆非易得，宜再三思。',
        '此時興師動眾，恐增百姓負擔。',
        '邊境尚穩，不必驟增軍費開支。'
      ],
      abstain: [
        '軍政各有利弊，臣謹候君侯聖斷。',
        '臣不諳兵事，此事不敢妄議。'
      ]
    },
    FIN: {
      support: [
        '理財裕國正當其時，臣願附議。',
        '度支關乎國本，此議切中時弊。',
        '輕重得宜，行之可安府庫民生。'
      ],
      oppose: [
        '財賦牽動百業，驟改恐生民怨。',
        '今歲收支未明，不宜輕動舊章。',
        '此策恐損一方之利，臣以為不可。'
      ],
      abstain: [
        '財賦細節繁雜，臣暫不置喙。',
        '兩造所言皆有理，唯君侯裁奪。'
      ]
    },
    PER: {
      support: [
        '用人唯才賞罰分明，臣附議之。',
        '朝政須得賢能分任，此議可行。',
        '明立功賞可勵群臣，臣贊成。'
      ],
      oppose: [
        '權柄不可輕授，宜防尾大不掉。',
        '朝局宜靜不宜動，驟改恐生嫌隙。',
        '此事涉人情派系，臣請君侯慎之。'
      ],
      abstain: [
        '人事進退繫於君心，臣不敢多言。',
        '臣與諸公同朝，此事不便表態。'
      ]
    },
    DIP: {
      support: [
        '縱橫折衝須搶先機，臣附議此議。',
        '列國勢變無常，遣使周旋為宜。',
        '善鄰固交可省兵戈，臣贊成。'
      ],
      oppose: [
        '外邦虛實難料，不宜輕許禮幣。',
        '示弱於人反招輕視，臣以為不可。',
        '先安內而後攘外，外交宜暫緩。'
      ],
      abstain: [
        '外情遠隔千里，臣暫觀其變。',
        '邦交大事，臣聽憑君侯決斷。'
      ]
    },
    DIS: {
      support: [
        '民為邦本，早備荒政乃仁君之道。',
        '安民息怨刻不容緩，臣願附議。',
        '倉廩有備則人心自定，臣贊成。'
      ],
      oppose: [
        '倉糧府庫亦須留備戰守，宜節省。',
        '地方虛報常有，不宜全數撥付。',
        '此時支用過鉅，恐礙來年國計。'
      ],
      abstain: [
        '災政所涉甚廣，臣靜候聖裁。',
        '賑恤與備戰皆重，臣難遽斷。'
      ]
    },
    FAC: {
      support: [
        '整肅朝綱方能一政令，臣附議。',
        '禮法分明則百官各安其位。',
        '此議有助朝堂清明，臣贊成。'
      ],
      oppose: [
        '朝中貴在和衷，不宜激化爭端。',
        '此議恐偏厚一派，臣以為未妥。',
        '事關體面大局，宜從緩議之。'
      ],
      abstain: [
        '朝爭是非難辨，臣不願捲入。',
        '臣但知奉公守職，餘事不議。'
      ]
    }
  };

  function getStanceReasonCandidates(category, stance) {
    var catPool = STANCE_REASON_POOLS[category] || STANCE_REASON_POOLS.FAC;
    var list = catPool[stance] || catPool.abstain;
    return list.slice();
  }

  Game.Exp4ap._audienceTemplates = AUDIENCE_TEMPLATES;
  Game.Exp4app._templates = {
    AUDIENCE_TEMPLATES: AUDIENCE_TEMPLATES,
    STANCE_REASON_POOLS: STANCE_REASON_POOLS,
    getStanceReasonCandidates: getStanceReasonCandidates
  };
})(window.Game);
