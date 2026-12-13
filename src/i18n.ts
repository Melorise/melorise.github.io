import type { GravityMode, Lang, ToolMode, ViewMode } from './types';

export interface Copy {
  cardTitle: string;
  cardBody: string;
  dangerBtn: string;
  runawayBtn: string;
  stickerText: string;
  badgeText: string;
  toolGrab: string;
  toolDraw: string;
  toolSlice: string;
  toolVortex: string;
  toolSpawn: string;
  toolBoom: string;
  hintInitial: string;
  hints: Record<ToolMode, string>;
  gravityLabels: Record<GravityMode, string>;
  viewLabels: Record<ViewMode, string>;
  toasts: {
    brokeByBtn: string;
    brokeByTouch: string;
    brokeBySlice: string;
    creatureBorn: string;
    sliced: string[];
    caughtRunaway: string;
    flattenOn: string;
    flattenOff: string;
    reset: string;
    snapshot: string;
    anvil: string;
    tooMany: string;
    gravityChaos: string;
    gravityZero: string;
    gravityReverse: string;
    gravityNormal: string;
  };
  dimNormal: string;
  dimFlat: string;
  objUnit: string;
  langBtn: string;
  resetTip: string;
}

export const COPY: Record<Lang, Copy> = {
  en: {
    cardTitle: 'COMPLETELY NORMAL WEBPAGE',
    cardBody: 'A perfectly flat, stable 2D document.\nPlease do not touch, drag, or slice anything.',
    dangerBtn: 'DO NOT PRESS',
    runawayBtn: 'TRY CLICKING ME',
    stickerText: '0.00% 3D',
    badgeText: '404 GRAVITY',
    toolGrab: 'GRAB',
    toolDraw: 'ALIVE',
    toolSlice: 'SLICE',
    toolVortex: 'VORTEX',
    toolSpawn: 'DROP',
    toolBoom: 'BOOM',
    hintInitial: 'Everything looks stable. Definitely do not touch anything.',
    hints: {
      grab: 'Drag & fling anything. Even the website itself.',
      draw: 'Draw ANY doodle — it sprouts legs & comes alive.',
      slice: 'Swipe across any letter, card, or doodle to slice it in half.',
      vortex: 'Press & hold to open a 2D singularity. Release to slingshot.',
      spawn: 'Click anywhere to drop weird 2D objects.',
      boom: 'Click anywhere for a 2D shockwave.',
    },
    gravityLabels: {
      normal: 'G: 1.0',
      zero: 'G: 0.0',
      chaos: 'G: ???',
      reverse: 'G: -1.0',
    },
    viewLabels: {
      paper: 'PAPER',
      blueprint: 'BLUEPRINT',
      neon: 'NEON',
    },
    toasts: {
      brokeByBtn: 'You pressed it. 2D stability is now 0%.',
      brokeByTouch: 'Great. You broke the 2D plane.',
      brokeBySlice: 'Clean cut! The website is now in pieces.',
      creatureBorn: 'It’s alive! Look at it go.',
      sliced: ['CLEAN CUT!', 'SLICED!', 'HALF OFF!', '2D SURGERY!'],
      caughtRunaway: 'NO WAY! You actually caught the runaway button!',
      flattenOn: 'DIM 1.00 — Flattened into a single line. Too flat.',
      flattenOff: 'Restored second dimension. Phew.',
      reset: 'Reassembled a completely normal webpage.',
      snapshot: 'Saved 2d.wtf postcard PNG!',
      anvil: 'Heavy 404 inbound.',
      tooMany: 'Too much chaos! Recycling oldest pieces.',
      gravityChaos: 'Gravity has lost its mind.',
      gravityZero: 'Zero-G enabled. Everything floats.',
      gravityReverse: 'Ceiling is the new floor.',
      gravityNormal: 'Standard Earth 2D gravity restored.',
    },
    dimNormal: 'DIM 2.00',
    dimFlat: 'DIM 1.00 · FLAT',
    objUnit: 'OBJ',
    langBtn: '中',
    resetTip: 'Reset',
  },
  zh: {
    cardTitle: '平平无奇的二维网页',
    cardBody: '这是一个极其稳定、绝对扁平的 2D 页面。\n请勿触碰、拖拽或切割页面上的任何元素。',
    dangerBtn: '千万别点',
    runawayBtn: '有本事点我',
    stickerText: '含3D量 0%',
    badgeText: '404 重力异常',
    toolGrab: '抓取',
    toolDraw: '画活物',
    toolSlice: '切割',
    toolVortex: '黑洞',
    toolSpawn: '空投',
    toolBoom: '震荡',
    hintInitial: '一切看起来都非常正常。千万别乱碰。',
    hints: {
      grab: '随便抓起文字、卡片或小怪物到处乱甩。',
      draw: '随手画个涂鸦 —— 松手瞬间长出眼睛和腿自己跑起来！',
      slice: '划过任意大字母、卡片或涂鸦，沿切割线一刀两断。',
      vortex: '按住召唤 2D 奇点黑洞吸入万物，松手甩飞！',
      spawn: '点击任意处空投离谱 2D 物件（404 铁砧、史莱姆、逃跑按钮…）。',
      boom: '点击任意处引爆 2D 冲击波。',
    },
    gravityLabels: {
      normal: '重力 1G',
      zero: '失重 0G',
      chaos: '混沌 ???',
      reverse: '反重力',
    },
    viewLabels: {
      paper: '图纸',
      blueprint: '蓝图',
      neon: '霓虹',
    },
    toasts: {
      brokeByBtn: '说了别点！二维平面彻底塌了。',
      brokeByTouch: '很好，你把好端端的网页搞散架了。',
      brokeBySlice: '好一招二维刀法！网页已碎成两半。',
      creatureBorn: '它活了！给它起个名字吧。',
      sliced: ['一刀两断！', '降维切割！', '物理切分！', '漂亮！'],
      caughtRunaway: '卧槽！你居然真的抓住了逃跑按钮！',
      flattenOn: '降维打击：已压扁至 1.00 维（太扁了！）',
      flattenOff: '已恢复二维空间。',
      reset: '已重新拼装成一个「完全正常」的网页。',
      snapshot: '已保存 2d.wtf 现场明信片！',
      anvil: '高能 404 铁砧空投！',
      tooMany: '场上太乱了！自动回收最早的碎片。',
      gravityChaos: '重力方向已彻底发疯。',
      gravityZero: '进入零重力太空模式。',
      gravityReverse: '天花板现在是地板了。',
      gravityNormal: '已恢复地球标准 2D 重力。',
    },
    dimNormal: '2.00 维',
    dimFlat: '1.00 维 · 过扁',
    objUnit: '物件',
    langBtn: 'EN',
    resetTip: '重置',
  },
};

export function detectInitialLang(): Lang {
  const nav = (navigator.language || 'en').toLowerCase();
  return nav.startsWith('zh') ? 'zh' : 'en';
}
