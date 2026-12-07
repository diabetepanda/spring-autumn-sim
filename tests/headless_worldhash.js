/* tests/headless_worldhash.js：jsc 重跑 200 種子 worldHash 彙整 CRC32（預期 C19D4BCC） */
load(ROOT_DIR + '/tests/headless_boot.js');
var S = Game.Serialize, h = [], i;
for (i = 0; i < 200; i += 1) {
  var g = Game.WorldGen.generatePlayableWorld('BATCH_200_SEED_' + (i + 1), Game.Balance.DEFAULT_CONST);
  h.push(S.crc32(S.canonicalStringify(g.world)));
}
print('worldHash200 CRC32 = ' + S.crc32(h.join(',')));
