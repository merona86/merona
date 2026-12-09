# 작업 규칙 (Claude용)

## 데일리 업무 데스크: 아티팩트 ↔ 웹 앱 동기화 (항상 지킬 것)

- 원본: claude.ai 아티팩트 https://claude.ai/artifact/T2n7jD7heYEk3YQzJ57TwP (데이터: 아티팩트 DB)
- 웹 앱: 이 저장소 `claude/import-household-ledger-0n7aef` 브랜치의 `desk/` 폴더 (GitHub Pages, 데이터: Supabase)
- **아티팩트를 고칠 때마다 같은 변경을 `desk/index.html`에도 반영해서 이 브랜치에 push한다.** (사용자 요청, 2026-12-09)

### 반영 방법
1. 직전에 앱에 반영한 아티팩트 버전(base = `desk/_sync/artifact-base.html`), 아티팩트 최신 버전(ours), 현재 `desk/index.html`(theirs)로
   `git merge-file -p ours base theirs` 3-way 병합한다. 충돌이 나면 앱 전용 부분을 살리는 쪽으로 손으로 푼다.
2. 앱 전용 부분은 절대 지우지 않는다:
   - `<head>`의 manifest·theme-color·apple-touch-icon, `vendor/supabase.js`·`config.js`·`supa-shim.js` 스크립트
   - 설정 화면의 데이터 섹션(백업 내보내기/불러오기, 로그아웃)과 그 스크립트
   - 서비스워커 등록, 하단 탭 위치(`.mtab` bottom 값), 제품명 일반화(ED_PRODS 자동) 등
3. `config.js`, `supa-shim.js`는 건드리지 않는다. Supabase 데이터(로그인 후 기록)는 절대 지우거나 초기화하지 않는다.
4. `desk/sw.js`의 캐시 이름(`desk-vN`)을 1 올려서 새 화면이 바로 뜨게 한다.
5. 반영이 끝나면 아티팩트 최신 버전으로 `desk/_sync/artifact-base.html`을 덮어써서 다음 base로 남긴다.
6. 인라인 스크립트 문법 검사(node --check) 후 push하고, 사용자에게 앱을 껐다 켜라고 안내한다.

### 반영 기록
- 2026-12-09: 아티팩트 v81(버전 id 1796778545-eb5b) → 앱 반영 (커밋 f550a62, 캐시 desk-v3)
