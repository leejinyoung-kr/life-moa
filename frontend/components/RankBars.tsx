/**
 * 가로 막대 순위 — 이름 · 막대 · 값이 한 줄씩, 1위가 맨 위. 막대 길이는 1위 대비 비율이다.
 * 세로 시간축(BarChart)과 달리 항목끼리 크기를 견주는 순위용. 색은 한 가지(tone)로만 — 순위에 따라 색을 바꾸지 않는다.
 */

// 순위 한 줄 — sub 는 값 옆의 옅은 보조 글자(비율 등)
export type RankItem = { key: string; label: string; value: number; valueLabel: string; sub?: string };

const TONE = {
  out: 'bg-danger',
  neutral: 'bg-accent',
} as const;

// 순위 막대 목록 — 빈 목록은 부르는 쪽에서 EmptyState 로 처리한다
export default function RankBars({
  items,
  tone = 'neutral',
  label,
}: {
  items: RankItem[];
  tone?: keyof typeof TONE;
  /** 접근성 이름 */
  label: string;
}) {
  const max = Math.max(1, ...items.map((it) => it.value));
  return (
    // 줄마다 grid 를 따로 두면 금액 칸 폭이 달라 막대 끝이 어긋난다 — 목록 하나를 grid 로, 줄은 contents 로 열을 같이 쓴다
    <ol
      aria-label={label}
      className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] max-md:grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-3 max-md:gap-x-2 gap-y-3"
    >
      {items.map((it, i) => (
        <li key={it.key} className="contents">
          {/* 이름은 자르지 않고 줄을 바꾼다 — 휴대폰에서 앞부분이 같은 이름이 같아 보이지 않게 */}
          <span className="text-[0.8125rem] leading-tight break-keep [overflow-wrap:anywhere]">
            <span className="text-muted tabular-nums mr-1.5">{i + 1}</span>
            {it.label}
          </span>
          <div className="h-2.5 rounded-full bg-primary/6 overflow-hidden" aria-hidden>
            <div
              className={`h-full rounded-full ${TONE[tone]}`}
              style={{ width: `max(2px, ${((Math.max(0, it.value) / max) * 100).toFixed(2)}%)` }}
            />
          </div>
          <span className="text-[0.8125rem] tabular-nums whitespace-nowrap text-right">
            {it.valueLabel}
            {it.sub && <span className="text-muted text-[0.75rem] ml-1.5">{it.sub}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
