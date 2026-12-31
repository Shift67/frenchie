// 版本號只寫在這裡。最上面那一筆就是現在的版本。
// 改完跑 npm run build，會自動更新 CHANGELOG.md。
export interface Release { v: string; date: string; items: string[] }

export const RELEASES: Release[] = [
  {
    v: '1.0',
    date: '2026-12-31',
    items: [
      '院子搬進正式專案：草皮、圍籬、房子、狗屋、大樹、曬衣繩都在',
      '重做法鬥的身體和骨架',
      '換照片會自動把整顆頭摳出來，也可以自己對位',
      '照片變成立體的頭，後腦從頭髮顏色慢慢變成狗毛',
      '摸頭、摸下巴、摸背，三種反應都不一樣',
    ],
  },
];

export const VERSION = `v${RELEASES[0].v}`;
