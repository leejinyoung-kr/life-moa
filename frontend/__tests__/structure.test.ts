import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

// 코드 구조 소스 검사 — 화면은 부르기만 하고, API 경로는 api/paths.ts 한 곳에만 (young-core spec/structure.md 2절)
const ROOT = path.resolve(__dirname, '..');

// 폴더 아래 ts · tsx 파일 (경로는 / 구분자)
function sources(dir: string, out: { rel: string; text: string }[] = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) sources(full, out);
    else if (/\.(ts|tsx)$/.test(e.name))
      out.push({
        rel: path.relative(ROOT, full).split(path.sep).join('/'),
        text: fs.readFileSync(full, 'utf8'),
      });
  }
  return out;
}

// 정규식에 걸리는 파일:줄
function offenders(files: { rel: string; text: string }[], re: RegExp) {
  const hits: string[] = [];
  for (const f of files) {
    f.text.split(/\r?\n/).forEach((line, i) => {
      if (re.test(line)) hits.push(`${f.rel}:${i + 1}`);
    });
  }
  return hits;
}

// 「파일:줄」 의 그 줄 내용
function lineAt(hit: string) {
  const [rel, no] = hit.split(/:(?=\d+$)/);
  return fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/)[Number(no) - 1];
}

const SCREENS = [...sources(path.join(ROOT, 'app')), ...sources(path.join(ROOT, 'components'))];
const QUERIES = sources(path.join(ROOT, 'queries'));
const API = sources(path.join(ROOT, 'api'));
const LIB = sources(path.join(ROOT, 'lib'));
// 정적 from · 동적 import() 둘 다, 따옴표 종류와 상관없이
const LIB_API = /(from\s+|import\()['"](@\/lib\/api|(\.\.\/)+lib\/api)['"]/;

describe('코드 구조', () => {
  it('화면 · 컴포넌트는 lib/api 를 직접 부르지 않는다 — api/<기능>.ts 함수나 queries/ 훅으로', () => {
    expect(offenders(SCREENS, LIB_API)).toEqual([]);
  });

  it('queries/ 도 lib/api 를 직접 부르지 않는다 — api/<기능>.ts 함수를 쓴다', () => {
    expect(offenders(QUERIES, LIB_API)).toEqual([]);
  });

  it('API 경로 문자열은 api/paths.ts 에만 있다', () => {
    const others = [...API, ...QUERIES, ...LIB].filter((f) => f.rel !== 'api/paths.ts');
    // 따옴표 바로 뒤 '/x' 와 템플릿 `${base}/x` 둘 다. 화면 이동(location · router · href · 메뉴 path)과 주석 줄은 API 경로가 아니다
    const hits = offenders(others, /['"`]\/[a-z]|\}\/[a-z]/).filter(
      (hit) => !/location|href:|path:|replace\(|push\(|^\s*(\/\/|\*)/.test(lineAt(hit)),
    );
    expect(hits).toEqual([]);
  });

  it('화면 · 컴포넌트에도 백엔드 API 경로가 없다 — 화면 이동 경로(/dashboard)는 되고, /api/ 로 시작하는 백엔드 주소는 api/ 에만', () => {
    expect(offenders(SCREENS, /['"`]\/api\/|\/api\/v1\//)).toEqual([]);
  });

  it('화면 · 컴포넌트는 fetch 를 직접 쓰지 않는다 — 통신은 lib/api 한 곳', () => {
    expect(offenders(SCREENS, /\bfetch\(/)).toEqual([]);
  });
});
