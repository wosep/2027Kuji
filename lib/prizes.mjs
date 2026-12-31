export const PRIZES = [
  { grade: 'A', count: 1, name: '새해를 위한 와인', short: '새해를 위한 와인', emoji: '🍷', image: '/prizes/a.webp', message: '건배할 일이 가득한 2027년 되세요!', color: '#ffe2e9' },
  { grade: 'B', count: 1, name: '플르부아 핸드크림', short: '플르부아 핸드크림', emoji: '🧴', image: '/prizes/b.webp', message: '손대는 일마다 대박 나세요!', color: '#e7e0f8' },
  { grade: 'C', count: 2, name: '포지타노 캔디', short: '포지타노 캔디', emoji: '🍬', image: '/prizes/c-positano.webp', message: '달달한 2027년 되세요!', color: '#fff0c3' },
  { grade: 'D', count: 3, name: '인생네컷 8천원권', short: '인생네컷 8천원권', emoji: '📸', image: '/prizes/d-life4cuts.webp', message: '오래 기억하고 싶은 순간이 가득하시길!', color: '#e0eee5' },
  { grade: 'E', count: 5, name: '다이소 5천원권', short: '다이소 5천원권', emoji: '🎁', image: '/prizes/e-daiso.webp', message: '소소한 행복이 가득한 2027년 되세요!', color: '#ffe4d2' },
  { grade: 'F', count: 8, name: '메가 아이스아메리카노', short: '메가 아이스아메리카노', emoji: '🧋', image: '/prizes/f-mega.webp', message: '시원 시원한 2027년 되세요!', color: '#f5def0' },
];
export const TOTAL = PRIZES.reduce((n, p) => n + p.count, 0);
export function prizeForSlot(slot) {
  let end = 0;
  for (const p of PRIZES) { end += p.count; if (Number.isInteger(slot) && slot <= end && slot >= 1) return p; }
  throw new Error('Invalid reward slot');
}
