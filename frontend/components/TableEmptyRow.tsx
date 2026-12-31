import ListEmpty, { type ListEmptyProps } from './ListEmpty';

// 테이블 본문이 비었을 때 colSpan 으로 안내(받는 중 · 거른 결과 없음 · 정말 없음)를 보여주는 행. 카드 목록은 MobileCardList 의 empty 로 같은 것을 준다.
export default function TableEmptyRow({ colSpan, empty }: { colSpan: number; empty: ListEmptyProps }) {
  return (
    <tr>
      <td colSpan={colSpan} className="td-center td-muted">
        <ListEmpty {...empty} />
      </td>
    </tr>
  );
}
