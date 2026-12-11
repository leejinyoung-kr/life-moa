'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import PageHeader from '@/components/PageHeader';
import Button from '@/components/ui/Button';
import Tabs from '@/components/ui/Tabs';
import { IconWon, IconBank, IconPlus } from '@/components/icons';
import { useApiQuery } from '@/queries/query';

import LedgerTab from './_tabs/LedgerTab';
import SavingsTab from './_tabs/SavingsTab';
import type { Category } from '@/api/category';
import { getCategories } from '@/api/category';

// 투자 탭은 2026-11 투자 기능을 주식모아로 옮기며 뺐다 — 옛 주소 ?tab=invest 는 첫 탭으로 (ADR 0011)
type TabId = 'ledger' | 'savings';

const ADD_LABELS: Record<TabId, string> = {
  ledger: '항목 추가',
  savings: '예적금 추가',
};

// 목록이 오기 전 빈 배열 — 렌더마다 새 배열이 되어 useMemo 가 매번 다시 돌지 않게
const NO_CATS: Category[] = [];

function TransactionsPageInner() {
  const searchParams = useSearchParams();
  // ?tab= 은 자산 종합의 자산 구성 줄 · 탭 전환(changeTab)이 넣는다. 모르는 값이면 첫 탭
  const tabParam = searchParams.get('tab');
  const urlTab: TabId = tabParam === 'savings' ? tabParam : 'ledger';
  const [tab, setTab] = useState<TabId>(urlTab);
  // 같은 화면에서 주소만 바뀌면(예: 예적금 탭에서 메뉴의 가계부를 누름) 탭도 따라간다
  const [prevUrlTab, setPrevUrlTab] = useState<TabId>(urlTab);
  if (urlTab !== prevUrlTab) {
    setPrevUrlTab(urlTab);
    setTab(urlTab);
  }
  const [addTrigger, setAddTrigger] = useState<Record<TabId, number>>({
    ledger: 0,
    savings: 0,
  });
  // 탭별 카테고리 (React Query 캐시). 모두 비활성 포함 전체를 넘긴다 — 기존 기록의 표시 · 수정에 필요하고 선택지는 각 탭 안에서 거른다
  const txCatQuery = useApiQuery(['categories', 'transaction'], () => getCategories('transaction'));
  const savingCatQuery = useApiQuery(['categories', 'saving'], () => getCategories('saving'));
  const bankCatQuery = useApiQuery(['categories', 'bank'], () => getCategories('bank'));
  const payMethodCatQuery = useApiQuery(['categories', 'pay_method'], () => getCategories('pay_method'));
  const allTxCats = txCatQuery.data ?? NO_CATS;
  const allBankCats = bankCatQuery.data ?? NO_CATS;
  const allPayMethodCats = payMethodCatQuery.data ?? NO_CATS;
  // 예적금 유형은 값이 고정(enum)이라 라벨 · 순서만 코드 관리에서 — 비활성 포함 전체를 넘기고 선택지는 안에서 거른다
  const allSavingCats = savingCatQuery.data ?? NO_CATS;

  // 대시보드 '지출 기록'(?add=1)으로 들어오면 추가 창을 바로 연다. 새로고침에 다시 열리지 않게 주소에서 지운다
  useEffect(() => {
    if (searchParams.get('add') !== '1') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 들어올 때 한 번만 여는 동작
    setAddTrigger((prev) => ({ ...prev, [urlTab]: prev[urlTab] + 1 }));
    window.history.replaceState(null, '', urlTab === 'ledger' ? '/transactions' : `/transactions?tab=${urlTab}`);
  }, [searchParams, urlTab]);

  // 탭을 바꾸면 주소의 ?tab= 도 맞춘다 — 새로고침 · 주소 공유 때 같은 탭이 열리게. 뒤로 가기가 탭마다 쌓이지 않게 replace
  function changeTab(next: TabId) {
    setTab(next);
    window.history.replaceState(null, '', next === 'ledger' ? '/transactions' : `/transactions?tab=${next}`);
  }

  function handleOpenAddModal() {
    setAddTrigger((prev) => ({ ...prev, [tab]: prev[tab] + 1 }));
  }

  return (
    <AppShell activePath="/transactions">
      <PageHeader
        title="가계부"
        description="수입/지출과 예적금을 한 곳에서 관리하세요."
        actions={
          <Button className="shrink-0" onClick={handleOpenAddModal}>
            <IconPlus />
            <span className="hidden md:inline">{ADD_LABELS[tab]}</span>
            <span className="md:hidden">추가</span>
          </Button>
        }
      />

      <div className="mb-6">
        <Tabs
          label="가계부"
          size="md"
          value={tab}
          onChange={changeTab}
          items={[
            { value: 'ledger', label: '수입 / 지출', icon: <IconWon /> },
            { value: 'savings', label: '예적금', icon: <IconBank /> },
          ]}
        />
      </div>

      {tab === 'ledger' && (
        <LedgerTab
          categories={allTxCats}
          bankCats={allBankCats}
          payMethodCats={allPayMethodCats}
          addTrigger={addTrigger.ledger}
        />
      )}
      {tab === 'savings' && (
        <SavingsTab savingCats={allSavingCats} bankCats={allBankCats} addTrigger={addTrigger.savings} />
      )}
    </AppShell>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense>
      <TransactionsPageInner />
    </Suspense>
  );
}
