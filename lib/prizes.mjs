export const PRIZES = [
  { grade: 'A', count: 1, name: '와인, 더 익스플로러 소비뇽블랑 by 러시안잭 26', short: '새해를 위한 와인', emoji: '🍷', image: '/prizes/a.webp', message: '건배할 일이 가득한 2027년 되세요!', url: 'https://gift.kakao.com/product/14683835', color: '#ffe2e9' },
  { grade: 'B', count: 1, name: '플르부아 핸드크림', short: '플르부아 핸드크림', emoji: '🧴', image: '/prizes/b.webp', message: '손대는 일마다 대박 나세요!', url: 'https://gift.kakao.com/product/11671144', color: '#e7e0f8' },
  { grade: 'C', count: 2, name: '인생네컷 8000원권', short: '인생네컷 8,000원권', emoji: '📸', image: '/prizes/c.webp', message: '오래 기억하고 싶은 순간이 가득하시길!', url: 'https://gift.kakao.com/product/10378188', color: '#e0eee5' },
  { grade: 'D', count: 3, name: '메가 (ICE)아메리카노 2잔', short: '메가 아이스 아메리카노 2잔', emoji: '🧋', image: '/prizes/d.webp', message: '시원 시원한 2027년 되세요!', url: 'https://gift.kakao.com/product/11561859', color: '#fff0c3' },
  { grade: 'E', count: 5, name: '육개장사발면', short: '육개장사발면', emoji: '🍜', image: '/prizes/e.webp', message: "바'라면' 이루어지는 한 해 되세요!", url: 'https://gift.kakao.com/product/14088822', color: '#ffe4d2' },
  { grade: 'F', count: 8, name: '츄파춥스', short: '츄파춥스', emoji: '🍭', image: '/prizes/f.webp', message: '달달한 2027년 되세요!', url: 'https://gift.kakao.com/product/7209457', color: '#f5def0' },
];
export const TOTAL = PRIZES.reduce((n, p) => n + p.count, 0);
export function prizeForSlot(slot) {
  let end = 0;
  for (const p of PRIZES) { end += p.count; if (Number.isInteger(slot) && slot <= end && slot >= 1) return p; }
  throw new Error('Invalid reward slot');
}
