import * as fs from 'node:fs';
import * as path from 'node:path';

// 코드 구조 소스 검사 — 컨트롤러 → 서비스 → Prisma 한 방향 (young-core spec/structure.md 4절)
const SRC = __dirname;

// src 아래 ts 파일 (경로는 / 구분자)
function sources(dir: string, out: { rel: string; text: string }[] = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) sources(full, out);
    else if (e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts'))
      out.push({
        rel: path.relative(SRC, full).split(path.sep).join('/'),
        text: fs.readFileSync(full, 'utf8'),
      });
  }
  return out;
}

const FILES = sources(SRC);

describe('코드 구조', () => {
  it('컨트롤러는 PrismaService · Prisma 모델을 import 하지 않는다 — 데이터는 서비스로', () => {
    const hits = FILES.filter(
      (f) =>
        f.rel.endsWith('.controller.ts') &&
        /from ['"]([^'"]*prisma\/prisma\.service|@prisma\/client)['"]/.test(
          f.text,
        ),
    ).map((f) => f.rel);
    expect(hits).toEqual([]);
  });

  // 이름이 ~Dto 가 아니어도 검증 데코레이터를 단 클래스면 요청 DTO 다 — @Body · @Query · @Param 모두.
  // 서비스가 isEmail 같은 검증 함수만 쓰는 것은 걸지 않는다
  it('요청 DTO(검증 데코레이터를 단 클래스)는 dto/ 폴더에 둔다', () => {
    const hits = FILES.filter(
      (f) =>
        !f.rel.includes('/dto/') &&
        (/^\s*@(Is[A-Z]\w*|Matches|Length|MinLength|MaxLength|Min|Max|ValidateNested)\(/m.test(
          f.text,
        ) ||
          /^(export )?class \w+Dto\b/m.test(f.text)),
    ).map((f) => f.rel);
    expect(hits).toEqual([]);
  });
});
