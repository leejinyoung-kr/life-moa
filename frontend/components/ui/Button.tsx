/**
 * 공통 버튼 (Tailwind).
 * variant(primary/ghost/danger/solid-danger/link) + size(md/sm/lg/inline). href 를 주면 앱 안 주소는 Next Link(새로 불러오지 않고 화면만 바꾼다), 전체 주소(http(s):// — 백엔드 로그인 링크 등)는 일반 a 로 렌더된다.
 * link + inline 은 글줄 안에 들어가는 링크 모양(브레드크럼 · 위치 표시)이다.
 * loading 이면 비활성화되고 children 대신 loadingLabel 을 보여준다.
 */
import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'ghost' | 'danger' | 'solid-danger' | 'link';
type Size = 'md' | 'sm' | 'lg' | 'inline';

const BASE =
  'inline-flex items-center justify-center gap-1.5 rounded-ui font-medium whitespace-nowrap transition-all cursor-pointer [&_svg]:w-[15px] [&_svg]:h-[15px] disabled:opacity-45 disabled:cursor-not-allowed disabled:pointer-events-none';

const VARIANT: Record<Variant, string> = {
  // 주 버튼은 진한 초록으로 채우고 흰 글자 (밝은 초록 바탕은 흰 글자 대비가 모자라 accent-dark 를 쓴다)
  primary:
    'bg-accent-dark text-on-solid border border-accent-dark font-semibold hover:bg-accent-press hover:border-accent-press',
  // 보조 버튼 — 올리면 회색 바탕 · 진한 테두리 (초록은 고른 것에만 쓴다)
  ghost: 'bg-background text-primary border border-border hover:bg-hover hover:border-border-hover',
  // 삭제로 가는 첫 단계 — 지출 색 테두리. 채운 버튼(solid-danger)은 확인 창 안에서만
  danger: 'bg-transparent text-danger border border-danger hover:bg-danger-dim',
  'solid-danger':
    'bg-danger text-on-solid border border-danger font-semibold hover:bg-danger-dark hover:border-danger-dark',
  // 글줄 · 카드 머리의 이동 링크 — 평소엔 보조 글자색, 올렸을 때만 진해지고 밑줄
  link: 'bg-transparent text-secondary hover:text-primary hover:underline underline-offset-[3px]',
};

const SIZE: Record<Size, string> = {
  md: 'min-h-9 px-3.5 py-1.5 text-[0.875rem]',
  sm: 'min-h-[30px] px-2.5 py-1 text-[0.8125rem]',
  lg: 'min-h-11 px-5 py-2.5 text-[0.9375rem]',
  inline: 'p-0',
};

// variant/size → 클래스 문자열 (다른 컴포넌트에서 a 태그 등에 직접 쓸 때 재사용)
export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', extra = ''): string {
  return `${BASE} ${VARIANT[variant]} ${SIZE[size]} ${extra}`.trim();
}

// 화면 경로가 아닌 전체 주소인지 (http(s):// 등 — 로그인 링크는 백엔드 전체 주소라 전체 새로 불러오기로 가야 한다)
export function isOutsideApp(href: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//');
}

type CommonProps = {
  variant?: Variant;
  size?: Size;
  className?: string;
  loading?: boolean;
  loadingLabel?: string;
  children: ReactNode;
};

type ButtonProps = CommonProps & ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type LinkProps = CommonProps & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export default function Button(props: ButtonProps | LinkProps) {
  const {
    variant = 'primary',
    size = 'md',
    className = '',
    loading = false,
    loadingLabel = '처리 중...',
    children,
    ...rest
  } = props;
  const cls = buttonClasses(variant, size, className);

  if ('href' in props && props.href !== undefined) {
    const { href, ...anchorRest } = rest as AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };
    // 백엔드 · 외부 주소를 Link 로 두면 미리 불러오기(prefetch)가 구글 로그인 리다이렉트를 따라가다 CORS 오류를 낸다
    if (isOutsideApp(href)) {
      return (
        <a href={href} className={cls} {...anchorRest}>
          {children}
        </a>
      );
    }
    return (
      <Link href={href} className={cls} {...anchorRest}>
        {children}
      </Link>
    );
  }
  const btnRest = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button className={cls} {...btnRest} disabled={btnRest.disabled || loading}>
      {loading ? loadingLabel : children}
    </button>
  );
}
